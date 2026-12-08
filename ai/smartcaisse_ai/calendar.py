"""Jours fériés et événements, utilisés comme variables par les modèles.

Le dataset de test est à New York (2023) : on utilise donc les jours fériés américains.
Pour la Tunisie, on ajoutera les fêtes nationales, le Ramadan, l'Aïd et la saison touristique.
"""
import pandas as pd

US_HOLIDAYS_2023 = pd.to_datetime(
    [
        "2023-01-01",  # Nouvel an
        "2023-01-02",  # Nouvel an (jour chômé)
        "2023-01-16",  # Martin Luther King Day
        "2023-02-20",  # Presidents' Day
        "2023-05-29",  # Memorial Day
        "2023-06-19",  # Juneteenth
    ]
)


def is_holiday(dates: pd.Series, holidays: pd.DatetimeIndex = US_HOLIDAYS_2023) -> pd.Series:
    return dates.isin(holidays).astype(int)
