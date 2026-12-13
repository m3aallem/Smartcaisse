"""Phase 1 : compare les méthodes de prévision sur le dataset Coffee Shop.

Usage :  python scripts/run_forecast_benchmark.py
Résultats : reports/phase1_forecast.json et reports/phase1_forecast.png
"""
import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")  # génère des images sans écran
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from smartcaisse_ai.data import daily_series, load_coffee_shop, load_weather  # noqa: E402
from smartcaisse_ai.evaluate import backtest, summarize, wmape  # noqa: E402

REPORTS = ROOT / "reports"
METHODS = ["same_weekday_mean", "last_week", "lightgbm", "lightgbm_no_day_of_month", "lightgbm_weather"]
LABELS = {
    "same_weekday_mean": "Méthode actuelle (moyenne des 4 mêmes jours)",
    "last_week": "Même jour la semaine dernière",
    "lightgbm": "LightGBM (calendrier + tendance)",
    "lightgbm_no_day_of_month": "LightGBM sans le jour du mois (contrôle)",
    "lightgbm_weather": "LightGBM + météo",
}


def run(name: str, daily, weather) -> dict:
    results = backtest(daily, weather, country="US")  # jeu de test new-yorkais
    table = summarize(results, METHODS)
    per_horizon = {
        method: [round(wmape(g["y"].to_numpy(), g[method].to_numpy()), 2) for _, g in results.groupby("horizon")]
        for method in METHODS
    }
    print(f"\n=== {name} ({daily['series'].nunique()} séries, {len(results)} prévisions testées) ===")
    print(table.assign(method=table["method"].map(LABELS)).to_string(index=False))
    return {"name": name, "summary": table.to_dict("records"), "wmape_by_horizon": per_horizon, "results": results}


def plot_store(results, path: Path) -> None:
    """Réel vs prévisions pour un café sur les 56 jours de test.

    Chaque coupure hebdomadaire prévoit J+1 à J+7 : mises bout à bout, les 8 semaines
    couvrent chaque jour de test une seule fois.
    """
    store = results["series"].iloc[0]
    d = results[results["series"] == store].sort_values("date")
    fig, ax = plt.subplots(figsize=(11, 4.5))
    ax.plot(d["date"], d["y"], color="black", linewidth=2, label="Ventes réelles")
    ax.plot(d["date"], d["same_weekday_mean"], color="#9c9c9c", linestyle="--", label=LABELS["same_weekday_mean"])
    ax.plot(d["date"], d["lightgbm"], color="#0f766e", linewidth=1.8, label=LABELS["lightgbm"])
    for cutoff_date in d.groupby("cutoff")["date"].min():
        ax.axvline(cutoff_date, color="#d0d0d0", linewidth=0.8, zorder=0)
    ax.set_title(f"Chiffre d'affaires quotidien, {store} : réel et prévisions sur 8 semaines de test")
    ax.set_ylabel("Chiffre d'affaires ($)")
    ax.legend(loc="upper left", fontsize=9)
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(path, dpi=150)


def main() -> None:
    REPORTS.mkdir(exist_ok=True)
    sales = load_coffee_shop()
    weather = load_weather()

    by_store = run("Chiffre d'affaires par café", daily_series(sales, ["store"], "revenue"), weather)
    by_category = run(
        "Quantités par café et par catégorie (pour les achats)",
        daily_series(sales, ["store", "category"], "qty"),
        weather,
    )

    plot_store(by_store["results"], REPORTS / "phase1_forecast.png")
    report = {
        "dataset": "Maven Analytics Coffee Shop Sales (3 cafés, New York, janvier-juin 2023)",
        "test": "8 dernières semaines, prévision des 7 jours suivant chaque coupure hebdomadaire",
        "experiments": [
            {k: v for k, v in exp.items() if k != "results"} for exp in (by_store, by_category)
        ],
    }
    (REPORTS / "phase1_forecast.json").write_text(json.dumps(report, indent=2, ensure_ascii=False))
    print(f"\nRapport : {REPORTS / 'phase1_forecast.json'}")


if __name__ == "__main__":
    main()
