# SmartCaisse AI

La couche intelligente de SmartCaisse, en Python : des modèles qui transforment les ventes d'une caisse en décisions (combien préparer demain, où l'argent se perd, quoi changer au menu).

| Phase | Sujet | État |
| --- | --- | --- |
| 1 | Prévision des ventes à 7 jours | Faite : [explications et résultats](docs/PHASE1_PREVISION.md) |
| 1b | Calendrier tunisien (fériés, Ramadan, Aïd, vacances, saison) | Fait : [explications](docs/CALENDRIER_TUNISIEN.md) |
| 1c | Service IA branché sur le tableau de bord | Fait : [explications](docs/SERVICE_IA.md) |
| 2 | Analyse du menu et des paniers, suggestions à la caisse | Faite : [explications](docs/PHASE2_MENU.md) |
| 3 | Détection d'anomalies (annulations, journées, produits en chute) | Faite : [explications](docs/PHASE3_ANOMALIES.md) |
| 4 | Assistant du gérant (modèle de compréhension maison, gratuit) | Fait : [explications](docs/PHASE4_ASSISTANT.md) |
| 5 | Données réelles : boulangerie French Bakery (Kaggle) | Prêt, en attente du fichier : [méthode](docs/DONNEES_REELLES.md) |
| 6 | Pilote dans 2 à 3 cafés à Sousse (import de caisse, mesures, accord de données) | Kit prêt : [protocole](docs/PILOTE_SOUSSE.md) |

## Installation

Python 3.11 ou plus récent.

```bash
cd ai
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python scripts/download_data.py          # télécharge les données publiques dans data/raw/
python scripts/run_forecast_benchmark.py # phase 1 : compare les méthodes de prévision
python scripts/export_tunisia_calendar.py 2026 2027  # calendrier tunisien lisible
pytest                                   # tests automatiques
uvicorn service.app:app --reload --port 8000  # service IA (documentation sur /docs)
```

Les données téléchargées ne sont pas versionnées sur GitHub (`data/raw/` est ignoré) : chaque source a sa propre licence.

## Structure

```
ai/
├── smartcaisse_ai/
│   ├── data.py       # chargement des sources et format commun des ventes
│   ├── calendar.py   # calendrier tunisien : fériés, Ramadan, Aïd, vacances, saison
│   ├── forecast.py   # méthodes de prévision et variables du modèle
│   ├── predict.py    # prévision en production, avec choix automatique de la méthode
│   ├── menu.py       # ingénierie du menu et règles d'association (paniers)
│   ├── anomalies.py  # détection d'anomalies par tests statistiques
│   ├── assistant.py  # compréhension des questions du gérant (intention + détails)
│   └── evaluate.py   # backtest et mesures d'erreur
├── service/          # service web FastAPI appelé par l'API Express
├── scripts/          # téléchargement des données, expériences, export du calendrier
├── tests/            # tests automatiques (pytest)
├── reports/          # résultats (JSON) et graphiques
└── docs/             # explication détaillée de chaque phase
```
