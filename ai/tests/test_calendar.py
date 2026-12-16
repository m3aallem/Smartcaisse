"""Tests du calendrier tunisien : dates officielles connues et règles de calcul.

Lancer :  pytest
"""
import pandas as pd
import pytest

from smartcaisse_ai.calendar import calendar_features


@pytest.fixture(scope="module")
def tn():
    table = calendar_features("2025-01-01", "2027-12-31", country="TN")
    return table.set_index("date")


def row(table, day):
    return table.loc[pd.Timestamp(day)]


def test_fetes_nationales_2026(tn):
    assert row(tn, "2026-03-20")["holiday"] == 1  # Indépendance
    assert row(tn, "2026-12-17")["holiday_name"] == "Fête de la Révolution"
    assert row(tn, "2026-01-14")["holiday"] == 0  # n'est plus férié depuis 2021


def test_date_officielle_remplace_le_calcul(tn):
    # Aïd el-Fitr 2025 : 31 mars en Tunisie (le calcul Umm al-Qura donne le 30).
    assert row(tn, "2025-03-31")["eid_fitr_day"] == 1
    assert row(tn, "2025-03-30")["eid_fitr_day"] == 0
    assert row(tn, "2025-03-30")["ramadan_day"] == 30  # dernier jour du Ramadan


def test_ramadan_2026(tn):
    assert row(tn, "2026-02-18")["is_ramadan"] == 0  # le calcul disait 18 février
    assert row(tn, "2026-02-19")["ramadan_day"] == 1
    assert row(tn, "2026-03-19")["ramadan_day"] == 29
    assert row(tn, "2026-03-20")["eid_fitr_day"] == 1
    assert row(tn, "2026-05-27")["eid_adha_day"] == 1


def test_annee_sans_date_officielle_utilise_le_calcul(tn):
    # 2027 : aucune annonce encore, le calcul donne le début du Ramadan le 8 février 2027.
    assert row(tn, "2027-02-08")["ramadan_day"] == 1
    assert row(tn, "2027-03-09")["eid_fitr_day"] == 1


def test_veille_de_fete(tn):
    assert row(tn, "2026-03-19")["holiday_eve"] == 1  # veille de l'Aïd et de l'Indépendance
    assert row(tn, "2026-03-20")["holiday_eve"] == 0  # un jour férié n'est pas une veille


def test_vacances_saison_et_fin_de_mois(tn):
    assert row(tn, "2025-12-25")["school_holiday"] == 1
    assert row(tn, "2026-02-10")["school_holiday"] == 0
    assert row(tn, "2026-07-15")["tourist_season"] == 2
    assert row(tn, "2026-01-15")["tourist_season"] == 0
    assert row(tn, "2026-02-26")["days_to_month_end"] == 2


def test_memes_colonnes_pour_tous_les_pays():
    tn = calendar_features("2023-01-01", "2023-01-31", country="TN")
    us = calendar_features("2023-01-01", "2023-01-31", country="US")
    fr = calendar_features("2023-01-01", "2023-01-31", country="FR")
    assert list(tn.columns) == list(us.columns) == list(fr.columns)
    with pytest.raises(ValueError):
        calendar_features("2023-01-01", "2023-01-31", country="XX")


def test_calendrier_francais():
    fr = calendar_features("2021-01-01", "2022-12-31", country="FR").set_index("date")
    holidays = set(fr.index[fr["holiday"] == 1].strftime("%Y-%m-%d"))
    # Fêtes mobiles calculées depuis Pâques (4 avril 2021, 17 avril 2022).
    assert {"2021-04-05", "2021-05-13", "2021-05-24", "2022-04-18", "2022-05-26", "2022-06-06"} <= holidays
    assert {"2021-07-14", "2022-11-11", "2022-12-25"} <= holidays
    assert row(fr, "2021-07-13")["holiday_eve"] == 1
    assert row(fr, "2021-12-24")["school_holiday"] == 1 and row(fr, "2021-03-10")["school_holiday"] == 0
    assert row(fr, "2022-08-01")["is_ramadan"] == 0
