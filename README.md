# SmartCaisse

> **Gardez votre caisse. Nous la rendons intelligente.**

SmartCaisse est une application web de caisse pour cafés et restaurants, avec un tableau de bord « intelligent » pour le gérant : indicateurs du jour, prévision du chiffre d'affaires, heures de pointe, produits les plus rentables et alertes automatiques (annulations suspectes, avis négatifs, marges négatives, produits qui ne se vendent pas).

Projet réalisé en stack **MERN** (MongoDB, Express, React, Node.js), sécurisé par **JWT**, dans le cadre du cours MERN Stack de l'École Polytechnique de Sousse (2025–2026). C'est aussi la première version de test d'un projet de couche IA pour les caisses de restaurants.

| Thème clair | Thème sombre |
| --- | --- |
| ![Tableau de bord, thème clair](docs/captures/02-tableau-de-bord-clair.png) | ![Tableau de bord, thème sombre](docs/captures/02-tableau-de-bord-sombre.png) |

## Fonctionnalités

| Rôle | Ce qu'il peut faire |
| --- | --- |
| **Admin** (gérant) | Tableau de bord et alertes, assistant (questions en langage naturel), analyse du menu, gestion du menu (CRUD produits), du personnel (rôles, suppression), des avis clients, de toutes les commandes |
| **Serveur** (utilisateur) | Prendre une commande à la caisse, encaisser ou annuler ses commandes, gérer son profil, partager le lien d'avis au client |
| **Client** (sans compte) | Noter sa commande de 1 à 5 via un lien ou un QR code |

## Stack technique

- **Back-end :** Node.js, Express 4, MongoDB avec Mongoose, JWT (`jsonwebtoken`), hachage `bcryptjs`, CORS, dotenv
- **Front-end :** React 19 (Vite), React Router, Redux Toolkit, Axios (intercepteurs), icônes lucide-react, graphiques en SVG faits main, thème clair / sombre
- **Cloud :** MongoDB Atlas (M0), Render (API), Vercel (front-end)

## Les 5 modèles Mongoose

| # | Modèle | Rôle | Relations |
| --- | --- | --- | --- |
| 1 | `User` | Personnel : nom, email, mot de passe haché, rôle `admin` / `serveur` | 1:1 avec Profile (champ virtuel), 1:N avec Order |
| 2 | `Profile` | Téléphone, poste, bio, date d'embauche | **1:1** avec User (`user` unique) |
| 3 | `Product` | Produit du menu : catégorie, prix, coût, disponibilité | **N:N** avec Order |
| 4 | `Order` | Commande : table, serveur, lignes (produit, quantité, prix), total, statut | **N:N** avec Product (`items[].product` → `ref: 'Product'`), **1:N** avec User (`server`) |
| 5 | `Review` | Avis client : note 1–5, commentaire | Lié à une Order (`order` unique) |

## Structure du projet

```
smartcaisse/
├── backend/
│   ├── config/db.js          # connexion MongoDB
│   ├── models/               # 5 modèles Mongoose
│   ├── controllers/          # logique métier de chaque ressource
│   ├── routes/               # définition des URL de l'API
│   ├── middlewares/          # protect, authorize, gestion des erreurs
│   ├── utils/                # asyncHandler, generateToken
│   ├── app.js                # configuration Express
│   ├── server.js             # point d'entrée (connexion BD puis écoute)
│   └── seed.js               # données de démonstration
├── frontend/
│   └── src/
│       ├── api/axios.js      # instance Axios + intercepteurs
│       ├── app/store.js      # store Redux
│       ├── features/         # slices Redux (auth, cart, ui)
│       ├── hooks/useFetch.js # hook personnalisé de chargement
│       ├── components/       # composants réutilisables (+ charts/ : graphiques SVG)
│       └── pages/            # une page par écran
├── ai/                       # couche intelligente en Python (prévision, puis analyses et agent)
└── docs/
    ├── EXPLICATIONS.md       # explication détaillée de tout le code
    └── captures/             # captures d'écran
```

## Intelligence artificielle (en cours)

Le dossier [`ai/`](ai/README.md) contient la couche intelligente, en Python :
- un modèle LightGBM de prévision des ventes à 7 jours, testé sur 8 semaines ([résultats](ai/docs/PHASE1_PREVISION.md)) ;
- le calendrier tunisien : fériés, Ramadan, Aïd, vacances, saison touristique ([explications](ai/docs/CALENDRIER_TUNISIEN.md)) ;
- l'analyse du menu (popularité × marge, produits à perte ou jamais vendus) et des paniers, avec des suggestions « souvent pris avec » à la caisse ([explications](ai/docs/PHASE2_MENU.md)) ;
- la détection d'anomalies par tests statistiques : serveur qui annule trop, journée effondrée, produit qui ne se vend plus ([explications](ai/docs/PHASE3_ANOMALIES.md)) ;
- un assistant pour le gérant : questions en français, en derja (lettres arabes ou latines) ou en anglais, réponse en français ou en derja selon la langue choisie, réponses calculées sur les vraies données, avec un modèle de compréhension entraîné par nos soins, gratuit ([explications](ai/docs/PHASE4_ASSISTANT.md)) ;
- l'interface entière en derja (lettres arabes, de droite à gauche), avec le choix FR / دارجة sur chaque page ;
- l'import des ventes de la caisse du client (export Excel ou CSV) : colonnes reconnues automatiquement, aperçu, import, annulation possible ([procédure](docs/IMPORT_CAISSE.md)) ;
- un service web FastAPI appelé par l'API Express : le tableau de bord affiche la prévision des 7 prochains jours, avec choix automatique entre le modèle et la règle simple pour chaque café, et repli sur la règle si le service est indisponible ([explications](ai/docs/SERVICE_IA.md)).

## Lancer le projet en local

Prérequis : Node.js 20 ou plus, et une base MongoDB (Atlas gratuit ou MongoDB local).

```bash
# 1. API
cd backend
cp .env.example .env        # renseigner MONGO_URI et JWT_SECRET
npm install
npm run seed                # optionnel : données de démonstration (vide la base !)
npm run dev                 # http://localhost:5000/api/health

# 2. Front-end (dans un autre terminal)
cd frontend
cp .env.example .env        # VITE_API_URL=http://localhost:5000/api
npm install
npm run dev                 # http://localhost:5173
```

Comptes de démonstration créés par `npm run seed` :

| Rôle | Email | Mot de passe |
| --- | --- | --- |
| Admin | admin@smartcaisse.tn | admin123 |
| Serveur | sarra@smartcaisse.tn | serveur123 |
| Serveur | sami@smartcaisse.tn | serveur123 |

Sans le seed, le **premier compte inscrit devient automatiquement admin**.

## API REST

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | Inscription (201) |
| POST | `/api/auth/login` | Public | Connexion, renvoie le JWT |
| GET | `/api/auth/me` | Connecté | Utilisateur courant avec son profil |
| GET | `/api/users` | Admin | Personnel avec profils (`populate`) |
| PUT | `/api/users/:id/role` | Admin | Changer le rôle |
| DELETE | `/api/users/:id` | Admin | Supprimer un compte et son profil |
| GET / PUT | `/api/profiles/me` | Connecté | Lire / créer ou modifier son profil |
| GET | `/api/products` | Connecté | Liste (filtres `category`, `available`) |
| GET | `/api/products/:id` | Connecté | Un produit |
| POST / PUT / DELETE | `/api/products(/:id)` | Admin | CRUD du menu |
| GET | `/api/orders` | Connecté | Commandes (serveur : les siennes ; filtre `status`) |
| GET | `/api/orders/:id` | Connecté | Une commande (propriétaire ou admin) |
| POST | `/api/orders` | Connecté | Créer une commande (prix calculés côté serveur) |
| PUT | `/api/orders/:id/status` | Connecté | Encaisser (`payee`) ou annuler (`annulee` + motif) |
| DELETE | `/api/orders/:id` | Admin | Supprimer une commande |
| POST | `/api/reviews` | Public | Avis client sur une commande payée |
| GET / DELETE | `/api/reviews(/:id)` | Admin | Liste (populate imbriqué) / suppression |
| GET | `/api/stats/dashboard` | Admin | Indicateurs, prévisions, alertes |

Codes HTTP utilisés : 200, 201, 400 (données invalides), 401 (non authentifié), 403 (rôle insuffisant), 404 (introuvable), 409 (doublon), 500.

## Déploiement

1. **MongoDB Atlas** : créer un cluster M0 gratuit, un utilisateur de base de données, autoriser l'accès réseau (`0.0.0.0/0` pour Render), copier l'URI de connexion.
2. **Render** (API) : nouveau *Web Service* depuis le dépôt GitHub, *Root Directory* `backend`, *Build Command* `npm install`, *Start Command* `npm start`. Variables d'environnement : `MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL` (URL Vercel), `NODE_ENV=production`.
3. **Vercel** (front-end) : importer le dépôt, *Root Directory* `frontend` (preset Vite détecté). Variable : `VITE_API_URL=https://<votre-api>.onrender.com/api`. Le fichier `vercel.json` redirige toutes les URL vers `index.html` (routage React).
4. Mettre à jour `CLIENT_URL` sur Render avec l'URL Vercel finale, puis redéployer.

## Liens

- **Application en ligne (Vercel) :** https://smartcaisse-app.vercel.app
- **API en ligne (Render) :** https://smartcaisse-api.onrender.com/api/health
- Comptes de démonstration : voir le tableau ci-dessus (admin@smartcaisse.tn / admin123)

> L'API est hébergée sur le plan gratuit de Render : après une période d'inactivité, la première requête peut prendre 30 à 60 secondes.

## Licence

MIT
