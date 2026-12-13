"""Évaluation honnête des prévisions : le « backtest » (test sur le passé).

On se replace à plusieurs dates passées (les coupures de test). À chaque fois :
- le modèle n'est entraîné qu'avec ce qui était connu ce jour-là ;
- il prévoit les 7 jours suivants ;
- on compare avec ce qui s'est réellement vendu.

C'est la seule façon de savoir comment le modèle se comportera chez un vrai client.
"""
import numpy as np
import pandas as pd

from .calendar import calendar_features
from .forecast import (
    BASE_FEATURES,
    HORIZON,
    MIN_HISTORY,
    WEATHER_FEATURES,
    build_dataset,
    build_rows,
    fit_predict_lightgbm,
    last_week,
    same_weekday_mean,
    to_matrix,
)


def wmape(actual: np.ndarray, predicted: np.ndarray) -> float:
    """Erreur absolue pondérée, en % des ventes réelles.

    Exemple : 10 % = en moyenne, l'erreur représente 10 % de ce qui a été vendu.
    Plus robuste que le MAPE classique quand certains jours vendent très peu.
    """
    return float(np.abs(actual - predicted).sum() / np.abs(actual).sum() * 100)


def bias(actual: np.ndarray, predicted: np.ndarray) -> float:
    """Biais en % : positif = le modèle surestime (risque de gaspillage), négatif = sous-estime (ruptures)."""
    return float((predicted - actual).sum() / actual.sum() * 100)


# Variantes du modèle LightGBM comparées : chacune utilise une liste de variables différente.
# "sans jour du mois" sert de contrôle : le dataset de test, fictif, a un cycle mensuel
# artificiellement fort, et l'on veut savoir quel gain reste sans lui. On retire TOUTES les
# variables qui décrivent la position dans le mois (sinon le modèle retrouve le cycle autrement).
MONTH_POSITION_FEATURES = {"day_of_month", "days_to_month_end"}
MODEL_VARIANTS = {
    "lightgbm": BASE_FEATURES,
    "lightgbm_no_day_of_month": [f for f in BASE_FEATURES if f not in MONTH_POSITION_FEATURES],
    "lightgbm_weather": BASE_FEATURES + WEATHER_FEATURES,
}


def backtest(
    daily: pd.DataFrame, weather: pd.DataFrame | None, country: str = "TN", test_weeks: int = 8
) -> pd.DataFrame:
    """Retourne une ligne par (coupure, jour cible, série) avec le réel et chaque prévision.

    `country` choisit le calendrier : "TN" pour la Tunisie, "US" pour le jeu de test new-yorkais.
    """
    dates, series, values = to_matrix(daily)
    calendar = calendar_features(dates.min(), dates.max(), country)
    last = len(dates) - 1
    test_cutoffs = [last - HORIZON * k for k in range(test_weeks, 0, -1)]

    results = []
    for cutoff in test_cutoffs:
        # Apprentissage : toutes les coupures passées dont les jours cibles sont <= cutoff.
        train_cutoffs = range(MIN_HISTORY, cutoff - HORIZON + 1)
        train = build_dataset(dates, values, train_cutoffs, weather, calendar)
        test = build_rows(dates, values, cutoff, weather, calendar)

        test["same_weekday_mean"] = [
            same_weekday_mean(values, cutoff, t)[s] for t, s in zip(test["target"], test["series_code"])
        ]
        test["last_week"] = [last_week(values, cutoff, t)[s] for t, s in zip(test["target"], test["series_code"])]
        for name, features in MODEL_VARIANTS.items():
            if weather is None and any(f in WEATHER_FEATURES for f in features):
                continue
            test[name] = fit_predict_lightgbm(train, test, features)
        results.append(test)

    out = pd.concat(results, ignore_index=True)
    out["series"] = [series[i] for i in out["series_code"]]
    return out


def summarize(results: pd.DataFrame, methods: list[str]) -> pd.DataFrame:
    """Tableau : erreur (WMAPE) et biais de chaque méthode."""
    rows = []
    for method in methods:
        rows.append(
            {
                "method": method,
                "wmape_pct": round(wmape(results["y"].to_numpy(), results[method].to_numpy()), 2),
                "bias_pct": round(bias(results["y"].to_numpy(), results[method].to_numpy()), 2),
            }
        )
    return pd.DataFrame(rows).sort_values("wmape_pct").reset_index(drop=True)
