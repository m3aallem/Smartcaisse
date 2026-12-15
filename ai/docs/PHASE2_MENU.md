# Phase 2 : analyse du menu et des paniers

**Résultat :** SmartCaisse classe chaque produit du menu selon sa popularité et sa marge, avec une action conseillée. Il signale les produits vendus à perte ou jamais vendus, et détecte les produits achetés ensemble. À la caisse, le serveur voit « Souvent pris avec… » et ajoute la suggestion en un clic. Sur les données de démonstration, l'analyse retrouve toutes les habitudes connues (plat → eau, dessert → café, lablabi → thé), et aucune association n'apparaît dans des paniers tirés au hasard.

Fichiers : [`smartcaisse_ai/menu.py`](../smartcaisse_ai/menu.py), route `POST /menu-insights` du service IA, `backend/controllers/insightsController.js`, page `frontend/src/pages/MenuInsightsPage.jsx`, `frontend/src/hooks/useSuggestions.js`.

---

## 1. L'ingénierie du menu (méthode Kasavana et Smith)

Méthode publiée en 1982 et enseignée dans les écoles hôtelières. Chaque produit est placé sur deux axes, **comparé aux produits de sa catégorie** : un café ne se compare pas à un couscous.

| Axe | Calcul | « Haut » si... |
| --- | --- | --- |
| Popularité | Part du produit dans les ventes (en quantité) de sa catégorie | Part ≥ 70 % de la part moyenne. Avec 5 produits, la part moyenne est 20 %, donc le seuil est 14 % |
| Rentabilité | Marge unitaire = prix − coût de revient | Marge ≥ marge moyenne de la catégorie, **pondérée par les quantités vendues** |

Pourquoi 70 % et pas 100 % ? Avec une limite à la moyenne, presque la moitié des produits serait toujours « impopulaire », même dans un menu équilibré. Le facteur 70 % est celui de la méthode d'origine.

Pourquoi une moyenne pondérée ? La marge d'un produit vendu 700 fois pèse plus dans le résultat du café que celle d'un produit vendu 10 fois.

| Classe | Popularité | Marge | Action conseillée |
| --- | --- | --- | --- |
| Star | Haute | Haute | Garder, mettre en avant |
| Cheval de labour | Haute | Basse | Augmenter légèrement le prix, réduire le coût, l'associer à un produit à forte marge |
| Énigme | Basse | Haute | Mieux le présenter, le renommer, le faire suggérer |
| Poids mort | Basse | Basse | Le retirer ou le repenser |

**Deux alertes passent avant la classe :**
- **Vendu à perte** (marge ≤ 0). Sur la démo, le jus de fraise est très vendu (536 ventes) : chaque vente fait perdre 0,300 DT, soit −160,8 DT sur 60 jours.
- **Jamais vendu** sur la période. Sur la démo, c'est le fondant au chocolat.

**Petites catégories.** Une catégorie de moins de 3 produits n'a pas de sens seule : un produit unique aurait 100 % de part et serait toujours populaire. Il est donc comparé au menu entier. Ce cas a été corrigé après un test : le chapati, seul « snack », était classé Star par erreur.

## 2. L'analyse des paniers (règles d'association)

Pour chaque paire de produits A et B :

| Mesure | Calcul | Exemple de la démo (lablabi → eau) |
| --- | --- | --- |
| Support | Commandes avec A et B ÷ toutes les commandes | 61 commandes |
| Confiance | Commandes avec A et B ÷ commandes avec A | 66 % des commandes avec un lablabi contiennent une eau |
| **Lift** | Confiance ÷ part des commandes avec B | 2,15 : l'eau est prise 2 fois plus souvent avec un lablabi qu'en général |

**Lift = 1, c'est le hasard.** On garde les paires avec un lift d'au moins 1,2, présentes dans au moins 10 commandes (en dessous, c'est du bruit).

**Pour suggérer à la caisse, le lift ne suffit pas.** Après les premiers tests, la caisse proposait un couscous à 22 DT à un client qui commandait une eau. L'association « eau → couscous » existe bien (lift d'environ 2), mais seule une minorité des clients qui prennent une eau prennent un couscous. On exige donc aussi une **confiance d'au moins 30 %** : le produit proposé doit être choisi par au moins un client sur trois ayant pris le premier. On ne propose jamais un produit indisponible, ni un produit déjà dans le panier.

## 3. Ce que voient les utilisateurs

**Le gérant : page « Analyse du menu ».**
- Une matrice de 4 cartes, une par classe, avec l'action conseillée et, pour chaque produit, les ventes, la part, la marge unitaire et la marge totale.
- La liste des produits achetés ensemble, avec la confiance et le lift.

**Le serveur : à la caisse.** Dès qu'un produit est ajouté, un encadré « Souvent pris avec » propose jusqu'à 3 produits. Un clic les ajoute au panier, et le survol explique la raison (« 66 % des clients qui prennent Lablabi le prennent aussi »).

## 4. Architecture

```
Caisse ou page Analyse du menu (React)
   │  GET /api/products/suggestions?ids=...   ou   GET /api/stats/menu
   ▼
API Express (insightsController.js)
   │  charge les commandes payées des 60 derniers jours et le catalogue (requête .lean())
   │  POST /menu-insights   (cache 1 h, délai maximal, clé secrète, repli)
   ▼
Service IA (menu.py) : matrice + règles d'association
```

- **Le même résultat sert aux deux usages.** Une seule analyse est mise en cache ; la caisse ne déclenche donc pas de calcul à chaque produit ajouté.
- **Debounce à la caisse** : le hook `useSuggestions` attend 300 ms après le dernier ajout avant d'appeler l'API. Un serveur qui ajoute 3 produits très vite ne provoque qu'un seul appel.
- **Repli** : sans service IA, la page d'analyse affiche un message, et la caisse fonctionne simplement sans suggestion.
- **Ordre des routes** : `/api/products/suggestions` est déclarée avant `/api/products/:id`, sinon Express prendrait « suggestions » pour un identifiant de produit.
- **Clé du cache** : elle inclut le nombre de commandes, la date de la dernière commande et les prix et coûts des produits. Changer un prix relance donc l'analyse.

## 5. Les données de démonstration

`seed.js` contient maintenant des habitudes réalistes, ajoutées volontairement comme les anomalies déjà présentes (les annulations de Sami, le jus vendu à perte) :
- un plat est accompagné d'une eau dans 55 % des cas ;
- un dessert est suivi d'un café dans 45 % des cas ;
- un lablabi est accompagné d'un thé dans 40 % des cas.

Le but est de vérifier que l'analyse retrouve ce qui existe, sans inventer ce qui n'existe pas. Les tests vérifient les deux.

## 6. Tests

| Test | Ce qu'il vérifie |
| --- | --- |
| `test_classes_du_menu` | Capucin Star, jus à perte bien signalé, fondant jamais vendu |
| `test_produit_seul_dans_sa_categorie...` | Un produit seul dans sa catégorie est comparé au menu entier |
| `test_associations_trouvees` | Les associations plantées sont retrouvées, avec la suggestion à la caisse |
| `test_pas_d_association_dans_le_hasard` | Des paniers aléatoires ne produisent aucune association |
| `test_produit_indisponible_jamais_suggere` | Un produit indisponible n'est jamais proposé |
| `test_suggestion_exige_une_confiance_minimale` | Pas de suggestion sous 30 % de confiance |
| `test_route_menu_insights` | Format de la réponse du service |

Au total, 24 tests Python réussis. Les 37 vérifications de l'API Express et un test complet dans le navigateur ont aussi été relancés : page d'analyse, suggestions de Lablabi, ajout en un clic, aucun plat suggéré à cause d'une eau.

## 7. Limites

- **La matrice est relative** : elle compare les produits entre eux. Un menu où tout est rentable aura quand même des « chevaux de labour ». C'est un outil de priorisation, pas un verdict absolu.
- **Le coût de revient doit être juste.** Il est saisi par le gérant ; s'il est faux, la marge et la classe le sont aussi.
- **Pas de saisonnalité** : 60 jours glissants. Un produit d'été peut paraître « poids mort » en hiver.
- **Suggestions par paires seulement** : pas encore de combinaisons de 3 produits ou plus.

## 8. Questions probables

**Pourquoi le lift plutôt que simplement « les produits les plus souvent vendus ensemble » ?** L'eau est dans une commande sur trois : elle apparaît avec presque tout. Le nombre brut de commandes communes dirait « proposez de l'eau avec tout », ce qui n'apprend rien. Le lift corrige cet effet de popularité.

**Est-ce de l'intelligence artificielle ?** C'est de l'apprentissage à partir des données (*data mining*) : les associations ne sont pas écrites à la main, elles sont découvertes dans les commandes de chaque café, et elles changent quand les habitudes changent. La matrice du menu est une méthode de gestion appliquée automatiquement aux données.
