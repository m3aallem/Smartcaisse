"""Calendrier des événements qui font varier les ventes : jours fériés, Ramadan, Aïd,
vacances scolaires, saison touristique.

Trois pays sont gérés :
- "US" : pour le jeu de données de test (cafés de New York, 2023) ;
- "FR" : pour le jeu de données réel French Bakery (boulangerie française, 2021-2022) ;
- "TN" : pour les clients SmartCaisse en Tunisie.

Fêtes religieuses (calendrier lunaire de l'Hégire) :
1. on calcule d'abord les dates avec le calendrier Umm al-Qura (bibliothèque `hijridate`),
   ce qui donne une date pour n'importe quelle année ;
2. les dates OFFICIELLES annoncées par le Mufti de la République remplacent ensuite le calcul.
   En Tunisie, la date dépend de l'observation du croissant de lune : elle peut différer d'un
   jour du calcul (exemple : Aïd el-Fitr 2025 le 31 mars en Tunisie, le 30 selon le calcul).

À mettre à jour chaque année : TN_OFFICIAL (fêtes religieuses) et TN_SCHOOL_HOLIDAYS.
"""
from datetime import date, timedelta

import pandas as pd
from dateutil.easter import easter
from hijridate import Gregorian, Hijri

# ------------------------------------------------------------------------- États-Unis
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

# ------------------------------------------------------------------------- Tunisie
# Fêtes nationales à date fixe (liste fixée par le décret présidentiel n° 2021-223 :
# la fête de la Révolution est le 17 décembre).
TN_FIXED_HOLIDAYS = {
    (1, 1): "Jour de l'An",
    (3, 20): "Fête de l'Indépendance",
    (4, 9): "Journée des Martyrs",
    (5, 1): "Fête du Travail",
    (7, 25): "Fête de la République",
    (8, 13): "Fête de la Femme",
    (10, 15): "Fête de l'Évacuation",
    (12, 17): "Fête de la Révolution",
}

# Dates officielles annoncées en Tunisie, par année de l'Hégire. Elles remplacent le calcul.
# Clés possibles : ramadan_start, eid_fitr, eid_adha, hijri_new_year, mawlid.
TN_OFFICIAL = {
    1446: {
        "ramadan_start": "2025-03-01",  # le 30 mars 2025 était le dernier (30e) jour du Ramadan
        "eid_fitr": "2025-03-31",  # annonce du Mufti du 29 mars 2025
    },
    1447: {
        "ramadan_start": "2026-02-19",  # le 19 mars 2026 était le 29e jour du Ramadan
        "eid_fitr": "2026-03-20",  # annonce du Mufti du 19 mars 2026
        "eid_adha": "2026-05-27",  # annonce du Mufti (1er Dhou al-Hijja = 18 mai 2026)
    },
}

# Durée prise en compte (en jours) pour chaque fête religieuse.
EID_FITR_DAYS = 3  # effet sur les ventes : on suit 3 jours de fête
EID_ADHA_DAYS = 3
HOLIDAY_DAYS = {"eid_fitr": 2, "eid_adha": 2, "hijri_new_year": 1, "mawlid": 1}  # jours fériés officiels

# Vacances scolaires (primaire, collège, lycée), dates officielles du ministère de l'Éducation.
# Seules les périodes confirmées sont listées ; les autres restent à compléter.
TN_SCHOOL_HOLIDAYS = [
    ("2025-10-27", "2025-11-02"),  # mi-trimestre 1
    ("2025-12-22", "2026-01-04"),  # hiver
    ("2026-07-01", "2026-09-14"),  # été (fin d'année le 30 juin, rentrée le 15 septembre 2026)
    ("2026-10-26", "2026-11-01"),  # mi-trimestre 1
    ("2026-12-14", "2026-12-27"),  # hiver
]

# Saison touristique (zone de Sousse) par mois : 0 = basse, 1 = moyenne, 2 = haute.
# C'est une HYPOTHÈSE de départ : le modèle apprend lui-même l'effet réel de chaque niveau,
# et la grille sera ajustée avec les données des clients (et par ville).
TN_TOURIST_SEASON = {1: 0, 2: 0, 3: 0, 4: 1, 5: 1, 6: 2, 7: 2, 8: 2, 9: 2, 10: 1, 11: 0, 12: 0}

CALENDAR_FEATURES = [
    "holiday",
    "holiday_eve",
    "is_ramadan",
    "ramadan_day",
    "eid_fitr_day",
    "eid_adha_day",
    "school_holiday",
    "tourist_season",
    "days_to_month_end",
]


def _parse(value: str) -> date:
    return date.fromisoformat(value)


def tunisia_religious_events(hijri_year: int) -> dict[str, date]:
    """Dates des fêtes religieuses d'une année de l'Hégire : calcul, puis dates officielles."""
    events = {
        "hijri_new_year": Hijri(hijri_year, 1, 1).to_gregorian(),
        "mawlid": Hijri(hijri_year, 3, 12).to_gregorian(),
        "ramadan_start": Hijri(hijri_year, 9, 1).to_gregorian(),
        "eid_fitr": Hijri(hijri_year, 10, 1).to_gregorian(),
        "eid_adha": Hijri(hijri_year, 12, 10).to_gregorian(),
    }
    for key, value in TN_OFFICIAL.get(hijri_year, {}).items():
        events[key] = _parse(value)
    return {key: date(d.year, d.month, d.day) for key, d in events.items()}


def _hijri_years_covering(start: date, end: date) -> range:
    first = Gregorian(start.year, start.month, start.day).to_hijri().year - 1
    last = Gregorian(end.year, end.month, end.day).to_hijri().year + 1
    return range(first, last + 1)


def tunisia_calendar(start: str | date, end: str | date) -> pd.DataFrame:
    """Une ligne par jour entre start et end, avec les variables de calendrier tunisiennes."""
    start, end = pd.Timestamp(start).date(), pd.Timestamp(end).date()
    days = pd.date_range(start, end, freq="D")
    table = pd.DataFrame({"date": days})
    holidays: dict[date, str] = {}
    ramadan_day: dict[date, int] = {}
    eid_fitr_day: dict[date, int] = {}
    eid_adha_day: dict[date, int] = {}

    # Fêtes nationales à date fixe.
    for day in days:
        name = TN_FIXED_HOLIDAYS.get((day.month, day.day))
        if name:
            holidays[day.date()] = name

    # Fêtes religieuses.
    labels = {
        "eid_fitr": "Aïd el-Fitr",
        "eid_adha": "Aïd el-Adha",
        "hijri_new_year": "Nouvel An de l'Hégire",
        "mawlid": "Mouled",
    }
    for hijri_year in _hijri_years_covering(start, end):
        events = tunisia_religious_events(hijri_year)
        ramadan_length = (events["eid_fitr"] - events["ramadan_start"]).days  # 29 ou 30 jours
        for i in range(ramadan_length):
            ramadan_day[events["ramadan_start"] + timedelta(days=i)] = i + 1
        for i in range(EID_FITR_DAYS):
            eid_fitr_day[events["eid_fitr"] + timedelta(days=i)] = i + 1
        for i in range(EID_ADHA_DAYS):
            eid_adha_day[events["eid_adha"] + timedelta(days=i)] = i + 1
        for key, label in labels.items():
            for i in range(HOLIDAY_DAYS[key]):
                holidays.setdefault(events[key] + timedelta(days=i), label)

    school = set()
    for first, last in TN_SCHOOL_HOLIDAYS:
        school.update(d.date() for d in pd.date_range(first, last, freq="D"))

    as_date = [d.date() for d in days]
    table["holiday_name"] = [holidays.get(d, "") for d in as_date]
    table["holiday"] = (table["holiday_name"] != "").astype(int)
    table["holiday_eve"] = [int((d + timedelta(days=1)) in holidays and d not in holidays) for d in as_date]
    table["ramadan_day"] = [ramadan_day.get(d, 0) for d in as_date]
    table["is_ramadan"] = (table["ramadan_day"] > 0).astype(int)
    table["eid_fitr_day"] = [eid_fitr_day.get(d, 0) for d in as_date]
    table["eid_adha_day"] = [eid_adha_day.get(d, 0) for d in as_date]
    table["school_holiday"] = [int(d in school) for d in as_date]
    table["tourist_season"] = [TN_TOURIST_SEASON[d.month] for d in as_date]
    table["days_to_month_end"] = (days + pd.offsets.MonthEnd(0) - days).days
    return table


def us_calendar(start: str | date, end: str | date) -> pd.DataFrame:
    """Calendrier minimal pour le jeu de données de test (New York) : jours fériés uniquement."""
    days = pd.date_range(pd.Timestamp(start), pd.Timestamp(end), freq="D")
    table = pd.DataFrame({"date": days})
    table["holiday_name"] = ""
    table["holiday"] = days.isin(US_HOLIDAYS_2023).astype(int)
    table["holiday_eve"] = (days + pd.Timedelta(days=1)).isin(US_HOLIDAYS_2023).astype(int) * (1 - table["holiday"])
    for column in ["is_ramadan", "ramadan_day", "eid_fitr_day", "eid_adha_day", "school_holiday", "tourist_season"]:
        table[column] = 0
    table["days_to_month_end"] = (days + pd.offsets.MonthEnd(0) - days).days
    return table


# ------------------------------------------------------------------------- France
# Vacances scolaires COMMUNES aux trois zones (Toussaint, Noël, été). Les vacances d'hiver et de
# printemps diffèrent selon la zone et la boulangerie n'est pas localisée : elles ne sont pas mises.
FR_SCHOOL_HOLIDAYS = [
    ("2020-12-19", "2021-01-03"),
    ("2021-07-07", "2021-09-01"),
    ("2021-10-23", "2021-11-07"),
    ("2021-12-18", "2022-01-02"),
    ("2022-07-08", "2022-08-31"),
    ("2022-10-22", "2022-11-06"),
]
FR_FIXED_HOLIDAYS = {(1, 1), (5, 1), (5, 8), (7, 14), (8, 15), (11, 1), (11, 11), (12, 25)}


def france_holidays(years) -> set[date]:
    days = set()
    for year in years:
        days |= {date(year, m, d) for m, d in FR_FIXED_HOLIDAYS}
        e = easter(year)
        days |= {e + timedelta(days=1), e + timedelta(days=39), e + timedelta(days=50)}  # lundi de Pâques, Ascension, Pentecôte
    return days


def france_calendar(start: str | date, end: str | date) -> pd.DataFrame:
    """Calendrier français : jours fériés et vacances scolaires communes. Été = saison haute (hypothèse)."""
    days = pd.date_range(pd.Timestamp(start), pd.Timestamp(end), freq="D")
    holidays = france_holidays(range(days.min().year, days.max().year + 2))
    as_date = [d.date() for d in days]
    table = pd.DataFrame({"date": days})
    table["holiday_name"] = ""
    table["holiday"] = [int(d in holidays) for d in as_date]
    table["holiday_eve"] = [int((d + timedelta(days=1)) in holidays and d not in holidays) for d in as_date]
    for column in ["is_ramadan", "ramadan_day", "eid_fitr_day", "eid_adha_day"]:
        table[column] = 0
    school = set()
    for first, last in FR_SCHOOL_HOLIDAYS:
        school |= {d.date() for d in pd.date_range(first, last)}
    table["school_holiday"] = [int(d in school) for d in as_date]
    table["tourist_season"] = [int(d.month in (7, 8)) for d in as_date]
    table["days_to_month_end"] = (days + pd.offsets.MonthEnd(0) - days).days
    return table


def calendar_features(start, end, country: str = "TN") -> pd.DataFrame:
    """Point d'entrée unique : les mêmes colonnes quel que soit le pays."""
    builders = {"TN": tunisia_calendar, "US": us_calendar, "FR": france_calendar}
    if country not in builders:
        raise ValueError(f"Pays non géré : {country}")
    table = builders[country](start, end)
    return table[["date", "holiday_name", *CALENDAR_FEATURES]]  # même ordre de colonnes partout
