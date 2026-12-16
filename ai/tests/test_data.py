"""Lecture des données réelles : fichier French Bakery et exports de caisse des cafés pilotes."""
import pandas as pd
import pytest

from smartcaisse_ai.data import load_french_bakery, load_till_csv, parse_amount, parse_euro


def test_prix_en_euros():
    assert parse_euro("0,90 €") == pytest.approx(0.9)
    assert parse_euro("1,20 €") == pytest.approx(1.2)
    assert parse_amount("3,500 DT") == pytest.approx(3.5)
    assert parse_amount("12.000") == pytest.approx(12.0)


def test_french_bakery(tmp_path):
    path = tmp_path / "Bakery sales.csv"
    pd.DataFrame(
        {
            "date": ["2021-01-02", "2021-01-02", "2021-01-02", "2021-01-02", "2021-01-03"],
            "time": ["08:38", "08:38", "09:14", "09:20", "10:00"],
            "ticket_number": [150040.0, 150040.0, 150041.0, 150042.0, 150043.0],
            "article": ["BAGUETTE", "PAIN AU CHOCOLAT", "TRADITIONAL BAGUETTE", ".", "CROISSANT"],
            "Quantity": [1.0, 3.0, 2.0, 1.0, -1.0],
            "unit_price": ["0,90 €", "1,20 €", "1,20 €", "0,00 €", "1,10 €"],
        }
    ).to_csv(path)  # le vrai fichier a une colonne d'index sans nom
    sales = load_french_bakery(path)
    assert len(sales) == 3  # l'article « . » et la quantité négative (retour) sont retirés
    assert sales["revenue"].sum() == pytest.approx(0.9 + 3.6 + 2.4)
    assert sales.groupby("ticket").size().to_dict() == {150040: 2, 150041: 1}


def test_export_de_caisse_avec_noms_de_colonnes_du_cafe(tmp_path):
    path = tmp_path / "export.csv"
    path.write_text(
        "Date;Heure;N° ticket;Désignation;Qté;PU;Serveur;Etat\n"
        "05/03/2026;08:10;A1;Capucin;2;2,500;Sarra;Payé\n"
        "05/03/2026;08:10;A1;Croissant;1;1,200;Sarra;Payé\n"
        "05/03/2026;09:00;A2;Thé;1;1,500;Sami;Annulé\n",
        encoding="utf-8",
    )
    cols = {"date": "Date", "time": "Heure", "ticket": "N° ticket", "product": "Désignation", "qty": "Qté",
            "unit_price": "PU", "server": "Serveur", "status": "Etat"}
    sales = load_till_csv(path, cols, sep=";")
    assert sales["date"].iloc[0] == pd.Timestamp("2026-03-05")  # jour en premier, comme en Tunisie
    assert sales["revenue"].tolist() == pytest.approx([5.0, 1.2, 1.5])
    assert sales["status"].tolist() == ["payee", "payee", "annulee"]


def test_export_incomplet_message_clair(tmp_path):
    path = tmp_path / "export.csv"
    path.write_text("Date,Article\n05/03/2026,Capucin\n", encoding="utf-8")
    with pytest.raises(ValueError, match="Colonnes introuvables"):
        load_till_csv(path)
