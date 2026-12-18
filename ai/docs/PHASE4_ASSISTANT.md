# Phase 4 : l'assistant du gérant (gratuit, sans API payante)

**Résultat :** le gérant pose une question en français, en derja ou en anglais (« combien j'ai vendu hier ? », « 9addech bi3t el jem3a ? », « pourquoi mercredi était faible ? »), et obtient une réponse rédigée à partir des vraies données de son café. La compréhension repose sur un petit modèle d'apprentissage automatique entraîné par nos soins. Il tourne dans notre service IA, sans aucun coût d'utilisation. Mesures sur des questions jamais vues : **84 % de questions bien comprises** sur le jeu de test final, et **6 questions hors sujet sur 6 rejetées**. Quand le modèle se trompe, le gérant corrige en un clic.

Fichiers :
- [`smartcaisse_ai/assistant.py`](../smartcaisse_ai/assistant.py) : compréhension des questions ;
- [`tests/assistant_eval.py`](../tests/assistant_eval.py) : questions de test ;
- `backend/controllers/assistantController.js` : les outils ;
- `frontend/src/pages/AssistantPage.jsx` et `frontend/src/features/assistant/assistantSlice.js` : l'interface.

---

## 1. Le principe : comprendre, puis calculer

```
« Pourquoi mercredi était faible ? »
   │
   ▼  1. COMPRENDRE (service IA, Python)
   │     intention : anomalies (85 %)   période : mercredi 09/12   produit : aucun
   │
   ▼  2. CALCULER (API Express, outil « anomalies »)
   │     ventes du 09/12 et des 4 mercredis précédents (MongoDB), alertes du tableau de bord
   │
   ▼  3. RÉDIGER (même outil)
      « mercredi 09/12 : 46,500 DT sur 5 commandes, contre environ 323 DT
        les 4 mercredis précédents (−86 %). Autres points détectés : ... »
```

**Le modèle ne produit aucun chiffre.** Il dit seulement *ce que* le gérant demande. Les chiffres sont calculés par l'API sur les données réelles, avec les mêmes fonctions que le tableau de bord. L'assistant ne peut donc pas inventer un résultat, ce qui est le principal risque des grands modèles de langage (les « hallucinations »).

**Prêt pour plus tard.** Comprendre et calculer sont deux étapes séparées. Le jour où vous voudrez un grand modèle de langage (plus souple, mais payant), il remplacera seulement l'étape 1 et appellera les mêmes outils. Rien d'autre ne change.

## 2. La compréhension (`assistant.py`)

### Les intentions

| Intention | Exemples |
| --- | --- |
| `sales` | « combien j'ai vendu hier », « 9addech bi3t lyoum » |
| `forecast` | « prévision pour samedi », « ghodwa kifech bech ykoun el bi3 » |
| `anomalies` | « pourquoi les ventes ont baissé », « fama mochkla » |
| `top_products` | « le produit le plus vendu » |
| `menu` | « que dois-je retirer du menu », « produits à perte » |
| `product` | « le lablabi marche bien ? » |
| `staff` | « qui annule le plus », « comment travaille Sami » |
| `reviews` | « que disent les clients » |
| `peak_hours` | « à quelle heure renforcer l'équipe » |
| `upsell` | « que proposer avec le lablabi » |
| `help` | « bonjour », « aide » |
| `out_of_scope` | « quel temps fera-t-il », « qui a gagné le match » |

En tout, environ 200 phrases d'apprentissage, en français, en derja (lettres latines : 3 = ع, 7 = ح, 9 = ق) et en anglais.

### Le modèle
1. **Normalisation** : minuscules, sans accents (« Prévision » donne « prevision »).
2. **TF-IDF sur les caractères** (groupes de 2 à 4 lettres) **et sur les mots** (mots seuls et paires de mots). Les caractères rendent le modèle tolérant aux fautes et aux écritures de la derja (« 9addech », « kadech »). Les mots lui donnent le sens des termes métier (« recette », « plaintes »). TF-IDF donne plus de poids aux groupes rares et discriminants qu'aux groupes présents partout.
3. **Régression logistique** : elle donne une probabilité pour chaque intention. La plus probable est retenue, et les deux suivantes sont proposées comme corrections.

Entraînement : moins d'une seconde, au démarrage du service. Pas de GPU, pas de fichier de modèle à télécharger.

### Les détails extraits (règles)
- **Période** : « aujourd'hui / lyoum », « hier / lbere7 », « demain / ghodwa », « avant-hier », « cette semaine / jem3a », « semaine dernière », « ce mois / chhar », les jours de la semaine en français, derja et anglais, et les dates « 03/12 ». **« Samedi » ne veut pas dire la même chose selon la question** : le dernier samedi pour des ventes, le prochain pour une prévision.
- **Produit et serveur** : recherche du nom complet, ou d'un mot proche du nom (fautes tolérées : « citronade » donne Citronnade). Les noms viennent du menu et du personnel du café, envoyés par l'API.
- **Règles de cohérence** : une question de ventes qui cite un produit devient une question sur ce produit ; une question qui cite un serveur devient une question sur l'équipe.

### Les garde-fous contre les questions hors sujet
Un classifieur doit toujours choisir une classe. Sans protection, « quelle heure est-il à Tokyo ? » était rangé dans « heures de pointe » avec 71 % de confiance. Trois protections, mesurées :

1. **Une classe `out_of_scope`** apprise sur des exemples hors sujet (météo, sport, culture générale, charabia) : 3 rejets sur 6.
2. **Un seuil de confiance de 15 %**. Un premier seuil à 30 % rejetait trop de bonnes questions : 69 % de bonnes réponses au lieu de 87 %. Avec 11 intentions, les probabilités sont naturellement réparties.
3. **Le vocabulaire du café** : la question doit contenir au moins un mot du domaine (vendre, client, menu, serveur, bi3, 3bed, sell...), ou un produit, un serveur ou une période : 6 rejets sur 6.

Contrepartie assumée : quelques questions valides sans mot du domaine (« ce qui part le plus vite ») sont rejetées. L'assistant répond alors qu'il n'a pas compris et propose des exemples. Mieux vaut cela qu'une réponse à côté.

## 3. Comment la qualité a été mesurée honnêtement

Mesurer un modèle sur les phrases qu'il a apprises ne prouve rien : il les connaît par cœur. Trois jeux de questions séparés ont donc été utilisés :

| Jeu | Rôle | Résultat |
| --- | --- | --- |
| Apprentissage (~200 phrases) | Entraîner le modèle | Non mesuré (sans intérêt) |
| Développement (39 questions jamais apprises) | Choisir et régler le modèle | 69 % au départ, 95 % après réglages |
| **Final (31 questions écrites après les réglages)** | **Mesure honnête** | **84 %** |
| Hors sujet (6 questions) | Vérifier les rejets | 6 sur 6 |

Le score du jeu de développement est **optimiste**, car le modèle a été réglé en regardant ces questions. Le jeu final n'a servi qu'une fois, pour mesurer. Aucun réglage n'a été fait ensuite en le regardant. Le chiffre à retenir est donc **84 %**.

Les essais de réglage sur le jeu de développement :

| Variante | Bonnes réponses |
| --- | --- |
| Caractères seuls, seuil 30 % | 69 % |
| Caractères seuls, sans seuil | 87 % |
| Caractères + mots, sans seuil | 90 % |
| Caractères + mots, vocabulaire enrichi, seuil 15 % | 97 % |
| Avec le garde-fou du vocabulaire (version finale) | 95 % |

Erreurs typiques restantes sur le jeu final : « ventes croisées » compris comme une question de ventes (à cause du mot « ventes »), « notes de 1 étoile » compris comme des ventes. D'où le bouton de correction.

## 4. Les outils (`assistantController.js`)

Un outil par intention, qui interroge MongoDB et rédige la réponse :

| Outil | Calcul | Période par défaut |
| --- | --- | --- |
| `sales` | Chiffre d'affaires, commandes, panier moyen, produits les plus vendus, annulations, comparaison | Aujourd'hui |
| `forecast` | Prévision du tableau de bord (IA ou règle vérifiée), méthode et erreur mesurée | Demain |
| `anomalies` | Pour un jour passé précis : ses ventes contre les 4 mêmes jours précédents ; puis les alertes en cours | — |
| `top_products` | Classement par chiffre d'affaires | 30 jours |
| `menu` | Produits à perte, jamais vendus, poids morts, chevaux de labour, énigmes | 60 jours |
| `product` | Quantité, chiffre d'affaires, évolution, marge, classe, produits associés | 30 jours |
| `staff` | Commandes, encaissements, annulations par serveur, et alerte IA éventuelle | 14 jours |
| `reviews` | Note moyenne, nombre d'avis, derniers avis négatifs | 30 jours |
| `peak_hours` | 3 heures les plus chargées, 2 plus calmes | 30 jours |
| `upsell` | Associations de produits (confiance, lift) | 60 jours |

**Comparaisons justes** : un jour est comparé au **même jour de la semaine précédente** (un lundi à un lundi). Une période de plusieurs jours est comparée à la période de même durée juste avant. La première version comparait lundi à dimanche, ce qui n'a pas de sens pour un café.

**Mêmes chiffres partout** : le calcul du tableau de bord a été extrait dans une fonction `computeDashboard()`, utilisée à la fois par la route du tableau de bord et par l'assistant.

**Réponse de l'API** : `answer` (texte avec **gras** et puces), `facts` (chiffres clés), `links` (pages à ouvrir), `followUps` (questions suggérées), `intentLabel`, `confidence` et `alternatives` (corrections possibles).

## 5. L'interface (`AssistantPage.jsx`)

- **Conversation dans le store Redux** (slice `assistant`) : elle reste affichée quand le gérant change de page et revient.
- **Thunk `askAssistant`** : l'action `pending` ajoute la question à l'écran immédiatement, `fulfilled` ajoute la réponse.
- **« J'ai compris : Ventes (77 %) »** sous chaque réponse, avec les boutons « Plutôt : … ». Un clic renvoie la même question avec l'intention choisie (champ `intent` de la requête) : le gérant corrige l'assistant sans retaper.
- **Questions suggérées** et **liens** vers les pages concernées (analyse du menu, alertes, avis).
- **`RichText`** affiche le gras et les puces **sans `dangerouslySetInnerHTML`** : le texte est découpé en éléments React, donc aucune réponse ne peut injecter de code HTML (protection contre le XSS).
- **`useRef` + `scrollIntoView`** : la conversation défile automatiquement jusqu'au dernier message.
- Réservé au gérant : lien absent du menu pour un serveur, route React protégée, et **refus 403 par l'API**.

## 6. Tests

| Test | Résultat |
| --- | --- |
| Compréhension, jeu de développement | 95 % (seuil du test : 90 %) |
| Compréhension, jeu final | 84 % (seuil du test : 80 %, pour signaler une régression) |
| Questions hors sujet | 6 sur 6 rejetées |
| Périodes : hier, semaine, samedi passé et samedi prochain, date « 03/12 » | Réussi |
| Produits et serveurs : faute de frappe, apostrophe (« l'ojja »), Capucin et non Cappuccino | Réussi |
| Navigateur : exemple, question en derja, anomalie d'un jour, correction en un clic, hors sujet, conversation conservée, lien, mobile en thème sombre, refus pour un serveur (page et API 403) | 13 vérifications réussies, aucune erreur |

Au total, 37 tests Python et 37 vérifications de l'API Express réussis.

**Bug trouvé par les tests** : dans « l'ojja », l'apostrophe restait collée au mot, et le produit n'était pas reconnu. Corrigé : les mots sont maintenant découpés sans apostrophe.

## 7. Limites (et ce qu'un grand modèle de langage apporterait)

| Limite actuelle | Avec un grand modèle de langage (payant) |
| --- | --- |
| 11 types de questions seulement | Questions libres, combinées (« compare mes ventes de lablabi le week-end et la semaine ») |
| Une question à la fois, sans mémoire du contexte (« et la semaine d'avant ? » n'est pas compris) | Suite de conversation |
| Réponses rédigées par des modèles de phrases | Réponses plus naturelles et adaptées |
| 84 % de compréhension sur des questions nouvelles | Généralement plus élevé, surtout en derja |
| Gratuit, rapide, hors ligne, explicable | Coût par question, dépendance à un fournisseur |

Dans les deux cas, les chiffres viennent des mêmes outils : l'architecture est prête.

## 8. Questions probables

**Est-ce vraiment de l'IA ?** Oui pour la compréhension : c'est un modèle d'apprentissage supervisé (régression logistique sur des représentations TF-IDF), entraîné sur des exemples étiquetés et évalué sur des données jamais vues. La rédaction des réponses, elle, est volontairement faite par des règles, pour garantir que chaque chiffre est exact.

**Pourquoi pas ChatGPT ou Claude directement ?** Coût par question, dépendance à un service extérieur, et risque d'inventer des chiffres si le modèle n'est pas strictement encadré. Notre version est gratuite et ne peut pas inventer. Elle peut être remplacée par un grand modèle plus tard, sans changer les outils.

**Pourquoi des groupes de caractères ?** La derja s'écrit de mille façons (« 9addech », « kaddech », « 9adech »). Les mots entiers ne se ressembleraient pas, alors que leurs groupes de lettres (« add », « dec », « ech ») se retrouvent.

**Comment savez-vous que 84 % est un chiffre honnête ?** Parce que ces questions ont été écrites après les réglages et n'ont servi qu'une fois. Le score du jeu de développement (95 %) est plus élevé justement parce que le modèle a été réglé en le regardant.


## 9. La derja en lettres arabes (ajout)

Le gérant peut maintenant écrire comme il écrit sur son téléphone : « قدّاش بعت البارح؟ », « الكابوسان يتباع؟ », « علاش البيع نقص ». L'arabizi (« 9adeh bi3t lyoum ») et le français restent compris. **La réponse est rédigée dans la langue choisie dans l'interface** (FR ou دارجة) : le navigateur envoie `lang` avec la question, et l'API prend ses phrases dans `backend/utils/assistantLang.js` (les chiffres, eux, sont calculés de la même façon dans les deux langues).

Ce qui a été ajouté dans `assistant.py` :

| Problème | Solution |
|---|---|
| Une même lettre s'écrit de plusieurs façons (« قدّاش » / « قداش », « الإربعاء » / « الاربعاء », « ة » / « ه ») | `normalize` enlève la chadda et les voyelles courtes, ramène les hamzas à la lettre de base, confond ة/ه et ى/ي |
| Le modèle ne voyait que les lettres latines | les mots arabes sont gardés dans le découpage en mots (`token_pattern`) |
| Les petits mots collés : « والبارح », « بالقهوة », « هالجمعة », « للمنيو » | la recherche des mots accepte ces préfixes (و ف ب ل ك ه + ال) |
| Les périodes | البارح، قبل البارح، اليوم، غدوة، بعد غدوة، الويكاند، الشهر، les jours de la semaine. En derja, « الجمعة » seule = **la semaine**, « نهار الجمعة » = **vendredi** |
| Les produits de la caisse sont en lettres latines (« Capucin ») et le gérant écrit « الكابوسان » | comparaison du **squelette des consonnes** : les deux écritures donnent « kbsn ». Pour un nom de deux consonnes (« Sami » → « sm »), il faut aussi les mêmes voyelles, sinon « الأسوام » (les prix) serait pris pour Sami |
| Des phrases d'apprentissage | une dizaine par intention, en lettres arabes, plus de l'arabizi avec d'autres orthographes (9adeh, ch7al, qaddech) |
| La météo de demain contient une période (« غدوة ») et passait le garde-fou | mots hors sujet (طقس، سخانة، ماتش، météo...) : refusés |
| « combien on vend après-demain » classé « ventes » | une question de ventes sur une date future devient une prévision |

### Mesures (même méthode honnête qu'au §3)

| Jeu de questions | Avant | Après |
|---|---|---|
| `DARIJA` : 40 questions derja (arabe + arabizi), écrites **avant** le travail | 20 % | 100 % (optimiste : ce jeu a servi aux réglages) |
| **`DARIJA_FRESH` : 20 questions écrites après les réglages, mesurées une fois** | — | **85 %** (17/20), puis 2 des 3 erreurs corrigées par les deux règles de logique ci-dessus |
| Hors sujet (français + derja) | 6/6 | 9/9 rejetées |
| Jeu de développement français/arabizi | 95 % | 95 % |
| Jeu final français/arabizi | 84 % | 81 % (une question de moins : le vocabulaire arabe déplace un peu les probabilités) |

Le chiffre à retenir pour la derja en lettres arabes est donc **environ 85 %** sur des questions nouvelles.

**À faire valider :** les textes des réponses en derja ont été écrits sans relecture par un locuteur natif. Les faire relire par un gérant de Sousse avant de les montrer à un client. Les messages d'erreur de l'API (mot de passe faux, etc.) restent en français.
