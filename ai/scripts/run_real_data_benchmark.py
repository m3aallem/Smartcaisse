"""Données réelles : l'IA de SmartCaisse sur le fichier Kaggle « French Bakery Daily Sales ».

Usage :
  python scripts/run_real_data_benchmark.py                       # French Bakery (data/raw/Bakery sales.csv)
  python scripts/run_real_data_benchmark.py --till export.csv --map colonnes.json --name cafe_pilote_1
       (export de caisse d'un café pilote ; colonnes.json = {"product": "Désignation", ...}, calendrier tunisien)
Résultats : reports/<nom>.json et reports/<nom>.png

Quatre questions, chacune avec un test honnête (le modèle ne voit jamais l'avenir) :
1. Prévision : sur les 12 dernières semaines, le modèle bat-il la règle « moyenne des 4 mêmes jours » ?
   a) chiffre d'affaires de la boutique ; b) quantités des 15 articles les plus vendus (pour la production).
2. Le produit tel qu'il tourne en ligne (sélection automatique modèle/règle) : erreur réellement obtenue.
3. Paniers : les règles apprises sur les 2 premiers tiers de la période tiennent-elles sur le dernier tiers ?
4. Anomalies : combien d'alertes par quinzaine sur une vraie boutique, et lesquelles ?
"""
import argparse
import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from smartcaisse_ai.anomalies import detect_anomalies  # noqa: E402
from smartcaisse_ai.data import RAW, daily_series, load_french_bakery, load_till_csv  # noqa: E402
from smartcaisse_ai.evaluate import backtest, summarize, wmape  # noqa: E402
from smartcaisse_ai.forecast import HORIZON  # noqa: E402
from smartcaisse_ai.menu import associations  # noqa: E402
from smartcaisse_ai.predict import forecast_next_days  # noqa: E402

REPORTS = ROOT / "reports"
TEST_WEEKS = 12
METHODS = ["same_weekday_mean", "last_week", "lightgbm", "lightgbm_no_day_of_month"]
LABELS = {
    "same_weekday_mean": "Règle actuelle (moyenne des 4 mêmes jours)",
    "last_week": "Même jour la semaine dernière",
    "lightgbm": "LightGBM (calendrier du pays + tendance)",
    "lightgbm_no_day_of_month": "LightGBM sans position dans le mois",
}


def overview(sales: pd.DataFrame) -> dict:
    daily = sales.groupby("date")["revenue"].sum()
    full = pd.date_range(daily.index.min(), daily.index.max())
    closed = full.difference(daily.index)
    return {
        "first_day": str(full.min().date()),
        "last_day": str(full.max().date()),
        "days": len(full),
        "closed_days": len(closed),
        "closed_weekdays": pd.Series(closed.day_name()).value_counts().to_dict(),
        "tickets": int(sales["ticket"].nunique()),
        "lines": int(len(sales)),
        "articles": int(sales["product"].nunique()),
        "revenue": round(float(sales["revenue"].sum()), 0),
        "avg_ticket": round(float(sales.groupby("ticket")["revenue"].sum().mean()), 2),
        "avg_day": round(float(daily.reindex(full, fill_value=0).mean()), 0),
    }


def forecasting(sales: pd.DataFrame, country: str) -> dict:
    out = {}
    revenue = daily_series(sales, ["store"], "revenue")
    res_rev = backtest(revenue, None, country=country, test_weeks=TEST_WEEKS)
    top = sales.groupby("product")["qty"].sum().nlargest(15).index
    qty = daily_series(sales[sales["product"].isin(top)], ["product"], "qty")
    res_qty = backtest(qty, None, country=country, test_weeks=TEST_WEEKS)

    for key, res in (("revenue", res_rev), ("top15_quantities", res_qty)):
        table = summarize(res, METHODS)
        out[key] = table.to_dict("records")
        print(f"\n=== Prévision : {key} ({len(res)} prévisions testées) ===")
        print(table.assign(method=table["method"].map(LABELS)).to_string(index=False))

    per_product = []
    for name, g in res_qty.groupby("series"):
        per_product.append(
            {
                "article": name,
                "wmape_rule": round(wmape(g["y"].to_numpy(), g["same_weekday_mean"].to_numpy()), 1),
                "wmape_model": round(wmape(g["y"].to_numpy(), g["lightgbm"].to_numpy()), 1),
                "units_per_day": round(float(g["y"].mean()), 1),
            }
        )
    out["per_product"] = sorted(per_product, key=lambda r: -r["units_per_day"])
    out["model_wins_products"] = sum(r["wmape_model"] < r["wmape_rule"] for r in per_product)

    # Gaspillage / ruptures : en unités, combien d'écart absolu par jour pour les 15 articles ?
    gap_rule = (res_qty["y"] - res_qty["same_weekday_mean"]).abs().sum() / res_qty["date"].nunique()
    gap_model = (res_qty["y"] - res_qty["lightgbm"]).abs().sum() / res_qty["date"].nunique()
    out["units_off_per_day"] = {"rule": round(float(gap_rule), 1), "model": round(float(gap_model), 1)}
    return out, res_rev


def production_replay(sales: pd.DataFrame, country: str) -> dict:
    """Rejoue le service en ligne : chaque semaine, forecast_next_days() avec l'historique connu ce jour-là."""
    daily = sales.groupby("date")["revenue"].sum()
    daily = daily.reindex(pd.date_range(daily.index.min(), daily.index.max()), fill_value=0.0)
    last = len(daily) - 1
    actual, chosen, rule, picks = [], [], [], []
    for k in range(TEST_WEEKS, 0, -1):
        cutoff = last - HORIZON * k
        history = [{"date": d.strftime("%Y-%m-%d"), "value": float(v)} for d, v in daily.iloc[: cutoff + 1].items()]
        result = forecast_next_days(history, country=country)
        actual.extend(daily.iloc[cutoff + 1 : cutoff + 1 + HORIZON].to_numpy())
        chosen.extend(result.values)
        rule.extend(result.baseline)
        picks.append(result.method)
    actual, chosen, rule = map(np.asarray, (actual, chosen, rule))
    out = {
        "weeks": TEST_WEEKS,
        "wmape_smartcaisse": round(wmape(actual, chosen), 2),
        "wmape_rule_only": round(wmape(actual, rule), 2),
        "weeks_model_chosen": picks.count("lightgbm"),
    }
    print("\n=== Produit SmartCaisse rejoué semaine par semaine ===")
    print(out)
    return out


def to_orders(sales: pd.DataFrame) -> list[dict]:
    orders = []
    for ticket, g in sales.groupby("ticket", sort=False):
        first = g.iloc[0]
        orders.append(
            {
                "created_at": f"{first['date'].date()}T{first['time']}",
                "server_name": str(first.get("server", "caisse")),
                "status": "annulee" if (g.get("status", pd.Series(["payee"])) == "annulee").all() else "payee",
                "total": float(g["revenue"].sum()),
                "lines": [
                    {"product_id": p, "name": p, "quantity": float(q), "unit_price": float(u)}
                    for p, q, u in zip(g["product"], g["qty"], g["unit_price"])
                ],
            }
        )
    return orders


def baskets(sales: pd.DataFrame) -> dict:
    """Règles apprises sur les 2 premiers tiers de la période, vérifiées sur le dernier tiers (tickets jamais vus)."""
    if "status" in sales:
        sales = sales[sales["status"] == "payee"]
    split = sales["date"].min() + (sales["date"].max() - sales["date"].min()) * 2 / 3
    train = sales[sales["date"] < split]
    test = sales[sales["date"] >= split]
    products = [{"id": p, "name": p, "available": True} for p in sales["product"].unique()]
    min_orders = max(10, int(train["ticket"].nunique() * 0.002))  # 0,2 % des tickets
    learned = associations(to_orders(train), products, min_orders=min_orders, top=20)

    test_baskets = test.groupby("ticket")["product"].apply(set)
    n = len(test_baskets)
    checked = []
    for source, items in learned["suggestions"].items():
        has_x = test_baskets[test_baskets.map(lambda b, s=source: s in b)]
        for item in items:
            if len(has_x) < 30:
                continue
            target = item["product_id"]
            conf = has_x.map(lambda b, t=target: t in b).mean()
            base = test_baskets.map(lambda b, t=target: t in b).mean()
            checked.append(
                {
                    "si": source,
                    "proposer": target,
                    "confiance_apprise_pct": item["confidence_pct"],
                    "confiance_verifiee_pct": round(float(conf) * 100, 1),
                    "taux_de_base_pct": round(float(base) * 100, 1),
                    "lift_verifie": round(float(conf / base), 2) if base else None,
                }
            )
    held = [c for c in checked if c["lift_verifie"] and c["lift_verifie"] >= 1.2 and c["confiance_verifiee_pct"] >= 30]
    print(f"\n=== Paniers : {len(checked)} suggestions de caisse apprises, {len(held)} tiennent sur la période suivante ===")
    for c in checked[:15]:
        print(c)
    return {
        "split_date": str(split.date()),
        "tickets_learning": int(train["ticket"].nunique()),
        "tickets_checking": int(n),
        "min_orders_pair": min_orders,
        "top_pairs_learned": [
            {k: r[k] for k in ("if_name", "then_name", "orders_together", "confidence_pct", "lift")}
            for r in learned["pairs"][:10]
        ],
        "suggestions_checked": checked,
        "suggestions_holding": len(held),
    }


def anomalies(sales: pd.DataFrame, currency: str, country: str) -> dict:
    """Détecteur appliqué tous les 14 jours (fenêtres sans chevauchement), 120 jours d'historique comme en ligne."""
    orders = pd.DataFrame(to_orders(sales))
    orders["day"] = pd.to_datetime(orders["created_at"]).dt.normalize()
    last = orders["day"].max()
    first_end = orders["day"].min() + pd.Timedelta(days=60)  # au moins 60 jours d'historique
    ends = [last - pd.Timedelta(days=14 * k) for k in range(int((last - first_end).days // 14), -1, -1)]
    windows = []
    for end in ends:
        part = orders[(orders["day"] > end - pd.Timedelta(days=120)) & (orders["day"] <= end)]
        result = detect_anomalies(part.drop(columns="day").to_dict("records"), end=str(end.date()), country=country)
        alerts = [{**a, "message": a["message"].replace(" DT", f" {currency}")} for a in result["alerts"]]
        windows.append({"end": str(end.date()), "alerts": alerts})
    counts = [len(w["alerts"]) for w in windows]
    by_type = pd.Series([a["type"] for w in windows for a in w["alerts"]]).value_counts().to_dict()
    print(f"\n=== Anomalies : {sum(counts)} alertes sur {len(windows)} quinzaines ({by_type}) ===")
    for w in windows:
        for a in w["alerts"]:
            print(w["end"], "|", a["message"])
    return {
        "fortnights": len(windows),
        "alerts_total": int(sum(counts)),
        "fortnights_without_alert": int(sum(c == 0 for c in counts)),
        "by_type": by_type,
        "windows": windows,
    }


def plot(res_rev: pd.DataFrame, path: Path, title: str, currency: str) -> None:
    d = res_rev.sort_values("date")
    fig, ax = plt.subplots(figsize=(11, 4.5))
    ax.plot(d["date"], d["y"], color="black", linewidth=2, label="Ventes réelles")
    ax.plot(d["date"], d["same_weekday_mean"], color="#9c9c9c", linestyle="--", label=LABELS["same_weekday_mean"])
    ax.plot(d["date"], d["lightgbm"], color="#0f766e", linewidth=1.8, label=LABELS["lightgbm"])
    ax.set_title(f"{title} : chiffre d'affaires quotidien, réel et prévisions ({TEST_WEEKS} semaines de test)")
    ax.set_ylabel(f"Chiffre d'affaires ({currency})")
    ax.legend(loc="upper left", fontsize=9)
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(path, dpi=150)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("bakery", nargs="?", default=str(RAW / "Bakery sales.csv"), help="fichier French Bakery")
    parser.add_argument("--till", help="export CSV de la caisse d'un café pilote")
    parser.add_argument("--map", help="JSON {nom SmartCaisse: nom de colonne dans l'export}")
    parser.add_argument("--sep", default=None, help="séparateur du CSV (détecté si absent)")
    parser.add_argument("--name", default=None, help="nom du rapport")
    args = parser.parse_args()

    if args.till:
        mapping = json.loads(Path(args.map).read_text(encoding="utf-8")) if args.map else None
        sales = load_till_csv(Path(args.till), mapping, sep=args.sep)
        name, title, country, currency = args.name or "cafe_pilote", "Café pilote", "TN", "DT"
        dataset = f"Export de caisse : {Path(args.till).name}"
    else:
        sales = load_french_bakery(Path(args.bakery))
        name, title, country, currency = args.name or "real_bakery", "French Bakery", "FR", "€"
        dataset = "Kaggle « French Bakery Daily Sales » (Matthieu Gimbert), une boulangerie française"

    REPORTS.mkdir(exist_ok=True)
    paid = sales[sales["status"] == "payee"] if "status" in sales else sales
    info = overview(paid)
    print("=== Données ===", json.dumps(info, ensure_ascii=False, indent=1), sep="\n")
    fc, res_rev = forecasting(paid, country)
    report = {
        "dataset": dataset,
        "currency": currency,
        "overview": info,
        "forecast": fc,
        "production_replay": production_replay(paid, country),
        "baskets": baskets(sales),
        "anomalies": anomalies(sales, currency, country),
    }
    plot(res_rev, REPORTS / f"{name}.png", title, currency)
    (REPORTS / f"{name}.json").write_text(json.dumps(report, ensure_ascii=False, indent=1, default=str))
    print(f"\nRapport : {REPORTS / (name + '.json')}")


if __name__ == "__main__":
    main()
