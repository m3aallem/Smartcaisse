# Le service IA et sa connexion au tableau de bord

**Résultat :** le tableau de bord SmartCaisse affiche désormais la prévision des 7 prochains jours calculée par un service IA en Python. Pour chaque café, ce service teste le modèle LightGBM contre la règle simple sur les 4 dernières semaines, et garde la méthode la plus précise. Si le service IA ne répond pas, le tableau de bord continue de fonctionner avec la règle simple, et le dit.

---

## 1. Architecture

```
Navigateur (React, Vercel)
   │  GET /api/stats/dashboard
   ▼
API Express (Node.js, Render)
   │  1. agrège les ventes payées par jour sur 730 jours (MongoDB)
   │  2. calcule toujours la règle simple (secours et comparaison)
   │  3. POST /forecast vers le service IA, avec l'historique jusqu'à hier
   │     (délai maximal de 15 s, cache 1 h, clé secrète X-AI-Key)
   ▼
Service IA (Python, FastAPI, Render)
   │  4. mini-backtest sur les 4 dernières semaines : modèle contre règle
   │  5. renvoie la prévision de la méthode la plus précise, avec les erreurs mesurées
   ▼
API Express  →  tableau de bord : badge « IA », « Règle vérifiée » ou « Règle »
```

**Pourquoi un service séparé plutôt que du code dans Express ?** Les bibliothèques de machine learning (pandas, LightGBM) existent en Python, pas en JavaScript. Un service séparé permet aussi de faire évoluer les modèles sans toucher à l'API principale, et de le faire tourner sur une machine plus puissante si besoin. C'est l'architecture habituelle pour utiliser un modèle depuis une application web.

**Pourquoi le navigateur n'appelle pas directement le service IA ?** Il faudrait exposer la clé secrète du service dans le code envoyé au navigateur. Seule l'API Express connaît `AI_SERVICE_KEY`, et elle seule sait quel établissement est autorisé à voir quelles ventes.

## 2. Le service IA (`ai/service/app.py`, `ai/smartcaisse_ai/predict.py`)

### Les routes

| Méthode | Route | Rôle |
| --- | --- | --- |
| GET | `/health` | Vérifie que le service est en ligne |
| POST | `/forecast` | Reçoit l'historique, renvoie la prévision |
| GET | `/docs` | Documentation interactive générée automatiquement par FastAPI |

**Requête** `POST /forecast` (en-tête `X-AI-Key` obligatoire si `AI_SERVICE_KEY` est définie) :

```json
{
  "history": [{ "date": "2026-08-16", "value": 352.5 }, { "date": "2026-08-17", "value": 298.0 }],
  "country": "TN",
  "horizon": 7
}
```

**Réponse** :

```json
{
  "method": "lightgbm",
  "forecast": [{ "date": "2026-12-13", "value": 430.731 }],
  "baseline": [{ "date": "2026-12-13", "value": 365.875 }],
  "history_days": 119,
  "message": "Modèle IA retenu sur 119 jours d'historique (9.4 % d'erreur pour le modèle, 15.1 % pour la règle, sur les 4 dernières semaines).",
  "validation": { "weeks": 4, "wmape_model": 9.4, "wmape_rule": 15.1 }
}
```

**FastAPI et Pydantic.** Les classes `ForecastRequest` et `ForecastResponse` décrivent les données attendues. FastAPI vérifie automatiquement chaque requête : une valeur négative, une date manquante ou un historique de plus de 730 jours sont refusés (erreur 422) avant d'atteindre le modèle. Ces classes servent aussi à générer la page `/docs`.

### Les règles de décision

| Historique reçu | Ce que fait le service |
| --- | --- |
| Moins de 35 jours | Refuse (erreur 400) : pas assez de recul. L'API Express n'appelle pas le service dans ce cas |
| 35 à 83 jours | Règle simple, avec un message qui l'indique |
| 84 jours ou plus | Mini-backtest sur 4 semaines, puis la méthode la plus précise |
| Plus de 730 jours | Seules les 2 dernières années sont utilisées : le modèle doit avoir vu la saison précédente (mesuré sur données réelles, voir DONNEES_REELLES.md) |

### La sélection automatique, et pourquoi elle est indispensable
En développement, le modèle a été comparé à la règle sur deux jeux de données :

| Données | Erreur du modèle | Erreur de la règle | Gagnant |
| --- | --- | --- | --- |
| Coffee Shop New York (en croissance) | 8,8 % | 15,5 % | Modèle |
| Démo SmartCaisse (ventes régulières, sans tendance) | 19,0 % | 18,7 % | Règle |

Sur des ventes très régulières, la moyenne des 4 mêmes jours est presque optimale, et le modèle apprend surtout du bruit. **On ne peut donc pas affirmer que l'IA est toujours meilleure** : cela dépend du café. Plutôt que de choisir une fois pour toutes, le service mesure les deux méthodes sur les dernières semaines de chaque établissement et garde la meilleure. Le gérant voit les deux erreurs : la décision est transparente.

C'est le principe du « champion contre challenger », utilisé dans les entreprises pour remplacer un modèle en production seulement quand le nouveau fait mieux, mesures à l'appui.

### Sécurité et robustesse
- **Clé secrète** : comparée avec `secrets.compare_digest`, qui prend le même temps que la clé soit juste ou fausse, ce qui empêche de la deviner caractère par caractère.
- **Limites** : 730 jours d'historique au maximum, horizon de 1 à 7 jours.
- **Cache** (128 prévisions, 1 heure) : sur l'offre gratuite de Render, le processeur est très lent. Si l'API Express abandonne l'attente, le calcul se termine quand même côté IA, et l'appel suivant reçoit le résultat immédiatement.

## 3. Le côté Express

### `backend/services/aiForecast.js`
- `fetch` avec un `AbortController` : la requête est annulée après `AI_TIMEOUT_MS` (15 s par défaut).
- **Cache en mémoire d'une heure**, avec pour clé une empreinte de l'historique (nombre de jours, dernier jour, total). Si une vente passée change, l'empreinte change et la prévision est recalculée.
- En cas d'erreur (service éteint, délai dépassé, clé refusée), la fonction **renvoie `null`** au lieu de lancer une erreur. Le contrôleur utilise alors la règle simple : le tableau de bord ne casse jamais à cause de l'IA.
- `warmUpAiService()` est appelée au démarrage de l'API pour réveiller le service IA, qui se met en veille sur l'offre gratuite de Render.

### `backend/controllers/statsController.js`
- L’historique couvre maintenant **730 jours** (`HISTORY_DAYS`) : avec 1 an, le service se trompait de 38 % en fin d’été sur la vraie boulangerie, contre 18,7 % avec 2 ans.
- **Journées complètes uniquement** : la journée en cours est exclue de l'historique envoyé, sinon le modèle croirait à une chute des ventes à 15h.
- Les jours sans vente sont envoyés avec la valeur 0, à partir du premier jour de vente.
- La réponse contient `forecast.next7` (prévision affichée et règle pour chaque jour), `source`, `method`, `message` et `validation`.

| `source` | Badge | Sens |
| --- | --- | --- |
| `ia` | IA | Le modèle a été plus précis que la règle sur ce café |
| `regle-validee` | Règle vérifiée | Le service IA a vérifié que la règle est plus précise ici |
| `historique-court` | Historique court | Moins de 84 jours de ventes : le modèle ne peut pas encore être entraîné et vérifié |
| `regle` | Règle | Service IA absent ou indisponible |

### Le tableau de bord
- **Carte « Prévision demain »** : badge de la source et erreurs mesurées sur 4 semaines.
- **Nouvelle carte « Prévision des 7 prochains jours »** : une barre par jour (aujourd'hui en couleur d'accent), le total prévu sur la semaine et, quand l'IA est utilisée, un trait en pointillé pour l'ancienne règle, pour voir l'écart.

### Données de démonstration
`seed.js` crée désormais **2 ans** de ventes (environ 20 000 commandes) : le modèle a besoin d'au moins 84 jours pour apprendre, et d'une saison complète pour bien prévoir la suivante. Le café de démonstration suit le calendrier tunisien du service IA : saison touristique (+40 % l'été), Ramadan (-40 %, clients surtout le soir), fermeture le 1er jour de l'Aïd, jours fériés et veilles plus animés, vacances scolaires (+15 %), croissance de 8 % par an. Anomalies plantées : journée à 30 % il y a 6 jours, **fermeture imprévue il y a 3 jours** (alerte « Fermeture »), rupture de citronnade depuis 9 jours, Sami à 20 % d'annulations.

Mesuré en local sur ces données : avec 180 jours d'historique (ancien backend), la règle est retenue (modèle 27,5 %, règle 26,5 %) ; avec 2 ans, le modèle est retenu (25,2 % contre 26,5 %), calcul en 1 seconde. La fermeture était affichée par l'ancienne version comme « journée à -100 % » (danger) ; elle est maintenant une alerte « Fermeture » (info). La veille du 17 décembre (+40 %) n'est signalée par aucune des deux versions : un écart de fête réaliste pour un café reste sous les seuils.

## 4. Tests réalisés

| Test | Résultat |
| --- | --- |
| `pytest` dans `ai/` (calendrier, anti-fuite, service, cache, sélection) | 17 tests réussis |
| Tests de l'API Express (inchangés) | 37 vérifications réussies |
| Chaîne complète en local : MongoDB, service IA, Express, React | Prévision affichée en 0,46 s, puis 0,03 s grâce au cache |
| Service IA arrêté | Badge « Règle », tableau de bord intact, aucune erreur dans le navigateur |
| Affichage du cas « IA » (réponse simulée dans le navigateur) | Badge « IA », barres et traits de l'ancienne règle corrects, thèmes clair et sombre |

Temps de calcul mesurés sur l'ordinateur de développement : 0,9 s pour 4 mois d'historique, 1,7 s pour 5 mois, 5,2 s pour un an (limite). Ils seront plus longs sur l'offre gratuite de Render.

## 5. Déploiement du service IA sur Render

1. **New + → Web Service**, même dépôt GitHub.
2. Réglages :

   | Champ | Valeur |
   | --- | --- |
   | Name | `smartcaisse-ai` |
   | Language | Python 3 |
   | Root Directory | `ai` |
   | Build Command | `pip install -r requirements-service.txt` |
   | Start Command | `uvicorn service.app:app --host 0.0.0.0 --port $PORT` |
   | Health Check Path | `/health` |

3. Variable d'environnement : `AI_SERVICE_KEY` = une longue chaîne aléatoire.
4. Sur le service **API Express**, ajouter :
   - `AI_SERVICE_URL` = l'adresse du service IA, par exemple `https://smartcaisse-ai.onrender.com` ;
   - `AI_SERVICE_KEY` = la même clé ;
   - optionnel : `AI_TIMEOUT_MS`.
5. Relancer `npm run seed` pour avoir 2 ans d'historique (1 à 3 minutes sur Atlas), sinon le modèle n'a pas assez de données et la règle est utilisée.

La version de Python est fixée par le fichier `ai/.python-version` (3.13).

## 6. Limites et suite

- **Le modèle est ré-entraîné à chaque calcul** (avec cache d'une heure). C'est simple et toujours à jour, mais cela coûte du calcul. Avec beaucoup de clients, on entraînera plutôt chaque nuit et on gardera les modèles en stockage.
- **Une seule prévision par établissement** (le chiffre d'affaires). Ensuite : par catégorie ou par produit, pour les achats.
- **Pas encore de météo en production** : elle n'a pas aidé sur les données de test. On la testera sur de vraies données tunisiennes, avec une prévision météo.
- **La sélection compare sur 4 semaines** : c'est court, et le choix peut changer d'une semaine à l'autre quand les deux méthodes sont proches. On pourra ajouter une marge minimale avant de changer de méthode.

## 7. Questions probables

**Que se passe-t-il si le service IA tombe en panne pendant la démonstration ?** Le tableau de bord continue de fonctionner : l'API Express utilise la règle simple après 15 secondes au maximum, et le badge affiche « Règle ».

**Pourquoi exclure la journée en cours de l'historique ?** À 15h, la journée n'est pas finie : son chiffre d'affaires est forcément bas. Le modèle y verrait une chute brutale et sous-estimerait les jours suivants.

**Pourquoi ne pas toujours utiliser l'IA, puisque c'est le projet ?** Parce que le but est d'aider le gérant à mieux décider, pas d'utiliser l'IA à tout prix. Une méthode plus simple et plus précise pour un café donné est la bonne réponse pour ce café. Le service le mesure et l'affiche.
