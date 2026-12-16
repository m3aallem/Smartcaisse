# Données réelles : French Bakery (Kaggle)

## Pourquoi ce test

Jusqu'ici, l'IA a été mesurée sur des données **construites** : le jeu « Coffee Shop » de Maven Analytics
(fictif, avec un cycle mensuel artificiel) et des cafés simulés. Un modèle peut très bien marcher sur des données
simulées et échouer sur un vrai commerce. Ce test utilise les **vraies ventes d'une boulangerie française**.

## Les données

Kaggle, « French Bakery Daily Sales » (Matthieu Gimbert). Environ 234 000 lignes, du 1er janvier 2021 au
30 septembre 2022. Une ligne = un article d'un ticket : `date`, `time`, `ticket_number`, `article`, `Quantity`,
`unit_price` (au format « 0,90 € »).

Le fichier n'est pas redistribué sur GitHub (`data/raw/` est ignoré) : on le télécharge depuis Kaggle
(compte gratuit) et on le place dans `ai/data/raw/Bakery sales.csv`.

Différences avec un café tunisien, à garder en tête :
- **pas de coût de revient** : pas de marge, donc pas de matrice d'ingénierie du menu complète ;
- **pas de serveur ni d'annulation** : le détecteur d'annulations ne peut pas être évalué ;
- **quantités négatives** (retours, corrections de caisse) et article « . » : retirés à la lecture ;
- **France** : calendrier français (`calendar.py`, pays `FR`) avec jours fériés (fêtes mobiles calculées depuis
  Pâques) et vacances scolaires communes aux trois zones. Été = saison haute (hypothèse) ;
- **2021 = Covid** (couvre-feu, confinement d'avril 2021) : des ruptures de rythme réelles, que le modèle n'a
  aucun moyen de prévoir.

## Les quatre questions, et le test honnête de chacune

Commande : `python scripts/run_real_data_benchmark.py` → `reports/real_bakery.json` et `reports/real_bakery.png`.

| Question | Test |
| --- | --- |
| 1. Le modèle prévoit-il mieux que la règle « moyenne des 4 mêmes jours » ? | Backtest sur les 12 dernières semaines : à chaque coupure hebdomadaire, le modèle n'apprend qu'avec le passé. CA de la boutique, et quantités des 15 articles les plus vendus (utile pour la production du matin) |
| 2. Le produit tel qu'il tourne en ligne aide-t-il ? | On **rejoue** `forecast_next_days()` (sélection automatique modèle/règle sur les 4 dernières semaines) semaine par semaine, avec seulement l'historique connu ce jour-là |
| 3. Les suggestions « souvent pris avec » tiennent-elles dans le temps ? | Règles apprises sur les 2 premiers tiers de la période, vérifiées sur le dernier tiers (tickets jamais vus) : la confiance et le lift se maintiennent-ils ? |
| 4. Combien d'alertes sur un vrai commerce, et lesquelles ? | Le détecteur tourne tous les 14 jours (fenêtres sans chevauchement), avec 120 jours d'historique comme en ligne. Pas de vérité terrain : on lit les alertes une par une et on les confronte au calendrier (fêtes, vacances, Covid) |

## Ce que la préparation de ce test a déjà corrigé

Avant même d'avoir le vrai fichier, un essai sur un fichier au même format, avec une hausse d'été de +50 %, a
montré que le détecteur signalait **chaque journée d'été une par une** (33 alertes, aucune anomalie réelle).
Le même défaut aurait touché tous les produits pendant le Ramadan dans un café tunisien. Corrigé : voir
`PHASE3_ANOMALIES.md` §6 bis (« changement de rythme », comparaison aux jours voisins, calendrier tunisien).

## Résultats

*À compléter dès que le fichier Kaggle est disponible (voir la commande ci-dessus).*

## Après : les cafés pilotes

Le même script lit un export de caisse tunisien (`--till export.csv --map colonnes.json`) : même rapport, avec
le calendrier tunisien et les montants en DT. Protocole complet : `PILOTE_SOUSSE.md`.
