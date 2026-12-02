# SmartCaisse : explications détaillées du développement

Ce document explique **tout ce qui a été fait** pendant le développement de SmartCaisse, fichier par fichier, avec les raisons de chaque choix. Il sert à préparer la soutenance orale : le cahier des charges exige de maîtriser chaque ligne du code (15 points sur 20).

Conseil de lecture : garde le code ouvert à côté et lis chaque section en regardant le fichier correspondant.

---

## Sommaire

1. [Journal de développement](#1-journal-de-développement)
2. [Architecture globale](#2-architecture-globale)
3. [Back-end, fichier par fichier](#3-back-end-fichier-par-fichier)
4. [Front-end, fichier par fichier](#4-front-end-fichier-par-fichier)
5. [Sécurité : récapitulatif](#5-sécurité--récapitulatif)
6. [Correspondance avec le cahier des charges](#6-correspondance-avec-le-cahier-des-charges)
7. [Tests réalisés](#7-tests-réalisés)
8. [Déploiement expliqué](#8-déploiement-expliqué)
9. [Questions probables du jury](#9-questions-probables-du-jury)
10. [Limites de la version 1 et suite](#10-limites-de-la-version-1-et-suite)
11. [Glossaire](#11-glossaire)

---

## 1. Journal de développement

| Étape | Ce qui a été fait | Pourquoi |
| --- | --- | --- |
| 1 | Choix du sujet : caisse de café-restaurant avec tableau de bord intelligent | Contexte « Gestion d'entreprise / PME » du cahier des charges, et première version test de notre projet « Gardez votre caisse, nous la rendons intelligente » |
| 2 | Conception des 5 modèles et de leurs relations | Exigence : 5 entités, une relation N:N, `populate()` |
| 3 | Initialisation du back-end : `npm init`, installation d'Express, Mongoose, bcryptjs, jsonwebtoken, cors, dotenv, nodemon | Les briques minimales d'une API REST sécurisée |
| 4 | Dossiers `config/`, `models/`, `controllers/`, `routes/`, `middlewares/`, `utils/` | Architecture modulaire exigée |
| 5 | Écriture des 5 modèles Mongoose avec validations | Les règles de données sont centralisées dans les schémas |
| 6 | Authentification : register, login, `protect`, `authorize` | Exigences JWT, bcrypt, rôles |
| 7 | Contrôleurs CRUD et routes de chaque ressource | Opérations CRUD complètes avec bons codes HTTP |
| 8 | Contrôleur de statistiques (agrégations MongoDB, prévision, alertes) | La « couche intelligente », cœur de notre idée de projet |
| 9 | Script `seed.js` (28 jours de ventes réalistes) | Avoir des données pour tester et faire une démonstration |
| 10 | **Tests automatiques de l'API** sur une base MongoDB en mémoire : 37 vérifications, toutes réussies | Vérifier chaque route, chaque code d'erreur et chaque règle de sécurité |
| 11 | Corrections après tests : option Mongoose 9 obsolète (`new: true` remplacée par `returnDocument: 'after'`), message d'erreur de catégorie traduit en français | Supprimer les avertissements et garder des messages cohérents |
| 12 | Création du front-end avec Vite + React, installation de React Router, Redux Toolkit, React Redux, Axios | Les outils vus en cours |
| 13 | Axios + intercepteurs, store Redux (auth, panier), hook `useFetch` | Socle technique du front-end |
| 14 | Composants réutilisables puis pages | Une page par écran, des composants partagés |
| 15 | Correction d'un avertissement du linter : `ProductForm` réinitialisé avec la prop `key` au lieu d'un `useEffect` | Méthode recommandée par React |
| 16 | **Tests dans un vrai navigateur** (Playwright) : connexion, rôles, caisse, encaissement, annulation, avis public, expiration du jeton, affichage mobile | Vérifier le parcours complet comme un utilisateur |
| 17 | Correction d'un débordement horizontal sur mobile (graphique des heures de pointe) | `min-width: 0` sur les enfants de grille, barres plus fines sur mobile |
| 18 | Captures d'écran, README, ce document, commits Git par étape | Livrables du cahier des charges |
| 19 | Nouveau design à partir de deux maquettes de référence : grandes cartes arrondies, carte noire, vert menthe et lavande (thème clair), fond anthracite et jaune (thème sombre) | Interface moderne et professionnelle pour le CV et la démonstration |
| 20 | Barre de navigation remplacée par un menu latéral (`Sidebar`) avec avatar, icônes et interrupteur Clair / Sombre ; menu coulissant sur mobile | Disposition des maquettes ; navigation plus claire |
| 21 | Thème clair / sombre stocké dans Redux (slice `ui`) et dans `localStorage`, appliqué par variables CSS | Gestion d'état global supplémentaire, préférence mémorisée |
| 22 | Tableau de bord refait en tuiles : comparaison prévu / encaissé, barre de progression, anneau, jauge, barres des heures de pointe, frise des alertes, courbe sur 7 jours, classement des produits | Graphiques dessinés en SVG, sans bibliothèque, donc entièrement explicables |
| 23 | Corrections après captures : étiquettes du pic superposées, numéros invisibles en mode sombre, champ qui dépassait du formulaire, montants coupés sur deux lignes (espace insécable), boutons d'action remplacés par des icônes | Vérification visuelle dans les deux thèmes, sur ordinateur et mobile |
| 24 | L'API renvoie l'heure de calcul (`generatedAt`) du tableau de bord | Le composant reste « pur » : il n'appelle pas `new Date()` pendant le rendu |
| 25 | Tests relancés : 37 vérifications API et 21 vérifications navigateur, dont le changement de thème et le menu mobile | Aucune régression |

---

## 2. Architecture globale

```
Navigateur (React, Vercel)
   │  1. l'utilisateur agit (clic, formulaire)
   │  2. Redux / composant appelle l'API avec Axios
   │     (l'intercepteur ajoute "Authorization: Bearer <jeton>")
   ▼
API Express (Node.js, Render)
   │  3. cors → express.json → routeur
   │  4. middleware protect (vérifie le JWT) → authorize (vérifie le rôle)
   │  5. contrôleur (logique métier)
   ▼
MongoDB Atlas
   │  6. Mongoose exécute la requête (find, populate, aggregate...)
   ▼
Réponse JSON → Axios → Redux / state du composant → React réaffiche l'écran
```

**Le flux d'une requête protégée, par exemple créer une commande :**

1. Le serveur clique sur « Envoyer la commande » dans `PosPage.jsx`.
2. `api.post('/orders', payload)` part ; l'intercepteur de requête ajoute le jeton lu dans le store Redux.
3. Express reçoit `POST /api/orders` : `cors()` puis `express.json()` remplit `req.body`.
4. `app.use('/api/orders', orderRoutes)` transmet au routeur ; `router.use(protect)` vérifie le jeton et place l'utilisateur dans `req.user`.
5. `createOrder` va chercher les produits en base, calcule le total, crée la commande, fait `populate()` et répond **201**.
6. En cas d'erreur (`throw`), `asyncHandler` la transmet à `errorHandler`, qui répond avec le bon code et un message JSON.

---

## 3. Back-end, fichier par fichier

### 3.1 `package.json`

- `"start": "node server.js"` : utilisé par Render en production.
- `"dev": "nodemon server.js"` : nodemon redémarre le serveur à chaque modification de fichier.
- `"seed": "node seed.js"` : remplit la base avec des données de démonstration.
- `dependencies` : paquets nécessaires en production. `devDependencies` : uniquement pour le développement (nodemon).

### 3.2 `.env` et `.env.example`

- `.env` contient les **secrets** (URI MongoDB, clé JWT). Il est listé dans `.gitignore` : il n'est **jamais** envoyé sur GitHub.
- `.env.example` montre les variables nécessaires, sans valeurs réelles, pour qu'un autre développeur sache quoi remplir.
- `JWT_SECRET` : la clé qui signe les jetons. Si quelqu'un la connaît, il peut fabriquer de faux jetons ; elle doit être longue et aléatoire.

### 3.3 `server.js`

```js
require('dotenv').config({ quiet: true });
```
Lit le fichier `.env` et place chaque variable dans `process.env`. **Il doit être appelé avant tout le reste**, car `app.js` lit `process.env.CLIENT_URL` dès son chargement. `quiet: true` évite un message publicitaire affiché par les versions récentes de dotenv.

```js
connectDB().then(() => { app.listen(PORT, ...) });
```
`connectDB()` est asynchrone et renvoie une **promesse**. `.then()` attend qu'elle soit résolue : le serveur n'accepte des requêtes qu'une fois la base connectée.

**Pourquoi séparer `server.js` et `app.js` ?** `app.js` configure Express sans démarrer le serveur. On peut ainsi l'importer dans des tests sans ouvrir de port ni se connecter à la vraie base. C'est ce que nous avons fait pour les tests automatiques.

### 3.4 `config/db.js`

- `mongoose.connect(process.env.MONGO_URI)` ouvre la connexion. Mongoose garde ensuite une **réserve de connexions** (pool) réutilisée par toutes les requêtes.
- `try/catch` avec `await` : si la connexion échoue, on affiche l'erreur et `process.exit(1)` arrête le processus (code 1 = erreur). Sur Render, le service apparaît alors en échec, ce qui est voulu.

### 3.5 `app.js`

- **CORS** (*Cross-Origin Resource Sharing*) : par sécurité, un navigateur bloque les appels d'un site (Vercel) vers un autre domaine (Render), sauf si le serveur l'autorise. On autorise seulement les adresses listées dans `CLIENT_URL`. Une requête sans origine (Postman, curl) est acceptée, car CORS ne protège que les navigateurs.
- `express.json()` : middleware qui lit le corps JSON de la requête et le place dans `req.body`. Sans lui, `req.body` serait `undefined`.
- `/api/health` : route de santé pour vérifier rapidement que l'API est en ligne.
- `app.use('/api/products', require('./routes/productRoutes'))` : monte un routeur sur un préfixe. Une route `'/:id'` du routeur devient `/api/products/:id`.
- `notFound` puis `errorHandler` sont placés **en dernier** : Express exécute les middlewares dans l'ordre de déclaration, donc ils ne sont atteints que si aucune route n'a répondu, ou si une erreur a été transmise.

### 3.6 `utils/asyncHandler.js`

```js
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
```
- Une fonction `async` renvoie toujours une promesse. Si un `await` échoue, la promesse est **rejetée**.
- Express 4 ne capture pas les promesses rejetées : sans ce code, l'erreur ferait planter la requête sans réponse.
- `asyncHandler` est une **fonction qui renvoie une fonction** (fonction d'ordre supérieur). Elle exécute le contrôleur et, en cas de rejet, appelle `next(erreur)`, ce qui envoie l'erreur vers `errorHandler`.
- Avantage : pas de `try/catch` répété dans chaque contrôleur. Un simple `throw new Error(...)` suffit.

### 3.7 `utils/generateToken.js`

```js
jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '7d' })
```
- Un **JWT** a trois parties séparées par des points : `en-tête.payload.signature`.
- Le payload contient `{ id, iat, exp }` (identifiant, date de création, date d'expiration). Il est **encodé en Base64, pas chiffré** : tout le monde peut le lire. C'est pourquoi on n'y met jamais de mot de passe.
- La **signature** est calculée avec `JWT_SECRET`. Si quelqu'un modifie le payload (par exemple l'id), la signature ne correspond plus et `jwt.verify` refuse le jeton.

### 3.8 Les modèles (`models/`)

#### Notions communes

- `new mongoose.Schema({...}, { timestamps: true })` : définit la structure des documents. `timestamps` ajoute `createdAt` et `updatedAt`.
- `required: [true, 'message']` : champ obligatoire, avec un message d'erreur personnalisé.
- `enum` : liste des valeurs autorisées.
- `min`, `max`, `minlength`, `maxlength`, `match` (expression régulière) : validations automatiques avant chaque enregistrement.
- `unique: true` : crée un **index unique** dans MongoDB. Ce n'est pas une validation Mongoose : c'est MongoDB qui refuse le doublon avec l'erreur code `11000`, que notre `errorHandler` traduit en **409**.
- `mongoose.model('User', userSchema)` : crée le modèle. La collection s'appellera `users` (nom au pluriel, en minuscules).

#### `User.js` (entité 1)

- `password: { select: false }` : le mot de passe n'est jamais renvoyé par un `find()`, sauf si on le demande avec `.select('+password')` (ce que fait seulement le login).
- `role: { enum: ['admin', 'serveur'], default: 'serveur' }` : les deux rôles demandés (Admin et Utilisateur).
- **Middleware `pre('save')`** :
  ```js
  userSchema.pre('save', async function () {
    if (!this.isModified('password')) return;
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
  });
  ```
  - S'exécute automatiquement avant chaque `save()` ou `create()`.
  - On utilise `function` et **pas une fonction fléchée**, car `this` doit désigner le document en cours d'enregistrement (une fonction fléchée n'a pas son propre `this`).
  - `isModified('password')` : sans cette condition, modifier le nom d'un utilisateur hacherait une seconde fois le hash, et l'utilisateur ne pourrait plus se connecter.
  - Le **sel** (*salt*) est une valeur aléatoire ajoutée avant le hachage : deux mots de passe identiques donnent deux hash différents, ce qui protège contre les tables de hash précalculées.
  - Le coût `10` signifie 2^10 itérations : le hachage est volontairement lent pour freiner les attaques par force brute.
  - Avec Mongoose 9, un middleware `async` n'appelle plus `next()` : il suffit de terminer la fonction (ou de `return`).
- **Méthode d'instance `matchPassword`** : `bcrypt.compare` hache le mot de passe saisi avec le sel contenu dans le hash stocké, puis compare. On ne « déchiffre » jamais un hash : c'est impossible, le hachage est à sens unique.
- **Champ virtuel `profile`** (relation 1:1) : il n'est pas stocké dans la collection `users`. Lors d'un `populate('profile')`, Mongoose cherche le `Profile` dont `user` est égal à l'`_id` de l'utilisateur. `justOne: true` renvoie un objet et non un tableau. `toJSON: { virtuals: true }` inclut ce champ dans les réponses JSON.

**Pourquoi bcryptjs et pas bcrypt ?** C'est le **même algorithme bcrypt**, écrit en JavaScript pur. Le paquet `bcrypt` utilise du code C++ à compiler, ce qui cause souvent des erreurs d'installation sur certains systèmes et plateformes cloud. Les hash produits sont compatibles entre les deux.

#### `Profile.js` (entité 2, relation 1:1)

- `user: { type: ObjectId, ref: 'User', unique: true }` : `ref` indique à `populate()` dans quelle collection chercher ; `unique` empêche deux profils pour le même utilisateur. C'est ce qui garantit le **1:1**.

#### `Product.js` (entité 3)

- `cost` (coût de revient) sert à calculer la **marge** dans le tableau de bord.
- `enum: { values: CATEGORIES, message: 'Catégorie invalide : {VALUE}' }` : forme longue d'`enum` pour personnaliser le message. `{VALUE}` est remplacé par la valeur refusée.
- `productSchema.statics.CATEGORIES` : une **statique** est attachée au modèle (`Product.CATEGORIES`), pas aux documents.

#### `Order.js` (entité 4, relations N:N et 1:N)

- **Sous-schéma `orderItemSchema`** : une ligne = `{ product, quantity, unitPrice }`. `_id: false` évite de créer un identifiant inutile pour chaque ligne.
- **Relation Many-to-Many avec Product** : `items` est un **tableau** dont chaque élément contient un `ObjectId` avec `ref: 'Product'`. Une commande référence plusieurs produits, et un même produit est référencé par plusieurs commandes.
  - *Pourquoi des sous-documents plutôt qu'un simple tableau `[ObjectId]` ?* Une commande a besoin de la **quantité** et du **prix au moment de la vente** pour chaque produit. Un simple tableau d'identifiants ne peut pas stocker ces informations. C'est l'équivalent MongoDB d'une table de jonction SQL avec des colonnes supplémentaires.
  - Le populate se fait avec un chemin imbriqué : `populate({ path: 'items.product' })`.
- **`unitPrice` figé** : si le prix d'un produit change demain, les anciennes commandes gardent le prix réellement payé. C'est indispensable pour une caisse.
- **Relation 1:N avec User** : `server: { ref: 'User' }`. Un serveur a plusieurs commandes, une commande a un seul serveur.
- `validate: [(items) => items.length > 0, 'message']` : **validateur personnalisé**, la commande doit contenir au moins un produit.
- `status` : `en_cours` → `payee` ou `annulee`. On n'efface jamais une annulation : elle est gardée avec son motif, ce qui permet de détecter les annulations suspectes.

#### `Review.js` (entité 5, interaction)

- `order: { ref: 'Order', unique: true }` : un seul avis par commande.
- `rating: { min: 1, max: 5 }` : la note est validée côté serveur, même si le front-end l'empêche déjà.

### 3.9 Les middlewares (`middlewares/`)

#### `authMiddleware.js` : `protect` (le middleware sentinelle)

1. Lit l'en-tête `Authorization`. S'il est absent ou ne commence pas par `Bearer `, répond **401**.
2. `header.split(' ')[1]` extrait le jeton.
3. `jwt.verify(token, JWT_SECRET)` vérifie la signature **et** la date d'expiration. En cas d'échec, il lance `JsonWebTokenError` ou `TokenExpiredError`, que `errorHandler` traduit en **401**.
4. `User.findById(decoded.id)` : on vérifie que l'utilisateur existe toujours (il a pu être supprimé après la création du jeton).
5. `req.user = user` : les middlewares et contrôleurs suivants savent qui fait la requête.
6. `next()` passe la main au suivant.

#### `authorize(...roles)`

- `...roles` (paramètre du reste) rassemble les arguments dans un tableau : `authorize('admin')` donne `['admin']`.
- C'est une **fabrique de middleware** : elle renvoie un middleware configuré.
- Doit être placé **après** `protect`, car il utilise `req.user`.
- Répond **403** (connu mais pas autorisé), à ne pas confondre avec **401** (non authentifié).

#### `errorMiddleware.js`

- `notFound` : toute route inconnue donne **404**.
- `errorHandler(err, req, res, next)` : Express reconnaît un gestionnaire d'erreurs à ses **quatre paramètres**.
  - Si un contrôleur a fait `res.status(404)` avant `throw`, on garde ce code ; sinon **500**.
  - `CastError` (identifiant mal formé, comme `/api/products/123`) → **400**.
  - `ValidationError` (schéma non respecté) → **400**, avec tous les messages réunis.
  - `code === 11000` (doublon sur un champ unique) → **409**.
  - Erreurs JWT → **401**.
  - `stack` (la pile d'appels) n'est renvoyée qu'en développement, pour ne pas exposer le code en production.

### 3.10 Les contrôleurs (`controllers/`)

#### `authController.js`

- **register** :
  - Vérifie les champs (400), puis l'unicité de l'email (409).
  - **Le rôle n'est jamais lu dans `req.body`**. Sinon, n'importe qui pourrait s'inscrire en envoyant `"role": "admin"`. Ce cas a été testé.
  - Exception : si la base ne contient aucun utilisateur (`countDocuments() === 0`), le premier inscrit devient admin. C'est pratique pour le premier déploiement sans seed.
  - `User.create()` déclenche `pre('save')`, donc le mot de passe est haché automatiquement.
  - Répond **201** avec le jeton.
- **login** :
  - `.select('+password')` récupère le hash, exclu par défaut.
  - Le **même message** est renvoyé si l'email n'existe pas ou si le mot de passe est faux. Ainsi un attaquant ne peut pas savoir quels emails sont inscrits.
  - Répond **200** avec le jeton.
- **getMe** : renvoie l'utilisateur connecté avec `populate('profile')`. Le front-end l'appelle au démarrage pour vérifier que la session est toujours valide.

#### `userController.js` (admin)

- `getUsers` : `User.find().populate('profile')` remplit le champ virtuel 1:1.
- `updateUserRole` : `findByIdAndUpdate` avec `returnDocument: 'after'` (renvoie le document **après** modification ; par défaut ce serait l'ancien) et `runValidators: true` (les validations du schéma ne s'appliquent pas aux mises à jour sans cette option). Un admin ne peut pas changer son propre rôle, pour éviter de se retirer ses droits par erreur.
- `deleteUser` : supprime aussi le profil associé, pour ne pas laisser de profil orphelin.

#### `profileController.js`

- `upsertMyProfile` : `findOneAndUpdate` avec `upsert: true` crée le profil s'il n'existe pas, ou le met à jour sinon (*upsert* = *update* + *insert*). `setDefaultsOnInsert` applique les valeurs par défaut lors de la création.
- On ne prend que les champs autorisés (`phone`, `position`, `bio`, `hireDate`) : le client ne peut pas modifier le champ `user`.

#### `productController.js`

- `getProducts` : filtres optionnels par `req.query` (paramètres après `?` dans l'URL). `req.query.available === 'true'` convertit le texte en booléen.
- `.sort({ category: 1, name: 1 })` : 1 = ordre croissant, -1 = décroissant.
- `createProduct` répond **201 Created** ; les autres opérations répondent **200** ; un produit introuvable donne **404**.
- Dans `updateProduct`, un champ absent du corps vaut `undefined`, et Mongoose l'ignore : modifier seulement le prix ne supprime pas le nom (vérifié par les tests).

#### `orderController.js`

- `POPULATE` : la liste des populate utilisée partout. `server` (1:N) et `items.product` (N:N), avec `select` pour ne récupérer que les champs utiles (et jamais le mot de passe).
- `getOrders` : un serveur ne voit que ses commandes (`filter.server = req.user._id`) ; l'admin voit tout. `.limit(200)` évite de renvoyer des milliers de documents.
- `canAccess` : contrôle d'accès **au niveau du document** (403 si un serveur tente d'ouvrir la commande d'un collègue).
- **`createOrder`, le point de sécurité important** : le front-end n'envoie que `{ product, quantity }`. **Le prix est lu en base de données**, jamais dans la requête. Sinon un utilisateur malveillant pourrait envoyer un prix de 0 DT avec Postman.
  - `Product.find({ _id: { $in: ids }, available: true })` : l'opérateur `$in` récupère tous les produits en une seule requête.
  - `reduce` calcule le total ; `Math.round(total * 1000) / 1000` arrondit au millime (le dinar a 3 décimales).
  - `await order.populate(POPULATE)` : populate sur un document déjà créé, pour renvoyer les noms des produits.
- `updateOrderStatus` : règle métier, seule une commande `en_cours` peut changer d'état ; une annulation exige un motif. `order.save()` relance les validations du schéma.

#### `reviewController.js`

- `createReview` est **publique** : le client n'a pas de compte. Pour éviter les abus, on vérifie que la commande existe (404), qu'elle est **payée** (400) et qu'elle n'a pas déjà un avis (409).
- `getReviews` utilise un **populate imbriqué** : `Review → Order → User`.
  ```js
  .populate({ path: 'order', select: '...', populate: { path: 'server', select: 'name' } })
  ```

#### `statsController.js`, la couche « intelligente »

C'est la partie qui illustre notre projet : transformer les ventes de la caisse en décisions.

**Gestion du fuseau horaire.** MongoDB stocke les dates en UTC. La Tunisie est à UTC+1 toute l'année. `startOfDayTunis` calcule minuit heure de Tunis, et les agrégations utilisent `timezone: 'Africa/Tunis'`. Sans cela, une vente à 0h30 serait comptée dans la journée précédente.

**`Promise.all([...])`** : lance les 8 requêtes **en parallèle** et attend qu'elles soient toutes terminées. C'est plus rapide que 8 `await` successifs. Si une seule échoue, `Promise.all` est rejetée et l'erreur va au gestionnaire d'erreurs.

**Le pipeline d'agrégation** traite les documents étape par étape, comme une chaîne de montage :

| Étape | Rôle | Exemple dans notre code |
| --- | --- | --- |
| `$match` | Filtrer (comme `find`) | Commandes payées des 30 derniers jours |
| `$unwind` | « Déplier » un tableau : un document par élément | Une ligne par produit vendu |
| `$group` | Regrouper et calculer (`$sum`, `$avg`) | Quantité et chiffre d'affaires par produit |
| `$lookup` | Jointure avec une autre collection (l'équivalent de `populate` dans une agrégation) | Récupérer le nom et le coût du produit |
| `$project` | Choisir et calculer les champs de sortie | Marge = CA − quantité × coût |
| `$sort`, `$limit` | Trier, limiter | Top 5 par chiffre d'affaires |
| `$dateToString`, `$hour` | Extraire le jour ou l'heure d'une date | Ventes par jour, par heure |
| `$cond` | Condition (si / alors / sinon) | Compter les commandes annulées |

**La prévision** (`forecastFor`) : la moyenne du chiffre d'affaires du **même jour de la semaine** sur les 4 semaines précédentes. Par exemple, pour un vendredi, la moyenne des 4 derniers vendredis. C'est simple mais pertinent, car l'activité d'un café dépend fortement du jour (le week-end est plus chargé).

**Les alertes automatiques** (règles métier) :

| Alerte | Règle | Intérêt pour le gérant |
| --- | --- | --- |
| Annulations | Serveur avec au moins 5 commandes et 15 % ou plus d'annulations sur 7 jours | Erreurs répétées ou fraude possible |
| Avis négatifs | Au moins un avis de 2/5 ou moins cette semaine | Réagir avant que le client publie sur Google |
| Activité faible | Après 15h, CA du jour inférieur à 50 % de la prévision | Lancer une offre, vérifier un problème |
| Marge | Prix de vente ≤ coût de revient | Produit vendu à perte |
| Menu | Produit disponible sans aucune vente depuis 30 jours | Le retirer ou le mettre en avant |

`Order.distinct('items.product', ...)` renvoie la liste des identifiants **distincts** de produits vendus. Un `Set` permet ensuite de tester rapidement si un produit en fait partie.

**Pourquoi des règles et pas encore de l'« IA » au sens machine learning ?** Un modèle d'apprentissage a besoin de beaucoup de données réelles. Cette version 1 pose les bases : la même API (`/api/stats/dashboard`) pourra ensuite être alimentée par de vrais modèles de prévision (version 2) sans changer le front-end.

### 3.11 Les routes (`routes/`)

- `express.Router()` crée un mini-routeur, monté sur un préfixe dans `app.js`.
- `router.route('/').get(...).post(...)` regroupe plusieurs méthodes HTTP sur la même URL.
- `router.use(protect)` applique `protect` à **toutes** les routes déclarées ensuite dans ce fichier.
- Les middlewares s'enchaînent de gauche à droite : `router.get('/dashboard', protect, authorize('admin'), getDashboard)`.
- Dans `orderRoutes.js`, `router.put('/:id/status', ...)` : `:id` est un **paramètre de route**, lu avec `req.params.id`.

### 3.12 `seed.js`

- Vide la base puis crée 3 utilisateurs, leurs profils, 14 produits, environ 690 commandes sur 28 jours et environ 100 avis.
- `User.create()` est utilisé pour les utilisateurs (et non `insertMany`), car `insertMany` **ne déclenche pas** le middleware `pre('save')` : les mots de passe ne seraient pas hachés.
- Un **générateur pseudo-aléatoire avec graine** produit les mêmes données à chaque exécution : la démonstration est reproductible.
- Les données contiennent volontairement des anomalies (le serveur Sami annule beaucoup, le jus de fraise est vendu à perte, le fondant n'est jamais vendu), pour montrer que les alertes fonctionnent.
- `insertMany(orders, { timestamps: false })` garde les dates passées que l'on a fixées, au lieu de mettre la date du jour.

---

## 4. Front-end, fichier par fichier

### 4.1 Vite et la structure

- **Vite** est l'outil de développement et de build : serveur de développement rapide, rechargement instantané, et `npm run build` produit le dossier `dist/` optimisé que Vercel publie.
- Les variables d'environnement côté front doivent commencer par `VITE_` pour être accessibles avec `import.meta.env.VITE_API_URL`. **Elles sont visibles dans le code envoyé au navigateur** : on n'y met jamais de secret, seulement l'URL publique de l'API.

### 4.2 `main.jsx`, le point d'entrée

- `createRoot(...).render(...)` monte l'application React dans la `<div id="root">` de `index.html`.
- `<StrictMode>` : en développement, React exécute certains effets deux fois pour détecter les erreurs. C'est pour cela que notre `useFetch` gère proprement l'annulation des requêtes.
- `<Provider store={store}>` : rend le store Redux accessible à tous les composants.
- `<BrowserRouter>` : active le routage côté client (l'URL change sans recharger la page).
- `injectStore(store)` : donne au fichier Axios l'accès au store (voir 4.4).

### 4.3 Le store Redux (`app/store.js`, `features/`)

**Pourquoi un état global ?** L'utilisateur connecté est utilisé par la barre de navigation, les routes protégées, les pages et l'intercepteur Axios. Le panier est partagé entre la page Caisse et le badge de la barre de navigation. Sans store, il faudrait faire passer ces données de parent en enfant à travers tous les composants (*prop drilling*).

**`configureStore`** réunit les reducers : `state.auth`, `state.cart` et `state.ui` (thème). Il active aussi automatiquement les Redux DevTools et le middleware `thunk`.

#### `authSlice.js`

- `createSlice` génère en une fois le reducer et les actions (`logout`, `clearError`).
- **État initial** : `user: readStoredUser()` relit `localStorage`. C'est ce qui permet de **rester connecté après un rafraîchissement** de la page.
- **`createAsyncThunk('auth/login', ...)`** : une action asynchrone. Redux génère automatiquement trois actions :
  - `auth/login/pending` : la requête part, `loading = true` ;
  - `auth/login/fulfilled` : succès, on enregistre l'utilisateur et le jeton (dans le state **et** dans `localStorage`) ;
  - `auth/login/rejected` : échec, on enregistre le message d'erreur.
- `rejectWithValue(message)` transmet un message d'erreur propre au lieu de l'objet d'erreur complet.
- **Immer** : dans un reducer Redux Toolkit, on peut écrire `state.loading = true`. Redux Toolkit crée en coulisse un nouvel objet immuable. Sans Redux Toolkit, il faudrait écrire `return { ...state, loading: true }`.
- `extraReducers` : réagit à des actions qui ne sont pas définies dans `reducers` (ici, celles des thunks).

#### `cartSlice.js`

- `addItem` : si le produit est déjà dans le panier, on augmente la quantité ; sinon on ajoute une ligne. On ne garde que `_id`, `name` et `price`.
- `decrementItem` supprime la ligne quand la quantité arrive à 0.
- **Sélecteur `selectCartTotal`** : le total n'est pas stocké, il est **calculé** à partir du state. On évite ainsi deux données qui pourraient devenir incohérentes.
- Le total affiché est indicatif : le vrai total est recalculé par l'API à partir des prix en base.

### 4.4 `api/axios.js` : instance et intercepteurs

- `axios.create({ baseURL })` : toutes les requêtes utilisent la même URL de base. On écrit `api.get('/products')` au lieu de l'URL complète.
- **Intercepteur de requête** : s'exécute **avant chaque requête**. Il lit le jeton dans le store et ajoute `Authorization: Bearer <jeton>`. Aucun composant n'a besoin de gérer le jeton lui-même.
- **Intercepteur de réponse** : s'exécute **après chaque réponse**. Si l'API répond **401** sur une requête qui portait un jeton (jeton expiré ou invalide), il déclenche `auth/logout`. `ProtectedRoute` voit alors `user = null` et redirige vers `/login`.
  - La condition `hadToken` évite de déconnecter quelqu'un qui saisit simplement un mauvais mot de passe sur la page de connexion (qui renvoie aussi 401).
  - `return Promise.reject(error)` : l'erreur continue jusqu'au code appelant, qui peut afficher un message.
- **`injectStore`, pourquoi ?** `store.js` importe `authSlice.js`, qui importe `axios.js`. Si `axios.js` importait `store.js`, on aurait une **dépendance circulaire** (A importe B qui importe A). On injecte donc le store après sa création, dans `main.jsx`.
- `getErrorMessage` extrait le message d'erreur renvoyé par notre API (`error.response.data.message`).

### 4.5 `hooks/useFetch.js`, hook personnalisé

Un hook personnalisé est une fonction dont le nom commence par `use` et qui utilise d'autres hooks. Il permet de **réutiliser une logique** entre composants : ici, charger des données avec les états `loading` et `error`. Il est utilisé dans 6 pages.

- `useState` : quatre états (`data`, `loading`, `error`, `version`).
- `useEffect(..., [url, version])` : l'effet s'exécute au montage, puis à chaque changement d'`url` (par exemple quand on change le filtre de statut) ou de `version`.
- `refetch` incrémente `version`, ce qui relance l'effet. `useCallback` garde la même fonction entre deux rendus.
- **`AbortController`** et la **fonction de nettoyage** `return () => controller.abort()` : si le composant disparaît, ou si l'URL change avant la réponse, la requête précédente est annulée. Cela évite d'afficher des données périmées (*race condition*) et de modifier le state d'un composant démonté.
- On renvoie aussi `setData` pour permettre une mise à jour locale sans recharger (utilisé dans `ReviewsPage`).
- Le linter signale que `setLoading(true)` est appelé dans un effet. C'est le cas d'usage prévu par React (synchroniser le composant avec un système externe, l'API), donc l'avertissement est accepté.

### 4.6 Le routage (`App.jsx`, `ProtectedRoute.jsx`)

- `<Routes>` et `<Route path element>` associent une URL à une page.
- **Routes imbriquées avec layout** : `<Route element={<ProtectedRoute />}>` entoure plusieurs routes. `ProtectedRoute` affiche `<Outlet />` (la page enfant) seulement si l'utilisateur est connecté, et, si `roles` est fourni, s'il a le bon rôle.
- `<Navigate to="/login" replace state={{ from }} />` : redirection. `replace` remplace l'entrée de l'historique (le bouton « retour » ne ramène pas vers la page interdite). `state.from` mémorise la page demandée : après connexion, `LoginPage` y renvoie l'utilisateur.
- `path="*"` : toute URL inconnue affiche la page 404.
- `/donner-avis/:orderId` : route **publique** avec paramètre dynamique, lu par `useParams()` dans `PublicReviewPage`.
- `HomeRedirect` : `/` envoie l'admin vers le tableau de bord et le serveur vers la caisse.
- **Important** : la protection côté front n'est qu'un confort d'affichage. La vraie sécurité est côté API (`protect` et `authorize`). Un utilisateur qui modifierait le code du navigateur verrait la page, mais l'API refuserait de lui donner les données (403).

### 4.7 La gestion de session, de bout en bout

1. **Connexion** : `login` → API → jeton → state Redux + `localStorage`.
2. **Navigation** : chaque requête porte le jeton (intercepteur de requête).
3. **Rafraîchissement de la page** : le state est relu depuis `localStorage`.
4. **Vérification au démarrage** : `App.jsx` appelle `/auth/me` dès qu'un jeton existe.
5. **Expiration** : l'API répond 401 → l'intercepteur déconnecte → `ProtectedRoute` redirige vers `/login`. Ce scénario a été testé avec un jeton falsifié.
6. **Déconnexion** : `logout` vide le state et `localStorage`.

*Limite connue :* stocker le jeton dans `localStorage` est simple mais exposé en cas de faille XSS. En version 2, un cookie `httpOnly` sera plus sûr.

### 4.8 Les composants réutilisables (`components/`)

| Composant | Rôle | Techniques |
| --- | --- | --- |
| `Sidebar` | Menu latéral : avatar, liens selon le rôle, badge du panier, déconnexion, interrupteur de thème ; menu coulissant sur mobile | `useSelector`, `useDispatch`, `useNavigate`, `useState` (menu ouvert), `NavLink` (classe `active`), `filter` + `map`, affichage conditionnel |
| `ProtectedRoute` | Garde des routes | `Navigate`, `Outlet`, `useLocation`, props |
| `ProductForm` | Création et modification de produit | Formulaire contrôlé, `useState` avec initialisation paresseuse, prop `key` |
| `charts/BarChart` | Barres des heures de pointe ; la plus haute est hachurée avec une étiquette | `map`, hauteur calculée en %, `findIndex` pour le pic |
| `charts/AreaChart` | Courbe du chiffre d'affaires avec zone hachurée | SVG : `path`, `pattern`, `viewBox`, `preserveAspectRatio`, `useId` |
| `charts/Gauge` | Jauge en demi-cercle (note sur 5) | Arc SVG, `pathLength` et `strokeDasharray`, trigonométrie pour placer le point |
| `charts/Ring` | Anneau payées / annulées | Cercles SVG, `strokeDasharray` et `strokeDashoffset` |
| `Message` | Message coloré refermable | `children`, rendu conditionnel (`return null`) |
| `Loader` | Indicateur de chargement | Prop avec valeur par défaut |

**La prop `key` dans `ProductsPage`** : `<ProductForm key={editing?._id || 'nouveau'} />`. Quand la `key` change, React détruit le composant et en crée un nouveau, donc son state repart de zéro avec les valeurs du produit choisi. C'est la méthode recommandée par React pour réinitialiser un formulaire, plus simple qu'un `useEffect` qui recopie les props dans le state.

### 4.9 Les pages (`pages/`)

| Page | Ce qu'elle fait | Points à savoir expliquer |
| --- | --- | --- |
| `LoginPage` | Connexion | Formulaire contrôlé, `dispatch(login(form))`, `useEffect` de redirection quand `user` existe, nettoyage de l'erreur au démontage (`return () => dispatch(clearError())`) |
| `RegisterPage` | Inscription | Validation côté client (confirmation du mot de passe) avant l'appel API |
| `PosPage` | Caisse | Filtre par catégorie (`useState` + `filter`), panier Redux, `async/await` avec `try/catch/finally`, bouton désactivé tant que la commande est incomplète |
| `OrdersPage` | Liste, encaissement, annulation, suppression, lien d'avis | URL dynamique de `useFetch` selon le filtre, fonction générique `run`, formulaire d'annulation affiché conditionnellement, API Clipboard |
| `DashboardPage` | Indicateurs, alertes, graphiques, top produits | Destructuration de la réponse, retours anticipés (`if (loading) return <Loader />`), composants réutilisés |
| `ProductsPage` | CRUD du menu | Même formulaire pour créer et modifier, `refetch` après chaque modification |
| `UsersPage` | Gestion du personnel | Affichage du profil issu du `populate()`, impossible d'agir sur son propre compte |
| `ReviewsPage` | Avis clients | Mise à jour locale avec `setData(prev => prev.filter(...))` (forme fonctionnelle de setState) |
| `ProfilePage` | Mon profil | `useEffect` avec `[]` (une seule fois au montage), une réponse 404 traitée comme « profil pas encore créé » |
| `PublicReviewPage` | Avis client sans compte | `useParams`, sélection d'étoiles, écran de remerciement conditionnel |

### 4.10 Le design et le thème clair / sombre

**Inspiration.** Deux maquettes de référence : la première (fond vert sauge, carte noire, vert menthe et lavande, motifs hachurés, très grands coins arrondis) a donné le **thème clair** ; la seconde (menu latéral, fond anthracite, accent jaune, interrupteur Light / Dark) a donné la **disposition** et le **thème sombre**.

**Comment fonctionne le thème :**
1. `uiSlice.js` garde `theme` (`'light'` ou `'dark'`) dans le store. La valeur initiale vient de `localStorage`, sinon de la préférence du système (`prefers-color-scheme`).
2. L'action `toggleTheme` inverse le thème et l'enregistre dans `localStorage` (dans un `try/catch` : en navigation privée, le stockage peut être refusé).
3. Dans `App.jsx`, un `useEffect` écrit `document.documentElement.dataset.theme = theme`, ce qui donne `<html data-theme="dark">`.
4. Dans `index.css`, chaque thème redéfinit les **mêmes variables CSS** (`--bg`, `--card`, `--accent`...). Les composants n'utilisent que ces variables : aucun composant ne connaît les couleurs réelles.
5. Un petit script dans `index.html` applique le thème **avant** que React démarre, pour éviter un flash de la mauvaise couleur au chargement.

**Les tuiles du tableau de bord.** Une grille CSS de 12 colonnes (`.dash-grid`) ; chaque tuile prend 4, 5, 7 ou 12 colonnes (`span-4`...). Sous 1100 px, elles passent à 6 ou 12 colonnes, sous 860 px toutes prennent la largeur entière. Les tuiles colorées (`tile-dark`, `tile-accent`, `tile-alt`) **redéfinissent localement** `--muted` et `--stripe` : les composants à l'intérieur s'adaptent automatiquement au fond.

**Les graphiques sans bibliothèque.** Ils sont dessinés en SVG à partir des données de l'API. Points à savoir expliquer :
- `viewBox="0 0 320 130"` définit un système de coordonnées interne ; le SVG est ensuite mis à l'échelle de son conteneur.
- Pour la courbe, `preserveAspectRatio="none"` permet de remplir toute la hauteur de la carte ; `vectorEffect="non-scaling-stroke"` garde un trait d'épaisseur constante ; le point final est une `<span>` positionnée en % pour rester rond.
- `pathLength="100"` (jauge) et un cercle de rayon 15,915 (anneau, périmètre ≈ 100) permettent d'exprimer les longueurs en **pourcentages** avec `strokeDasharray`.
- Les hachures sont des `<pattern>` SVG ou des `repeating-linear-gradient` CSS.
- `useId()` donne un identifiant unique à chaque motif, pour éviter les conflits si un graphique apparaît deux fois.

**Accessibilité.** L'interrupteur de thème a `role="switch"` et `aria-checked` ; les boutons icônes ont un `aria-label` et un `title` ; les graphiques ont un `aria-label` décrivant les valeurs.

### 4.11 Le style (`index.css`)

- **Variables CSS** (`--primary`...) pour changer facilement les couleurs.
- **Grid** et **Flexbox** pour la mise en page ; `@media (max-width: 860px)` passe en une colonne sur mobile.
- Correction mobile : `min-width: 0` sur les enfants d'une grille. Par défaut, un élément de grille ne peut pas être plus étroit que son contenu, donc le graphique des heures (15 barres) élargissait toute la page.

---

## 5. Sécurité : récapitulatif

| Risque | Protection mise en place |
| --- | --- |
| Vol de la base de données | Mots de passe hachés avec bcrypt (sel + coût 10), jamais stockés en clair |
| Mot de passe renvoyé par l'API | `select: false` sur le champ |
| Accès sans être connecté | Middleware `protect` (401) |
| Serveur qui accède aux fonctions admin | Middleware `authorize('admin')` (403) |
| Serveur qui lit ou modifie la commande d'un collègue | Contrôle `canAccess` au niveau du document (403) |
| Inscription en tant qu'admin | Le rôle n'est jamais lu dans la requête |
| Prix modifié par le client | Prix et total recalculés côté serveur |
| Jeton falsifié ou expiré | Signature et expiration vérifiées par `jwt.verify` |
| Découverte des emails inscrits | Même message d'erreur au login |
| Secrets publiés sur GitHub | `.env` dans `.gitignore`, `.env.example` sans valeurs |
| Site tiers qui appelle l'API | CORS limité à `CLIENT_URL` |
| Fuite d'informations techniques | Pile d'erreur masquée en production |

**Améliorations prévues en version 2** : limitation du nombre de tentatives de connexion (`express-rate-limit`), en-têtes de sécurité (`helmet`), jeton dans un cookie `httpOnly`, validation des entrées avec une bibliothèque dédiée.

---

## 6. Correspondance avec le cahier des charges

| Exigence | Où dans le code |
| --- | --- |
| 5 entités Mongoose | `backend/models/` : User, Profile, Product, Order, Review |
| Relation Many-to-Many avec ObjectId et `ref` | `Order.items[].product` → `ref: 'Product'` |
| `.populate()` dans les contrôleurs | `orderController` (`server`, `items.product`), `userController` (`profile`), `profileController` (`user`), `reviewController` (imbriqué), `authController` (`profile`) |
| Register et login | `authController.js` |
| Hachage bcrypt | `User.js`, `pre('save')` et `matchPassword` |
| JWT | `utils/generateToken.js`, `middlewares/authMiddleware.js` |
| Middleware `protect` (Bearer) | `authMiddleware.js` |
| Rôles Admin et Utilisateur | `role: ['admin', 'serveur']`, `authorize()` |
| Dossiers routes, controllers, models, middlewares | `backend/` |
| CRUD complets et codes HTTP | 5 ressources ; 200, 201, 400, 401, 403, 404, 409, 500 |
| Composants réutilisables | `frontend/src/components/` |
| Hooks d'état et d'effets | `useState`, `useEffect` dans presque toutes les pages, plus le hook personnalisé `useFetch` |
| Routage | `App.jsx`, React Router |
| Formulaires contrôlés | Login, Register, ProductForm, Profile, Caisse, avis public |
| État global | Redux Toolkit : `auth`, `cart` et `ui` (thème) |
| Axios et intercepteurs | `api/axios.js` |
| Gestion de session | `authSlice` + `localStorage` + `/auth/me` + intercepteur 401 |
| Affichage conditionnel | Sidebar (liens selon le rôle), Loader, Message, actions selon le statut, menu mobile |
| Déploiement Atlas, Render, Vercel | README, section Déploiement ; `vercel.json` ; variables d'environnement |
| GitHub, `.gitignore`, README | Racine du projet ; commits par étape |
| Rapport avec captures | `docs/captures/` + ce document |

---

## 7. Tests réalisés

**Tests de l'API** (script automatique, base MongoDB en mémoire, 37 vérifications, toutes réussies) :
- santé de l'API, login correct et incorrect, inscription (rôle forcé à `serveur`), doublon d'email (409), mot de passe trop court (400) ;
- accès sans jeton et avec un faux jeton (401), accès admin par un serveur (403) ;
- populate du profil (1:1), du serveur et des produits (1:N et N:N), populate imbriqué des avis ;
- CRUD complet des produits, identifiant invalide (400), doublon (409), données invalides (400) ;
- commande vide refusée, serveur limité à ses commandes, accès à la commande d'un collègue refusé ;
- annulation sans motif refusée, encaissement, changement d'une commande déjà payée refusé ;
- avis sur commande non payée refusé, avis public accepté, deuxième avis refusé ;
- tableau de bord et alertes, suppressions, route inconnue (404).

**Tests dans un navigateur** (Playwright, 21 vérifications, sans erreur dans la console) :
- redirection vers `/login` quand on n'est pas connecté, puis retour à la page demandée après connexion ;
- message d'erreur sur un mauvais mot de passe ;
- création et modification d'un produit, liste du personnel avec profils ;
- le serveur arrive sur la caisse et ne voit pas les liens admin ; une URL admin le renvoie à l'accueil ;
- panier (total, badge), envoi de commande, encaissement, annulation avec motif, profil enregistré ;
- avis client depuis le lien public, dans une fenêtre sans connexion ;
- jeton falsifié → déconnexion automatique ;
- menu mobile qui s'ouvre et se ferme après navigation ;
- changement de thème et mémorisation dans `localStorage` ;
- affichage mobile sans débordement horizontal.

---

## 8. Déploiement expliqué

1. **MongoDB Atlas** : héberge la base dans le cloud. Le cluster M0 est gratuit. On crée un utilisateur de base de données et on autorise l'adresse IP `0.0.0.0/0`, car les adresses de Render changent. L'URI obtenue va dans `MONGO_URI`.
2. **Render** : exécute le serveur Node.js. Il installe les dépendances (`npm install`), lance `npm start` et fournit le port dans `process.env.PORT`, c'est pourquoi on écrit `process.env.PORT || 5000`. Les variables d'environnement sont saisies dans le tableau de bord Render, puisque le fichier `.env` n'est pas sur GitHub.
3. **Vercel** : construit le front-end (`npm run build`) et publie le dossier `dist/`. `VITE_API_URL` est intégrée au moment du build : il faut redéployer après l'avoir modifiée.
4. **`vercel.json`** : sans lui, ouvrir directement `https://.../commandes` donnerait une erreur 404, car ce fichier n'existe pas sur le serveur. La règle de réécriture renvoie toujours `index.html`, et React Router affiche la bonne page.
5. **CORS** : `CLIENT_URL` sur Render doit contenir l'URL exacte du site Vercel (sans `/` final).
6. **Plan gratuit de Render** : le service se met en veille après une période d'inactivité. La première requête peut alors prendre quelques dizaines de secondes. Il faut le savoir le jour de la démonstration et ouvrir l'API un peu avant.

---

## 9. Questions probables du jury

**Quelle est la différence entre 401 et 403 ?**
401 : l'API ne sait pas qui tu es (pas de jeton, ou jeton invalide). 403 : elle sait qui tu es, mais tu n'as pas le droit (un serveur sur une route admin).

**Où est stocké le jeton, et pourquoi le serveur ne le stocke-t-il pas ?**
Côté client, dans le store Redux et `localStorage`. Le serveur ne stocke rien : il vérifie la signature à chaque requête. C'est une authentification **sans état** (*stateless*), qui facilite le passage à plusieurs serveurs.

**Peut-on lire le contenu d'un JWT ?**
Oui, le payload est seulement encodé en Base64. On ne peut pas le **modifier** sans connaître `JWT_SECRET`, car la signature ne correspondrait plus.

**Comment déconnecter un jeton avant son expiration ?**
Dans cette version, on le supprime côté client. Pour l'invalider côté serveur, il faudrait une liste noire ou des jetons courts avec un *refresh token* (prévu en version 2).

**Pourquoi `function` et pas une fonction fléchée dans `pre('save')` ?**
Parce que `this` doit désigner le document. Une fonction fléchée n'a pas son propre `this`.

**Que se passe-t-il si on modifie le nom d'un utilisateur ? Le mot de passe est-il re-haché ?**
Non, grâce à `if (!this.isModified('password')) return;`.

**Pourquoi `insertMany` n'est pas utilisé pour les utilisateurs dans le seed ?**
`insertMany` ne déclenche pas le middleware `save`, donc les mots de passe resteraient en clair.

**Qu'est-ce que `populate()` fait réellement ?**
Une requête supplémentaire vers la collection référencée (`ref`), puis le remplacement de l'`ObjectId` par le document trouvé. Ce n'est pas une jointure côté MongoDB. Dans une agrégation, l'équivalent est `$lookup`.

**Où est votre relation Many-to-Many ?**
`Order.items[].product` avec `ref: 'Product'`. Une commande contient plusieurs produits, un produit appartient à plusieurs commandes. Les sous-documents ajoutent la quantité et le prix, comme une table de jonction en SQL.

**Pourquoi le total est-il calculé côté serveur ?**
Parce que tout ce qui vient du client peut être falsifié (avec Postman, par exemple). Le serveur fait confiance seulement à sa base de données.

**Que fait `asyncHandler` ?**
Il capture le rejet de la promesse d'un contrôleur `async` et le transmet à `next()`, donc au gestionnaire d'erreurs. Express 4 ne le fait pas tout seul.

**Comment Express sait-il qu'un middleware est un gestionnaire d'erreurs ?**
Il a quatre paramètres : `(err, req, res, next)`.

**Pourquoi `Promise.all` dans le tableau de bord ?**
Les 8 requêtes sont indépendantes : on les lance en parallèle au lieu d'attendre chacune à la suite.

**Expliquez le cycle de vie de `useEffect` dans `useFetch`.**
Exécution après le rendu ; relance quand une dépendance change (`url`, `version`) ; la fonction de nettoyage s'exécute avant la relance suivante et au démontage, ce qui annule la requête en cours.

**Pourquoi Redux plutôt que seulement `useState` ?**
L'utilisateur et le panier sont utilisés par de nombreux composants éloignés dans l'arbre. Le store évite le *prop drilling* et centralise les mises à jour (une action → un reducer → un nouvel état).

**Qu'est-ce qu'un thunk ?**
Une fonction qui contient de la logique asynchrone et qui envoie (*dispatch*) des actions avant et après. `createAsyncThunk` génère automatiquement les actions `pending`, `fulfilled` et `rejected`.

**Comment fonctionne l'intercepteur de réponse en cas de 401 ?**
Il voit l'erreur avant le composant, envoie `auth/logout`, puis rejette l'erreur pour que le composant puisse aussi réagir. `ProtectedRoute`, qui lit `user` dans le store, redirige vers `/login`.

**Qu'est-ce qu'un formulaire contrôlé ?**
Un formulaire dont la valeur de chaque champ vient du state React (`value={form.name}`) et est mise à jour par `onChange`. React est la seule « source de vérité ».

**Pourquoi `e.preventDefault()` ?**
Pour empêcher le navigateur d'envoyer le formulaire et de recharger la page. C'est JavaScript qui gère l'envoi.

**Si la route React est protégée, pourquoi protéger aussi l'API ?**
Le code du front-end s'exécute chez l'utilisateur et peut être modifié. Seule l'API est sous notre contrôle.

**Exercice possible en direct : ajouter un champ « allergènes » au produit.**
1. Ajouter `allergens: [String]` dans `Product.js`.
2. L'ajouter dans la déstructuration de `createProduct` et `updateProduct`.
3. Ajouter le champ dans `ProductForm.jsx` (state `EMPTY`, un `input`, conversion texte vers tableau).
4. L'afficher dans le tableau de `ProductsPage.jsx`.

**Exercice possible en direct : ajouter une route `GET /api/orders/stats/server/:id`.**
Créer un contrôleur avec `Order.aggregate([{ $match: { server: new mongoose.Types.ObjectId(id) } }, { $group: ... }])`, l'ajouter dans `orderRoutes.js` **avant** `/:id` (sinon `stats` serait pris pour un identifiant).

---

## 10. Limites de la version 1 et suite

Cette version sert de **test** et de projet de CV. Pour la version professionnelle :

| Version 1 (actuelle) | Version 2 envisagée |
| --- | --- |
| Commandes saisies dans notre propre caisse | Connexion aux caisses certifiées existantes (API, export, tickets) |
| Prévision par moyenne des mêmes jours | Modèles de prévision entraînés (météo, calendrier, événements) |
| Alertes par règles fixes | Détection d'anomalies apprise sur l'historique |
| Tableau de bord web | Résumé quotidien et alertes sur WhatsApp |
| Un seul établissement | Plusieurs établissements (multi-clients) |
| JWT dans `localStorage` | Cookie `httpOnly`, refresh token, limitation des tentatives |
| Tests dans un script externe | Tests automatisés dans le dépôt et intégration continue |
| JavaScript | TypeScript, et une architecture choisie pour la production |

---

## 11. Glossaire

| Terme | Définition |
| --- | --- |
| **API REST** | Interface où chaque ressource a une URL, manipulée par les méthodes HTTP (GET lire, POST créer, PUT modifier, DELETE supprimer) |
| **Middleware** | Fonction `(req, res, next)` exécutée entre la réception de la requête et la réponse |
| **Promesse** | Objet qui représente un résultat futur : en attente, résolue ou rejetée |
| **async / await** | Syntaxe pour écrire du code asynchrone comme du code séquentiel ; `await` attend la résolution d'une promesse |
| **ODM** | *Object Document Mapper* : Mongoose fait le lien entre les objets JavaScript et les documents MongoDB |
| **ObjectId** | Identifiant unique de 12 octets généré par MongoDB pour chaque document |
| **Hash** | Empreinte à sens unique d'une donnée ; on ne peut pas retrouver la donnée d'origine |
| **Sel (salt)** | Valeur aléatoire ajoutée avant le hachage, pour que deux mots de passe identiques donnent des hash différents |
| **JWT** | Jeton signé qui prouve l'identité de l'utilisateur à chaque requête |
| **CORS** | Règle du navigateur qui bloque les appels entre domaines différents, sauf autorisation du serveur |
| **Reducer** | Fonction pure `(state, action) => nouveau state` |
| **Thunk** | Fonction asynchrone qui envoie des actions Redux |
| **Hook** | Fonction React (`useState`, `useEffect`...) qui donne accès au state et au cycle de vie dans un composant fonction |
| **SPA** | *Single Page Application* : une seule page HTML, le contenu change avec JavaScript |
