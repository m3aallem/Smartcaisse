"""Prévision en production : à partir de l'historique d'UN établissement, prévoir les 7 jours suivants.

Sélection automatique de la méthode : avant de prévoir, on teste le modèle LightGBM et la
règle simple sur les 4 dernières semaines de CE café (mini-backtest). On garde la plus
précise. Sur un café aux ventes très régulières, la règle simple peut gagner : le modèle
n'est alors pas utilisé, et le tableau de bord l'indique avec les scores mesurés.

C'est la fonction appelée par le service web (service/app.py), lui-même appelé par l'API
Express de SmartCaisse. Elle réutilise exactement les variables et le modèle évalués en
phase 1 (forecast.py) : ce qui a été testé est ce qui tourne en production.

Le modèle est ré-entraîné à chaque appel sur l'historique reçu. Avec quelques mois de
données d'un seul café, cela prend moins d'une seconde, et le modèle est toujours à jour.
"""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from .calendar import calendar_features
from .evaluate import wmape
from .forecast import (
    BASE_FEATURES,
    HORIZON,
    MIN_HISTORY,
    build_dataset,
    build_rows,
    fit_predict_lightgbm,
    same_weekday_mean,
)

# En dessous de ce nombre de jours, le modèle n'a pas assez d'exemples pour apprendre ET être
# vérifié : on renvoie alors la méthode simple (moyenne des 4 mêmes jours), en le disant.
MIN_DAYS_FOR_MODEL = 84
VALIDATION_WEEKS = 4  # semaines utilisées pour comparer le modèle et la règle
MAX_HISTORY_DAYS = 730  # 2 ans : le modèle doit avoir vu la saison précédente (fin d’été, Ramadan). Mesuré sur la vraie boulangerie : 38 % d’erreur avec 1 an, 18,7 % avec 2 ans


@dataclass
class ForecastResult:
    method: str  # "lightgbm" ou "same_weekday_mean"
    dates: list[str]
    values: list[float]
    baseline: list[float]  # la méthode simple, pour comparaison dans le tableau de bord
    history_days: int
    message: str
    validation: dict | None = None  # erreurs mesurées (WMAPE %) sur les dernières semaines


def validate_on_recent_weeks(dates, values, last: int, calendar, rows: pd.DataFrame | None = None) -> dict:
    """Mini-backtest sur les dernières semaines de l'établissement : modèle contre règle.

    Même principe qu'en phase 1 : à chaque coupure, le modèle n'apprend qu'avec le passé.
    `rows` : lignes de toutes les coupures déjà construites (une seule construction, puis on filtre).
    """
    if rows is None:
        rows = build_dataset(dates, values, range(MIN_HISTORY, last - HORIZON + 1), None, calendar)
    actual, model, rule = [], [], []
    for cutoff in [last - HORIZON * k for k in range(VALIDATION_WEEKS, 0, -1)]:
        train = rows[rows["cutoff"] <= cutoff - HORIZON].reset_index(drop=True)
        test = rows[rows["cutoff"] == cutoff].reset_index(drop=True)
        actual.extend(test["y"])
        model.extend(fit_predict_lightgbm(train, test, BASE_FEATURES))
        rule.extend(same_weekday_mean(values, cutoff, t)[0] for t in test["target"])
    actual, model, rule = map(np.asarray, (actual, model, rule))
    return {
        "weeks": VALIDATION_WEEKS,
        "wmape_model": round(wmape(actual, model), 2),
        "wmape_rule": round(wmape(actual, rule), 2),
    }


def clean_history(history: list[dict]) -> pd.Series:
    """Transforme [{date, value}, ...] en série quotidienne continue (jours manquants = 0)."""
    frame = pd.DataFrame(history)
    if frame.empty or not {"date", "value"} <= set(frame.columns):
        raise ValueError("L'historique doit être une liste de {date, value}")
    frame["date"] = pd.to_datetime(frame["date"]).dt.normalize()
    frame["value"] = pd.to_numeric(frame["value"], errors="raise").clip(lower=0)
    series = frame.groupby("date")["value"].sum().sort_index()
    full = pd.date_range(series.index.min(), series.index.max(), freq="D")
    return series.reindex(full, fill_value=0.0)


def forecast_next_days(history: list[dict], country: str = "TN", horizon: int = HORIZON) -> ForecastResult:
    """Prévoit les `horizon` jours qui suivent le dernier jour de l'historique.

    L'historique ne doit contenir que des journées COMPLÈTES (jusqu'à hier) : une journée
    en cours ferait croire au modèle que les ventes s'effondrent.
    """
    if not 1 <= horizon <= HORIZON:
        raise ValueError(f"L'horizon doit être entre 1 et {HORIZON} jours")
    series = clean_history(history).iloc[-MAX_HISTORY_DAYS:]
    days = len(series)
    last = days - 1  # indice du dernier jour connu = la coupure

    # On ajoute les jours à prévoir à la fin, avec une valeur inconnue (NaN).
    future = pd.date_range(series.index[-1] + pd.Timedelta(days=1), periods=HORIZON, freq="D")
    dates = series.index.append(future)
    values = np.concatenate([series.to_numpy(dtype=float), np.full(HORIZON, np.nan)]).reshape(-1, 1)
    target_dates = [d.strftime("%Y-%m-%d") for d in future[:horizon]]

    if days < MIN_HISTORY:
        raise ValueError(f"Historique trop court : {days} jours, il en faut au moins {MIN_HISTORY}")

    baseline = [float(same_weekday_mean(values, last, last + h)[0]) for h in range(1, horizon + 1)]

    if days < MIN_DAYS_FOR_MODEL:
        return ForecastResult(
            method="same_weekday_mean",
            dates=target_dates,
            values=[round(v, 3) for v in baseline],
            baseline=[round(v, 3) for v in baseline],
            history_days=days,
            message=f"{days} jours d'historique : méthode simple utilisée (modèle à partir de {MIN_DAYS_FOR_MODEL} jours).",
        )

    calendar = calendar_features(dates.min(), dates.max(), country)
    # Lignes d'apprentissage : toutes les coupures passées dont les 7 jours suivants sont connus.
    train = build_dataset(dates, values, range(MIN_HISTORY, last - HORIZON + 1), None, calendar)
    validation = validate_on_recent_weeks(dates, values, last, calendar, rows=train)
    scores = f"{validation['wmape_model']} % d'erreur pour le modèle, {validation['wmape_rule']} % pour la règle"

    if validation["wmape_model"] >= validation["wmape_rule"]:
        return ForecastResult(
            method="same_weekday_mean",
            dates=target_dates,
            values=[round(v, 3) for v in baseline],
            baseline=[round(v, 3) for v in baseline],
            history_days=days,
            message=f"Règle simple retenue : plus précise sur les {VALIDATION_WEEKS} dernières semaines ({scores}).",
            validation=validation,
        )

    test = build_rows(dates, values, last, None, calendar).iloc[:horizon]
    predicted = fit_predict_lightgbm(train, test, BASE_FEATURES)

    return ForecastResult(
        method="lightgbm",
        dates=target_dates,
        values=[round(float(v), 3) for v in predicted],
        baseline=[round(v, 3) for v in baseline],
        history_days=days,
        message=f"Modèle IA retenu sur {days} jours d'historique ({scores}, sur les {VALIDATION_WEEKS} dernières semaines).",
        validation=validation,
    )
