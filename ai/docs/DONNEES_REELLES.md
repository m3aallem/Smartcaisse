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

## Ce que la préparation de ce test avait déjà corrigé

Avant même d'avoir le vrai fichier, un essai sur un fichier au même format, avec une hausse d'été de +50 %, a
montré que le détecteur signalait **chaque journée d'été une par une** (33 alertes, aucune anomalie réelle).
Le même défaut aurait touché tous les produits pendant le Ramadan dans un café tunisien. Corrigé : voir
`PHASE3_ANOMALIES.md` §6 bis (« changement de rythme », comparaison aux jours voisins, calendrier tunisien).

## Résultats (fichier réel, 637 jours, 135 685 tickets, 147 articles)

La boulangerie : 883 € de chiffre d'affaires par jour en moyenne, ticket moyen 4,15 €, fermée le mercredi
(29 mercredis sans vente), plus quelques congés.

### 1. Prévision : le modèle bat la règle, nettement quand les saisons changent

Erreur moyenne (WMAPE) sur 12 semaines de test, à chaque fois le modèle n'apprend qu'avec le passé :

| Période de test | Règle actuelle (4 mêmes jours) | Même jour la semaine dernière | Modèle LightGBM |
| --- | --- | --- | --- |
| Juillet-septembre 2022 (été puis fin d'été) | 35,4 % | 23,3 % | **18,7 %** |
| Avril-juin 2022 (période calme) | 29,1 % | 34,6 % | **25,0 %** |
| Septembre-décembre 2021 (1re année : aucun automne précédent appris) | 32,6 % | **27,1 %** | 29,1 % |

- Le gain est **fort** quand le niveau change (fin d'été : la boulangerie perd la moitié de ses ventes en
  quelques jours) **et que le modèle a vu la saison précédente** ; **modeste** en période calme (-14 %) ;
  **incertain la première année**.
- **Par produit** (15 articles les plus vendus, juillet-septembre 2022) : le modèle fait mieux pour 14 sur 15.
  Écart total : 201 unités par jour au lieu de 284 avec la règle (-29 %). Pour la tradition (303 par jour) :
  26 % d'erreur au lieu de 42 %. Mais le modèle **surestime de 12 % en moyenne** les quantités : en l'état,
  il ferait produire un peu trop (gaspillage plutôt que rupture).

### 2. Le produit tel qu'il tournait en ligne : un vrai défaut, trouvé et corrigé

Rejoué semaine par semaine, le service en ligne faisait **38,0 % d'erreur, pire que la règle seule (35,4 %)**,
alors que le modèle seul faisait 18,7 %. Cause : le service ne gardait que **365 jours** d'historique (et le
backend n'en envoyait que **180**). Le 27 août 2022, la fin de l'été 2021 sortait juste de la fenêtre : le modèle
n'avait plus d'exemple de la chute de fin d'été. La sélection automatique, basée sur les 4 semaines précédentes,
passait alors à la règle au pire moment (99 %, 109 % et 74 % d'erreur les 3 semaines de la chute).

Corrections :
- historique porté à **2 ans** (`MAX_HISTORY_DAYS = 730` côté IA, `HISTORY_DAYS = 730` côté backend) ;
- construction des données du modèle **15 fois plus rapide** (0,8 s au lieu de 11,6 s pour 2 ans), avec des
  tables et des prévisions **identiques** à la décimale près (vérifié), pour rester sous la limite de 15 s du
  service en ligne.

Après correction : **18,7 % d'erreur contre 35,4 % pour la règle**, modèle retenu 12 semaines sur 12.
Pour un café de Sousse, c'est exactement le cas de la fin de la saison touristique et du Ramadan.

### 3. Suggestions à la caisse : elles tiennent dans le temps

Règles apprises avant le 2 mars 2022, vérifiées sur les tickets suivants (jamais vus) : **15 suggestions sur 15
tiennent** (confiance toujours au-dessus de 30 %, lift au-dessus de 1,2). Exemples : croissant → pain au
chocolat (46 % appris, 48 % vérifié, contre 8 % au hasard) ; Paris-Brest → tartelette (lift 17).
Limite constatée : beaucoup de suggestions proposent « COUPE » (la découpe du pain, 0,15 €) avec un pain :
vraie association, mais sans intérêt commercial. Dans un café, l'équivalent serait « sucre » ou « à emporter » :
il faudra pouvoir exclure ces lignes de service.

### 4. Alertes : 125 au départ, 58 après corrections

Lues une par une, les 125 alertes du premier passage étaient surtout du bruit qu'aucun test sur données simulées
ne pouvait révéler :

| Bruit constaté | Correction | Alertes |
| --- | --- | --- |
| Jours fériés signalés (Ascension +131 %, 14 juillet, 1er janvier...) | Jours fériés, veilles et Aïd exclus (calendrier du pays) | journées : 34 → 4 |
| Réouverture après congés à « +31 776 % » (normale calculée sur des jours fermés) | Jours fermés exclus du calcul de la normale ; fermeture signalée à part, une fois | + 11 « fermeture » |
| Même chute de produit répétée 3 quinzaines (galettes après l'Épiphanie) | Une chute déjà en cours la quinzaine précédente n'est pas répétée | produits : 86 → 38 |
| Touches « DIVERS ... » de la caisse | Touches fourre-tout ignorées | (inclus) |

Résultat : **58 alertes en 42 quinzaines, soit environ une alerte tous les 10 jours**. Les 4 journées restantes
sont plausibles (un mercredi à -85 %, le 4 janvier à -81 %, le samedi de Pâques, le vendredi du pont de
l'Ascension). Les 5 « changements de rythme » citent tous les vacances scolaires. Les mesures sur les 200 cafés
simulés sont inchangées (aucune détection perdue, aucune fausse alerte ajoutée).

**Ce qu'on ne peut pas savoir sans le gérant :** parmi les 38 alertes produit, lesquelles sont des ruptures ou
des problèmes réels, et lesquelles sont des produits de saison retirés volontairement (bottereaux après le
carnaval, sandwichs l'été) ? C'est précisément ce que mesure la revue hebdomadaire du pilote.

### Ce que ce test change pour le pilote à Sousse

1. Exiger **12 mois d'historique** dans les cafés pilotes : sans saison précédente, le gain de la prévision est incertain.
2. Prévoir une liste de **lignes de service** à exclure des suggestions (sucre, à emporter, supplément).
3. Faire classer chaque alerte produit en « rupture / retiré volontairement / autre » pour mesurer la part de
   produits saisonniers, la principale source de bruit restante.

## Après : les cafés pilotes

Le même script lit un export de caisse tunisien (`--till export.csv --map colonnes.json`) : même rapport, avec
le calendrier tunisien et les montants en DT. Protocole complet : `PILOTE_SOUSSE.md`.
