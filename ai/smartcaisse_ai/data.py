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
