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
def build_rows(
    dates: pd.DatetimeIndex,
    values: np.ndarray,
    cutoff: int,
    weather: pd.DataFrame | None,
    calendar: pd.DataFrame,
) -> pd.DataFrame:
    """Construit les lignes (une par série et par jour J+1..J+7) pour une coupure donnée.

    Toutes les variables ne dépendent que des jours <= cutoff : aucune fuite du futur,
    sauf la météo du jour cible, qui en production viendra des prévisions météo.
    """
    n_series = values.shape[1]
    level = values[cutoff - LEVEL_WINDOW + 1 : cutoff + 1].mean(axis=0)
    safe_level = np.where(level > 0, level, 1.0)  # évite la division par zéro
    mean_7 = values[cutoff - 6 : cutoff + 1].mean(axis=0)
    mean_14 = values[cutoff - 13 : cutoff + 1].mean(axis=0)

    rows = []
    for h in range(1, HORIZON + 1):
        target = cutoff + h
        if target >= len(values):
            break
        day = dates[target]
        rows.append(
            pd.DataFrame(
                {
                    "cutoff": cutoff,
                    "target": target,
                    "date": day,
                    "series_code": np.arange(n_series),
                    "horizon": h,
                    "dow": day.day_of_week,
                    "is_weekend": int(day.day_of_week >= 5),
                    "day_of_month": day.day,
                    "level": level,
                    "ratio_7": mean_7 / safe_level,
                    "ratio_14": mean_14 / safe_level,
                    "ratio_same_weekday": same_weekday_mean(values, cutoff, target) / safe_level,
                    "ratio_last_week": last_week(values, cutoff, target) / safe_level,
                    "y": values[target],
                    "y_ratio": values[target] / safe_level,
                }
            )
        )
    frame = pd.concat(rows, ignore_index=True)
    # Le calendrier est connu à l'avance : on peut l'utiliser pour le jour cible sans fuite.
    frame = frame.merge(calendar[["date", *CALENDAR_FEATURES]], on="date", how="left")
    if weather is not None:
        frame = frame.merge(weather, on="date", how="left")
    return frame


def build_dataset(dates, values, cutoffs, weather, calendar) -> pd.DataFrame:
    return pd.concat([build_rows(dates, values, c, weather, calendar) for c in cutoffs], ignore_index=True)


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
