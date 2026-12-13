# Phase 1 : prévision des ventes à 7 jours

**Résultat :** sur 8 semaines de test, un modèle LightGBM réduit l'erreur de prévision du chiffre d'affaires de **15,5 % à 8,8 %** par rapport à la méthode actuellement en production, et ce, chaque semaine testée. Une partie de ce gain vient d'un défaut du jeu de données (fictif) : en retirant ce facteur, le gain réaliste est d'environ **18 %** (15,5 % → 12,8 %). La méthode est prête à être testée sur de vraies données de cafés tunisiens.

---

## 1. Pourquoi la prévision

Un gérant qui sait combien il vendra demain achète et prépare juste ce qu'il faut : moins de gaspillage, moins de ruptures, un planning du personnel adapté. C'est le premier modèle qui touche directement le revenu.

Dans la version de base de SmartCaisse, la prévision est une règle simple : **la moyenne des 4 derniers mêmes jours de la semaine** (pour un vendredi, les 4 vendredis précédents). L'objectif de cette phase : mesurer si un modèle d'apprentissage automatique fait mieux, et de combien.

## 2. Les données

| | |
| --- | --- |
| Source | [Maven Analytics, Coffee Shop Sales](https://mavenanalytics.io/data-playground/coffee-shop-sales) |
| Contenu | 149 116 lignes de vente, 3 cafés à New York, 80 produits, 9 catégories |
| Période | 1er janvier au 30 juin 2023 (181 jours) |
| Météo | [Open-Meteo](https://open-meteo.com), historique gratuit (usage non commercial) |
| Limite | Données **fictives**, créées pour l'apprentissage ; pas de numéro de ticket (donc pas d'analyse de panier ici) |

Deux problèmes de prévision sont testés :
1. **le chiffre d'affaires par café et par jour** (3 séries) : ce qu'affiche le tableau de bord ;
2. **les quantités par café, par catégorie et par jour** (27 séries) : ce dont le gérant a besoin pour ses achats.

## 3. La méthode

### Le format commun (`data.py`)
Chaque source est convertie dans le même format de ligne de vente : date, heure, établissement, produit, catégorie, quantité, prix unitaire, montant. Les modèles ne voient que ce format : brancher demain une caisse tunisienne demandera seulement un nouveau convertisseur.

`daily_series` agrège par jour et **ajoute les jours sans vente avec la valeur 0**. Sans cela, un jour de fermeture disparaîtrait des données au lieu de compter comme une journée à zéro.

### Le « jour de coupure »
Pour imiter la réalité, on se place un soir donné (la **coupure**) et on prévoit les 7 jours suivants **en n'utilisant que ce qui est connu ce soir-là**. Utiliser par erreur une information du futur s'appelle une **fuite de données** : le modèle paraît excellent en test et échoue chez le client. Toutes les variables sont calculées à partir des jours ≤ coupure.

### Les méthodes comparées (`forecast.py`)

| Méthode | Principe |
| --- | --- |
| Méthode actuelle | Moyenne des 4 derniers mêmes jours de la semaine |
| Même jour la semaine dernière | Valeur du même jour, 7 jours plus tôt |
| **LightGBM** | Modèle d'apprentissage automatique qui combine les variables ci-dessous |
| LightGBM sans le jour du mois | Contrôle (voir section 5) |
| LightGBM + météo | Ajoute température maximale et pluie du jour prévu |

**LightGBM** construit des centaines de petits **arbres de décision** les uns après les autres ; chaque nouvel arbre corrige les erreurs des précédents (c'est le *gradient boosting*). C'est la méthode qui gagne le plus souvent les concours de prévision sur des données de ce type, et elle reste rapide et explicable.

**Les variables** données au modèle pour chaque jour à prévoir :

| Variable | Sens |
| --- | --- |
| `series_code` | Quel café (ou café × catégorie) |
| `horizon` | Prévision à J+1, J+2... J+7 |
| `dow`, `is_weekend`, `day_of_month` | Jour de la semaine et du mois |
| Variables du calendrier | Jours fériés, veilles, Ramadan, Aïd, vacances scolaires, saison touristique, jours avant la fin du mois : voir [le calendrier tunisien](CALENDRIER_TUNISIEN.md) |
| `ratio_7`, `ratio_14` | Moyenne des 7 et 14 derniers jours, divisée par le niveau des 28 derniers jours : **la tendance récente** |
| `ratio_same_weekday`, `ratio_last_week` | Les deux méthodes simples, en rapport au niveau |
| `temp_max`, `rain_mm` | Météo du jour prévu (variante météo) |

**L'astuce du rapport au niveau.** Le modèle ne prédit pas un montant en dollars, mais **le rapport entre la vente du jour prévu et la moyenne des 28 derniers jours** ; on multiplie ensuite par cette moyenne. Raison : un arbre de décision ne sait pas prévoir une valeur plus grande que celles qu'il a vues. Ces cafés grandissent de janvier à juin : en montants bruts, le modèle serait toujours en retard. En rapports, il reste valable quand le café grandit, et le même modèle sert pour un petit et un grand établissement.

**Réglages volontairement prudents** (`make_model`) : 300 arbres, apprentissage lent (0,03), arbres petits (15 feuilles), échantillonnage aléatoire des lignes et des variables. Avec peu de données, un modèle trop puissant apprend le bruit par cœur (**surapprentissage**). `random_state=42` rend les résultats reproductibles.

### L'évaluation : le backtest (`evaluate.py`)
On se replace à **8 coupures hebdomadaires** sur les 8 dernières semaines. À chaque fois :
1. le modèle est entraîné **uniquement** avec les semaines précédentes ;
2. il prévoit les 7 jours suivants ;
3. on compare avec les ventes réelles.

Au total : 168 prévisions pour le chiffre d'affaires, 1 512 pour les quantités.

**Les mesures :**
- **WMAPE** (erreur absolue pondérée, en %) : somme des erreurs ÷ somme des ventes réelles. 10 % = l'erreur représente en moyenne 10 % de ce qui a été vendu. On la préfère au MAPE classique, qui explose les jours de très faibles ventes.
- **Biais** (en %) : positif = le modèle surestime (risque de gaspillage) ; négatif = il sous-estime (risque de rupture).

## 4. Résultats

**Chiffre d'affaires par café** (168 prévisions) :

| Méthode | Erreur (WMAPE) | Biais |
| --- | --- | --- |
| **LightGBM (calendrier + tendance)** | **8,84 %** | +1,1 % |
| LightGBM + météo | 9,87 % | +3,0 % |
| LightGBM sans le jour du mois (contrôle) | 12,78 % | +1,1 % |
| Méthode actuelle | 15,52 % | −8,2 % |
| Même jour la semaine dernière | 17,53 % | −2,8 % |

**Quantités par café et par catégorie** (1 512 prévisions) :

| Méthode | Erreur (WMAPE) | Biais |
| --- | --- | --- |
| **LightGBM (calendrier + tendance)** | **15,52 %** | +1,7 % |
| LightGBM + météo | 16,25 % | +2,9 % |
| LightGBM sans le jour du mois (contrôle) | 18,73 % | +2,2 % |
| Méthode actuelle | 22,65 % | −7,7 % |
| Même jour la semaine dernière | 26,57 % | −2,6 % |

![Réel et prévisions sur les 8 semaines de test](../reports/phase1_forecast.png)

**Ce qu'on retient :**
- LightGBM est meilleur **chaque semaine** des 8 semaines de test, pour les deux problèmes.
- La méthode actuelle **sous-estime de 8 %** : elle regarde 4 semaines en arrière et rate la croissance. Pour un gérant, cela veut dire des ruptures de stock.
- Une formule simple « moyenne des mêmes jours × tendance récente » ne fait **pas** mieux que la méthode actuelle (15,7 %) : le gain du modèle ne vient pas seulement de la tendance.

## 5. Les limites, dites honnêtement

**Le jeu de données est fictif, et cela se voit.** L'importance des variables montre que le modèle s'appuie à **56 % sur le jour du mois**. Le contrôle retire toutes les variables de position dans le mois (`day_of_month` et `days_to_month_end`) : avec une seule des deux, le modèle retrouve le cycle par l'autre. Ce jeu de données contient un cycle mensuel artificiellement fort (de 0,74 à 1,12 fois la moyenne selon le jour), mais **presque aucune différence entre la semaine et le week-end**, et **aucun lien avec la météo** (corrélation de 0,03). Un vrai café montre l'inverse.

Conséquences :
- **Le gain réaliste est celui du contrôle sans position dans le mois : environ 18 %** (15,5 % → 12,8 % pour le chiffre d'affaires, 22,7 % → 18,7 % pour les quantités).
- **La météo n'aide pas ici** (elle dégrade même un peu les résultats) parce que les ventes fictives n'en dépendent pas. Ce n'est pas une conclusion sur la météo en général : à Sousse, la terrasse, les boissons froides et le tourisme en dépendent fortement. À retester sur de vraies données.
- Un effet « jour du mois » peut exister dans la réalité : en Tunisie, les salaires sont versés en fin de mois. Le modèle saura l'apprendre s'il existe.
- En production, la météo du jour prévu viendra d'une **prévision météo**, moins exacte que la météo réelle utilisée ici.
- 181 jours, c'est court : pas de saison complète, pas de Ramadan ni de saison touristique.

## 6. Prochaines étapes

1. Refaire ce test sur le **French Bakery dataset** (21 mois, réel, avec numéros de tickets) : à télécharger sur Kaggle avec un compte.
2. ~~Ajouter le calendrier tunisien~~ : fait, voir [CALENDRIER_TUNISIEN.md](CALENDRIER_TUNISIEN.md).
3. Brancher le modèle sur l'API SmartCaisse (petit service Python appelé par Express) pour remplacer la prévision actuelle du tableau de bord.
4. Valider avec **2 ou 3 cafés pilotes** à Sousse : seul test qui compte vraiment.

## 7. Questions probables

**Pourquoi ne pas avoir choisi un modèle de deep learning ?** Avec 181 jours et 3 cafés, un réseau de neurones apprendrait surtout le bruit. Sur des données tabulaires de cette taille, le gradient boosting est en général meilleur, plus rapide et plus explicable.

**Pourquoi tester sur les 8 dernières semaines et pas sur des jours tirés au hasard ?** Parce que dans la vraie vie on prévoit toujours le futur à partir du passé. Des jours tirés au hasard laisseraient le modèle apprendre avec des jours postérieurs à ceux qu'il prévoit : c'est une fuite de données.

**Qu'est-ce que le surapprentissage ?** Un modèle qui apprend par cœur les données d'entraînement, bruit compris, et se trompe sur des données nouvelles. On le limite avec des arbres petits, un apprentissage lent et l'échantillonnage aléatoire, et on le détecte grâce au backtest.

**Pourquoi le biais compte-t-il autant que l'erreur ?** Une erreur de 10 % qui tombe toujours du même côté coûte plus cher qu'une erreur qui se compense : sous-estimer en permanence, c'est des ruptures chaque semaine.
