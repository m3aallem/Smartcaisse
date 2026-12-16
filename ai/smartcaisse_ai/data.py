"""Chargement et mise au format commun des données de ventes.

Chaque source (Coffee Shop, French Bakery, plus tard les caisses tunisiennes) est convertie
dans le MÊME format de lignes de vente, puis agrégée par jour. Les modèles ne connaissent
que ce format : changer de source ne change pas les modèles.
"""
import json
from pathlib import Path

import pandas as pd

RAW = Path(__file__).resolve().parents[1] / "data" / "raw"

# Format commun d'une ligne de vente.
SALES_COLUMNS = ["date", "time", "store", "product", "category", "qty", "unit_price", "revenue"]


def load_coffee_shop(path: Path = RAW / "coffee_shop_sales.xlsx") -> pd.DataFrame:
    """Lit le fichier Maven « Coffee Shop Sales » et le convertit au format commun."""
    df = pd.read_excel(path)
    sales = pd.DataFrame(
        {
            "date": pd.to_datetime(df["transaction_date"]).dt.normalize(),
            "time": df["transaction_time"].astype(str),
            "store": df["store_location"],
            "product": df["product_detail"],
            "category": df["product_category"],
            "qty": df["transaction_qty"],
            "unit_price": df["unit_price"],
        }
    )
    sales["revenue"] = sales["qty"] * sales["unit_price"]
    return sales[SALES_COLUMNS]


def parse_euro(value) -> float:
    """« 1,20 € » -> 1.2 (format des prix du fichier French Bakery)."""
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).replace("€", "").replace("\u00a0", "").replace(" ", "").replace(",", ".")
    return float(text) if text else float("nan")


def load_french_bakery(path: Path = RAW / "Bakery sales.csv") -> pd.DataFrame:
    """Lit le fichier Kaggle « French Bakery Daily Sales » (une boulangerie française, 2021-2022).

    Une ligne = un article d'un ticket : date, time, ticket_number, article, Quantity, unit_price.
    Différences avec une caisse de café tunisienne, à garder en tête :
    - pas de coût de revient : pas de marge, donc pas de matrice d'ingénierie du menu complète ;
    - pas de serveur ni d'annulation : le détecteur d'annulations ne peut pas être évalué ;
    - des quantités NÉGATIVES (retours, corrections de caisse) : on les retire des ventes ;
    - l'article « . » et les lignes à prix nul sont des artefacts de caisse : retirés aussi.
    La colonne `ticket` est gardée : elle sert à l'analyse des paniers.
    """
    df = pd.read_csv(path)
    df.columns = [c.strip().lower() for c in df.columns]
    df = df.loc[:, ~df.columns.str.startswith("unnamed")]
    sales = pd.DataFrame(
        {
            "date": pd.to_datetime(df["date"]).dt.normalize(),
            "time": df["time"].astype(str),
            "store": "French Bakery",
            "product": df["article"].astype(str).str.strip(),
            "category": "boulangerie",
            "qty": pd.to_numeric(df["quantity"], errors="coerce"),
            "unit_price": df["unit_price"].map(parse_euro),
            "ticket": df["ticket_number"].astype("int64"),
        }
    )
    sales = sales[(sales["qty"] > 0) & (sales["unit_price"] > 0) & (sales["product"] != ".")]
    sales["revenue"] = sales["qty"] * sales["unit_price"]
    return sales[[*SALES_COLUMNS, "ticket"]].reset_index(drop=True)


# Colonnes du format SmartCaisse pour l'import d'un export de caisse (pilotes) : les noms de gauche
# sont ceux attendus ; `columns` permet de dire comment ils s'appellent dans l'export du café.
TILL_COLUMNS = {
    "date": "date",  # jour de la vente (JJ/MM/AAAA ou AAAA-MM-JJ)
    "time": "time",  # heure (facultatif)
    "ticket": "ticket",  # numéro de ticket : regroupe les articles d'une même commande
    "product": "product",  # nom de l'article
    "qty": "qty",  # quantité
    "unit_price": "unit_price",  # prix unitaire (« 3,500 », « 3.5 DT » acceptés)
    "category": "category",  # facultatif
    "server": "server",  # facultatif : serveur ou caissier
    "status": "status",  # facultatif : payée / annulée
}
OPTIONAL_TILL = {"time", "category", "server", "status"}


def parse_amount(value) -> float:
    """« 3,500 », « 3.500 DT », « 1,20 € », 4 -> nombre. Le séparateur décimal peut être , ou ."""
    if isinstance(value, (int, float)):
        return float(value)
    text = "".join(c for c in str(value) if c.isdigit() or c in ",.-")
    return float(text.replace(",", ".")) if text else float("nan")


def load_till_csv(path: Path, columns: dict | None = None, store: str = "Café pilote", sep: str | None = None,
                  dayfirst: bool = True) -> pd.DataFrame:
    """Lit l'export CSV d'une caisse existante (« Gardez votre caisse ») et le met au format commun.

    columns : {nom SmartCaisse: nom dans l'export}, ex. {"product": "Désignation", "qty": "Qté"}.
    Les lignes annulées (statut contenant « annul ») sont gardées à part dans la colonne `status`.
    """
    mapping = {**TILL_COLUMNS, **(columns or {})}
    df = pd.read_csv(path, sep=sep, engine="python", encoding="utf-8-sig")
    missing = [k for k, col in mapping.items() if k not in OPTIONAL_TILL and col not in df.columns]
    if missing:
        raise ValueError(f"Colonnes introuvables dans l'export : {[mapping[k] for k in missing]}. Colonnes lues : {list(df.columns)}")

    def col(key, default):
        return df[mapping[key]] if mapping[key] in df.columns else default

    sales = pd.DataFrame(
        {
            "date": pd.to_datetime(df[mapping["date"]], dayfirst=dayfirst, format="mixed").dt.normalize(),
            "time": col("time", "12:00").astype(str) if mapping["time"] in df.columns else "12:00",
            "store": store,
            "product": df[mapping["product"]].astype(str).str.strip(),
            "category": col("category", "") if mapping["category"] in df.columns else "",
            "qty": df[mapping["qty"]].map(parse_amount),
            "unit_price": df[mapping["unit_price"]].map(parse_amount),
            "ticket": df[mapping["ticket"]].astype(str).str.strip(),
            "server": col("server", "caisse") if mapping["server"] in df.columns else "caisse",
            "status": col("status", "payee") if mapping["status"] in df.columns else "payee",
        }
    )
    sales["status"] = ["annulee" if "annul" in str(v).lower() else "payee" for v in sales["status"]]
    sales = sales[(sales["qty"] > 0) & (sales["unit_price"] >= 0) & (sales["product"] != "")]
    sales["revenue"] = sales["qty"] * sales["unit_price"]
    return sales[[*SALES_COLUMNS, "ticket", "server", "status"]].reset_index(drop=True)


def daily_series(sales: pd.DataFrame, by: list[str], value: str = "revenue") -> pd.DataFrame:
    """Agrège les ventes par jour et par série (ex : by=["store"] -> CA par café et par jour).

    Résultat : colonnes date, series, y. Les jours sans vente sont ajoutés avec y = 0,
    sinon un modèle croirait qu'un jour fermé n'existe pas.
    """
    daily = sales.groupby(["date", *by], as_index=False)[value].sum()
    daily["series"] = daily[by].astype(str).agg(" | ".join, axis=1)
    pivot = daily.pivot_table(index="date", columns="series", values=value, fill_value=0)
    full_days = pd.date_range(pivot.index.min(), pivot.index.max(), freq="D")
    pivot = pivot.reindex(full_days, fill_value=0)
    pivot.index.name = "date"
    return pivot.reset_index().melt(id_vars="date", var_name="series", value_name="y")


def load_weather(path: Path = RAW / "weather_new_york_2023.json") -> pd.DataFrame:
    """Météo quotidienne : température maximale (°C) et pluie (mm)."""
    raw = json.loads(Path(path).read_text())
    return pd.DataFrame(
        {
            "date": pd.to_datetime(raw["time"]),
            "temp_max": raw["temperature_2m_max"],
            "rain_mm": raw["precipitation_sum"],
        }
    )
