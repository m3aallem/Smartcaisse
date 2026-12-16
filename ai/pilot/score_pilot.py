"""Bilan chiffré d'un café pilote à partir des trois fichiers remplis chaque semaine.

Usage :  python pilot/score_pilot.py pilot/cafe1/
Le dossier contient journal_previsions.csv, revue_alertes.csv, revue_suggestions.csv (modèles dans pilot/).
"""
import sys
from pathlib import Path

import pandas as pd


def wmape(actual, predicted) -> float:
    actual, predicted = pd.Series(actual, dtype=float), pd.Series(predicted, dtype=float)
    return float((actual - predicted).abs().sum() / actual.abs().sum() * 100)


def forecasts(path: Path) -> None:
    j = pd.read_csv(path).dropna(subset=["reel"])
    j = j[j["reel"] > 0]
    print(f"\n1. PRÉVISIONS ({len(j)} jours renseignés)")
    if j.empty:
        print("   (aucun jour renseigné)")
        return
    for col, label in (("estimation_gerant", "Estimation du gérant"), ("smartcaisse", "SmartCaisse"), ("regle", "Règle simple")):
        part = j.dropna(subset=[col])
        if len(part):
            print(f"   {label:<22} erreur moyenne {wmape(part['reel'], part[col]):5.1f} %   ({len(part)} jours)")
    both = j.dropna(subset=["estimation_gerant", "smartcaisse"])
    if len(both):
        wins = int(((both["smartcaisse"] - both["reel"]).abs() < (both["estimation_gerant"] - both["reel"]).abs()).sum())
        print(f"   SmartCaisse plus proche que le gérant : {wins} jours sur {len(both)}")
        print("   Critère de succès : erreur SmartCaisse inférieure d'au moins 20 % (relatifs) à celle du gérant.")


def alerts(path: Path) -> None:
    a = pd.read_csv(path).dropna(subset=["verdict"])
    print(f"\n2. ALERTES ({len(a)} revues avec le gérant)")
    if a.empty:
        return
    v = a["verdict"].str.strip().str.lower().value_counts()
    useful, known, false = v.get("utile", 0), v.get("deja_su", 0), v.get("fausse", 0)
    print(f"   utiles (inconnues du gérant) : {useful}   déjà sues : {known}   fausses : {false}")
    print(f"   Précision (utiles ou déjà sues) : {(useful + known) / len(a):.0%}   Utiles : {useful / len(a):.0%}")
    print(f"   Alertes ayant mené à une action : {int(a['action_prise'].notna().sum())}")
    print("   Critère de succès : au moins 1 alerte utile par mois et moins de 1 fausse alerte sur 4.")
    print(a.groupby(a["type"])["verdict"].value_counts().unstack(fill_value=0).to_string())


def suggestions(path: Path) -> None:
    s = pd.read_csv(path).dropna(subset=["fois_proposee"])
    print(f"\n3. SUGGESTIONS À LA CAISSE ({len(s)} lignes)")
    if s.empty or s["fois_proposee"].sum() == 0:
        return
    print(f"   Taux d'acceptation : {s['fois_acceptee'].sum() / s['fois_proposee'].sum():.0%} "
          f"({int(s['fois_acceptee'].sum())} sur {int(s['fois_proposee'].sum())})")
    print("   Critère de succès : au moins 15 % d'acceptation.")


def main() -> None:
    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent
    forecasts(folder / "journal_previsions.csv")
    alerts(folder / "revue_alertes.csv")
    suggestions(folder / "revue_suggestions.csv")


if __name__ == "__main__":
    main()
