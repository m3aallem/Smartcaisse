"""Prévision des ventes des 7 prochains jours.

Principe : chaque soir (« jour de coupure »), on prévoit les jours J+1 à J+7 en n'utilisant
QUE le passé connu ce soir-là. Trois méthodes sont comparées :

1. same_weekday_mean : moyenne des 4 derniers mêmes jours de la semaine
   (c'est la méthode actuellement en production dans SmartCaisse) ;
2. last_week : la valeur du même jour la semaine précédente ;
3. LightGBM : un modèle d'apprentissage automatique (arbres de décision « boostés »)
   qui combine calendrier, tendance récente et météo.

Astuce importante pour LightGBM : on ne lui fait pas prédire le montant brut, mais le
RAPPORT entre la vente du jour cible et le niveau moyen des 28 derniers jours. Les arbres
de décision ne savent pas extrapoler au-delà des valeurs vues : avec ce rapport, le modèle
reste valable quand le café grandit, ou pour un café 10 fois plus petit.
"""
import numpy as np
import pandas as pd
from lightgbm import LGBMRegressor

from .calendar import CALENDAR_FEATURES

HORIZON = 7  # nombre de jours prévus à chaque coupure
LEVEL_WINDOW = 28  # fenêtre (jours) du niveau moyen
MIN_HISTORY = 35  # historique minimal avant la première coupure utilisée

WEATHER_FEATURES = ["temp_max", "rain_mm"]
BASE_FEATURES = [
    "series_code",
    "horizon",
    "dow",
    "is_weekend",
    "day_of_month",
    *CALENDAR_FEATURES,  # jours fériés, Ramadan, Aïd, vacances, saison touristique...
    "ratio_7",
    "ratio_14",
    "ratio_same_weekday",
    "ratio_last_week",
]


def to_matrix(daily: pd.DataFrame) -> tuple[pd.DatetimeIndex, list[str], np.ndarray]:
    """Passe du format long (date, series, y) à une matrice jours × séries, plus rapide à découper."""
    wide = daily.pivot(index="date", columns="series", values="y").sort_index()
    return wide.index, list(wide.columns), wide.to_numpy(dtype=float)


# ---------------------------------------------------------------- méthodes de référence
def same_weekday_mean(values: np.ndarray, cutoff: int, target: int, weeks: int = 4) -> np.ndarray:
    """Moyenne des `weeks` derniers mêmes jours de la semaine connus au jour de coupure."""
    past = [target - 7 * k for k in range(1, 10) if target - 7 * k <= cutoff][:weeks]
    return values[past].mean(axis=0)


def last_week(values: np.ndarray, cutoff: int, target: int) -> np.ndarray:
    """Valeur du même jour de la semaine le plus récent connu au jour de coupure."""
    past = next(target - 7 * k for k in range(1, 10) if target - 7 * k <= cutoff)
    return values[past]


# ---------------------------------------------------------------- variables du modèle
def _row_arrays(dates: pd.DatetimeIndex, values: np.ndarray, cutoff: int) -> dict[str, np.ndarray]:
    """Variables des lignes d'une coupure (une par série et par jour J+1..J+7), en tableaux numpy.

    Toutes les variables ne dépendent que des jours <= cutoff : aucune fuite du futur.
    (Construire un petit DataFrame pandas par coupure prenait 97 % du temps de calcul.)
    """
    n_series = values.shape[1]
    level = values[cutoff - LEVEL_WINDOW + 1 : cutoff + 1].mean(axis=0)
    safe_level = np.where(level > 0, level, 1.0)  # évite la division par zéro
    mean_7 = values[cutoff - 6 : cutoff + 1].mean(axis=0)
    mean_14 = values[cutoff - 13 : cutoff + 1].mean(axis=0)

    cols: dict[str, list] = {k: [] for k in (
        "cutoff", "target", "date", "series_code", "horizon", "dow", "is_weekend", "day_of_month", "level",
        "ratio_7", "ratio_14", "ratio_same_weekday", "ratio_last_week", "y", "y_ratio")}
    for h in range(1, HORIZON + 1):
        target = cutoff + h
        if target >= len(values):
            break
        day = dates[target]
        ones = np.ones(n_series, dtype=int)
        cols["cutoff"].append(ones * cutoff)
        cols["target"].append(ones * target)
        cols["date"].append(np.full(n_series, day.to_datetime64()))
        cols["series_code"].append(np.arange(n_series))
        cols["horizon"].append(ones * h)
        cols["dow"].append(ones * day.day_of_week)
        cols["is_weekend"].append(ones * int(day.day_of_week >= 5))
        cols["day_of_month"].append(ones * day.day)
        cols["level"].append(level)
        cols["ratio_7"].append(mean_7 / safe_level)
        cols["ratio_14"].append(mean_14 / safe_level)
        cols["ratio_same_weekday"].append(same_weekday_mean(values, cutoff, target) / safe_level)
        cols["ratio_last_week"].append(last_week(values, cutoff, target) / safe_level)
        cols["y"].append(values[target])
        cols["y_ratio"].append(values[target] / safe_level)
    return cols


def build_dataset(dates, values, cutoffs, weather, calendar) -> pd.DataFrame:
    """Lignes de toutes les coupures, assemblées en un seul DataFrame (même contenu et même ordre
    qu'une concaténation de build_rows, en bien plus rapide)."""
    parts = [_row_arrays(dates, values, c) for c in cutoffs]
    keys = list(parts[0]) if parts else []
    frame = pd.DataFrame({k: np.concatenate([a for p in parts for a in p[k]]) for k in keys})
    frame["date"] = pd.to_datetime(frame["date"])
    # Le calendrier est connu à l'avance : on peut l'utiliser pour le jour cible sans fuite.
    frame = frame.merge(calendar[["date", *CALENDAR_FEATURES]], on="date", how="left")
    if weather is not None:
        frame = frame.merge(weather, on="date", how="left")
    return frame


def build_rows(
    dates: pd.DatetimeIndex,
    values: np.ndarray,
    cutoff: int,
    weather: pd.DataFrame | None,
    calendar: pd.DataFrame,
) -> pd.DataFrame:
    """Lignes d'une seule coupure (J+1..J+7). La météo du jour cible viendra en production des prévisions."""
    return build_dataset(dates, values, [cutoff], weather, calendar)


def make_model() -> LGBMRegressor:
    """Petit modèle volontairement simple : peu de données, on évite le surapprentissage."""
    return LGBMRegressor(
        n_estimators=300,
        learning_rate=0.03,
        num_leaves=15,
        min_child_samples=20,
        subsample=0.8,
        subsample_freq=1,
        colsample_bytree=0.8,
        random_state=42,  # résultats reproductibles
        verbose=-1,
    )


def fit_predict_lightgbm(train: pd.DataFrame, test: pd.DataFrame, features: list[str]) -> np.ndarray:
    """Entraîne sur `train` (cible = rapport au niveau) puis prédit `test` en montant réel."""
    model = make_model()
    model.fit(train[features], train["y_ratio"], categorical_feature=["series_code"])
    predicted_ratio = np.clip(model.predict(test[features]), 0, None)
    return predicted_ratio * test["level"].to_numpy()
