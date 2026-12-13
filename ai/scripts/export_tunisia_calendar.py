"""Exporte les jours particuliers du calendrier tunisien dans un fichier lisible.

Usage :  python scripts/export_tunisia_calendar.py 2026 2027
Résultat : reports/calendrier_tunisie_<début>_<fin>.csv (à vérifier et compléter chaque année).
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from smartcaisse_ai.calendar import calendar_features  # noqa: E402


def describe(row) -> str:
    parts = []
    is_eid = row.eid_fitr_day or row.eid_adha_day
    if row.holiday_name and not (is_eid and row.holiday_name.startswith("Aïd")):
        parts.append(row.holiday_name)  # le nom de l'Aïd est déjà donné avec son numéro de jour
    if row.ramadan_day:
        parts.append(f"Ramadan, jour {row.ramadan_day}")
    if row.eid_fitr_day:
        parts.append(f"Aïd el-Fitr, jour {row.eid_fitr_day}")
    if row.eid_adha_day:
        parts.append(f"Aïd el-Adha, jour {row.eid_adha_day}")
    if row.holiday_eve:
        parts.append("veille de jour férié")
    if row.school_holiday:
        parts.append("vacances scolaires")
    return " · ".join(parts)


def main() -> None:
    first, last = (sys.argv[1:3] + ["2026", "2027"])[:2] if len(sys.argv) > 1 else ("2026", "2027")
    table = calendar_features(f"{first}-01-01", f"{last}-12-31", country="TN")
    table["evenements"] = table.apply(describe, axis=1)
    notable = table[table["evenements"] != ""][["date", "evenements", "tourist_season"]]
    out = ROOT / "reports" / f"calendrier_tunisie_{first}_{last}.csv"
    notable.to_csv(out, index=False, date_format="%Y-%m-%d")
    print(f"{len(notable)} jours particuliers enregistrés dans {out}")


if __name__ == "__main__":
    main()
