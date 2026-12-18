# Brancher SmartCaisse sur la caisse d'un client

But : un nouveau client voit son tableau de bord intelligent **le jour même**, sans changer de caisse.

## La procédure (15 minutes chez le client)

1. **Exporter les ventes depuis la caisse du client.**
   Menu habituel : *Rapports → Ventes détaillées* (ou *Journal des ventes*, *Historique des tickets*) → *Exporter Excel / CSV*.
   Choisir **la période la plus longue possible** (idéalement 12 mois ou plus) et le niveau **détail par article** (une ligne par article vendu), pas le total par jour.
2. **Créer le compte gérant** sur SmartCaisse (ou se connecter avec le compte admin du client).
3. **Menu « Importer la caisse »** → déposer le fichier.
4. **Vérifier les colonnes reconnues** (coche verte = reconnue automatiquement). Corriger si besoin avec les listes.
5. **Lire l'aperçu** : nombre de tickets, période, chiffre d'affaires, produits, serveurs, lignes ignorées. Comparer le chiffre d'affaires d'un mois avec ce que le gérant connaît.
6. **Importer.** Compter environ 1 minute pour 50 000 tickets en ligne (9 s en local).
7. **Renseigner le coût** des 10 produits les plus vendus dans *Produits* (le tableau de bord affiche « coût à renseigner » tant que le coût vaut 0).
8. Ouvrir le **tableau de bord**.

Ensuite, chaque semaine : réimporter le dernier export. Les tickets déjà présents sont ignorés (clé « jour + n° de ticket »), on peut donc exporter des périodes qui se chevauchent sans risque.

## Ce que l'assistant d'import sait lire

| Situation | Géré |
|---|---|
| Excel `.xlsx`, `.xls`, `.ods`, CSV `;` `,` tabulation | oui (Excel lu dans un *worker*, la page reste fluide) |
| Lignes de titre avant l'en-tête (« Journal des ventes du… ») | oui, l'en-tête est cherché dans les 15 premières lignes |
| Noms de colonnes en français, anglais, arabe, derja latine (`N° Ticket`, `Désignation`, `Qté`, `P.U`, `السعر`, `الكمية`…) | oui |
| Dates `JJ/MM/AAAA`, `AAAA-MM-JJ`, `MM/JJ/AAAA` (détecté), dates Excel, date + heure dans une seule colonne | oui |
| Montants `3,500 DT`, `3.500`, `1 234,50 €`, chiffres arabes | oui |
| Prix unitaire absent mais montant de ligne présent | prix = montant ÷ quantité |
| Pas de n° de ticket | lignes de la même minute (et du même serveur) = un ticket |
| Pas d'heure | midi par défaut (l'heure de pointe ne sera pas fiable) |
| Statut « Annulé », « Cancelled », « ملغى » | commande annulée (utile pour l'alerte annulations) |
| Retours, quantités négatives, lignes « Total » | ignorés et comptés dans l'aperçu |
| Plusieurs points de vente dans un fichier | choix du point de vente à importer |
| Encodage Windows (vieux logiciels) | oui (UTF-8 sinon Windows-1252) |

Les produits absents du menu sont créés avec le prix médian vu dans l'export et une catégorie devinée d'après leur nom ou la famille de la caisse (modifiable). Les serveurs nommés dans l'export sont créés dans *Personnel* avec un mot de passe aléatoire (ils n'ont pas accès tant que le gérant ne le leur donne pas).

Un import se défait d'un clic (*Imports précédents → Annuler*) : ses commandes sont supprimées, les produits créés restent au menu.

## Données de test

L'option **« Historique ancien : décaler les dates pour finir hier »** apparaît quand le fichier s'arrête depuis plus de 30 jours. Elle sert aux tests et démonstrations avec des jeux publics ; ne pas l'utiliser pour un vrai client.

| Fichier testé | Lignes | Tickets | Aperçu | Import (local) | Résultat |
|---|---|---|---|---|---|
| Faux export tunisien `.xlsx` (titre, `N° Ticket`, `P.U`, `Caissier`, `Etat`), 14 mois | 117 320 | 69 889 | 4,6 s | 9 s | toutes les colonnes reconnues ; l'IA retrouve le serveur qui annule 15 % |
| Même export en CSV `;` avec `3,500 DT` | 117 320 | 69 889 | 1,6 s | 9 s | identique ; réimport : 0 importé, 69 889 ignorés |
| French Bakery (Kaggle, CSV réel) | 234 005 | 135 686 | 2,6 s | 21 s | 1 300 retours ignorés ; modèle IA retenu (23,7 % d'erreur contre 64 % pour la règle) |
| Maven Coffee Shop (`.xlsx` réel, 3 boutiques) | 149 116 | 149 116 | ~9 s | — | colonnes reconnues dont `store_location` → choix de la boutique |

## Côté technique

- `frontend/src/features/import/tillParser.js` : lecture et reconnaissance (fonctions pures, `npm test`).
- `frontend/src/features/import/readFile.worker.js` : lecture du fichier (SheetJS pour Excel) hors du fil principal.
- `frontend/src/pages/ImportPage.jsx` : l'assistant en 3 étapes.
- `backend/controllers/importController.js` : `POST /api/import/orders` (paquets de 1 000 tickets, admin), `GET /api/import/batches`, `DELETE /api/import/batches/:batch`.
- `Order.importKey` (index unique partiel) empêche les doublons ; `Order.importBatch` permet l'annulation.

Prochaine étape : synchronisation automatique (dossier partagé ou API de la caisse) pour ne plus réimporter à la main.
