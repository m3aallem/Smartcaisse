# Pilote : 2 à 3 cafés à Sousse

**La question du pilote :** l'IA de SmartCaisse aide-t-elle réellement un café tunisien ?
On répond avec des chiffres mesurés dans le café, pas avec une impression.

Ce que les tests sur données simulées et sur la boulangerie française ne peuvent pas dire :
- un vrai gérant tunisien prévoit-il déjà bien sa journée « à l'œil » ? (si oui, la prévision n'apporte rien) ;
- les alertes lui apprennent-elles quelque chose qu'il ne savait pas ?
- les serveurs proposent-ils les suggestions de la caisse, et les clients les acceptent-ils ?

---

## 1. Choix des cafés

| Critère | Pourquoi |
|---|---|
| Une caisse qui sait **exporter** les ventes (CSV / Excel), avec n° de ticket | On garde leur caisse (« Gardez votre caisse ») ; l'historique sert à entraîner l'IA dès le premier jour |
| **12 mois** d'historique (4 au strict minimum) | Mesuré sur la vraie boulangerie : la prévision ne gagne nettement que si le modèle a déjà vu la saison précédente (fin d'été : 18,7 % d'erreur contre 35,4 % ; 1re année : gain incertain). 12 mois couvrent un Ramadan et un été |
| Au moins **60 tickets par jour** | En dessous, les tests statistiques des alertes ont trop peu de données |
| Un gérant disponible **20 minutes par semaine** | La revue hebdomadaire est la mesure principale |
| Profils différents : un café de quartier, un café-restaurant, un café de la zone touristique (corniche) | Voir si l'IA aide partout ou seulement dans un type de café |

À éviter : un café d'un proche qui dira « c'est super » par politesse. Le gérant doit pouvoir dire « inutile ».

## 2. Déroulement (10 semaines)

| Semaine | Étape | Ce qu'on fait |
|---|---|---|
| 0 | Signature | Accord de pilote et de confidentialité (§5). Récupération de l'export de caisse |
| 0 | Import et rapport initial | `python scripts/run_real_data_benchmark.py --till export.csv --map colonnes.json --name cafe_1` : on mesure l'IA sur l'historique du café **avant** de lui montrer quoi que ce soit |
| 1-2 | Référence (« ligne de base ») | Chaque soir, le gérant note sa **prévision du lendemain** dans `journal_previsions.csv`, sans voir celle de SmartCaisse. On mesure son erreur habituelle |
| 3-10 | Mode ombre puis mode actif | SmartCaisse prévoit aussi. Semaines 3-4 : le gérant ne la voit pas (comparaison propre). Semaines 5-10 : il la voit et peut s'en servir |
| 3-10 | Revue hebdomadaire (20 min) | Avec le gérant : chaque alerte de la semaine est classée **utile / déjà sue / fausse** (`revue_alertes.csv`), et l'action prise est notée |
| 5-10 | Suggestions à la caisse | Les 3 meilleures paires apprises sur son historique sont affichées près de la caisse ; on compte combien de fois elles sont proposées et acceptées (`revue_suggestions.csv`) |
| 10 | Bilan | `python pilot/score_pilot.py pilot/cafe1/` + entretien : « paieriez-vous X DT/mois pour ça ? » |

L'export de caisse est refait **chaque semaine** (ou branché en direct si la caisse le permet) pour que les alertes portent sur la semaine écoulée.

## 3. Ce qu'on mesure, et ce qui compte comme un succès

Les seuils sont fixés **avant** le pilote, pour ne pas les ajuster après coup aux résultats.

| Mesure | Comment | Succès si |
|---|---|---|
| Erreur de prévision du CA du lendemain | WMAPE de SmartCaisse, du gérant et de la règle simple, sur les mêmes jours | SmartCaisse fait **au moins 20 % d'erreur en moins** que le gérant (ex. 15 % au lieu de 19 %) |
| Prévision par produit (viennoiseries, citrons, lait) | Écart en unités par jour sur les 10 produits les plus vendus | Écart inférieur à celui du gérant ; le gérant dit l'utiliser pour ses commandes |
| Alertes utiles | Part des alertes classées « utile » (le gérant ne le savait pas) | **Au moins 1 alerte utile par mois** |
| Fausses alertes | Part classée « fausse » | **Moins de 1 sur 4**. Au-delà, le gérant cesse de les lire |
| Suggestions à la caisse | Acceptées / proposées | **Au moins 15 %** d'acceptation |
| Valeur perçue | Question finale, prix réel proposé | Au moins 2 cafés sur 3 prêts à payer |

**Si un critère échoue, c'est un résultat**, pas un échec du pilote : on sait quoi corriger ou quoi retirer de l'offre.

## 4. Déjà mesuré avant le pilote

- **Données simulées** (200 cafés jamais vus) : voir `PHASE3_ANOMALIES.md`.
- **Données réelles d'une boulangerie française** (Kaggle « French Bakery Daily Sales ») : voir
  `DONNEES_REELLES.md`. Ce test a déjà corrigé un défaut qui aurait rendu le pilote inutilisable : au début de
  l'été (et, en Tunisie, pendant le Ramadan), les alertes signalaient chaque journée et chaque produit un par un.
  Sur 100 cafés simulés à -40 % pendant 2 semaines : **1 067 alertes avant la correction, une douzaine après**,
  plus une seule alerte « changement de rythme » qui cite le Ramadan.
- **Résultats sur le vrai fichier** (`DONNEES_REELLES.md`) : prévision 18,7 % d'erreur contre 35,4 % pour la règle
  en fin d'été (gain modeste en période calme) ; 15 suggestions de caisse sur 15 tiennent dans le temps ; alertes
  ramenées de 125 à 58 en 21 mois (jours fériés, fermetures et répétitions retirés). Le test a aussi révélé que
  le service en ligne n'utilisait qu'un an d'historique (180 jours envoyés par le backend) : corrigé à 2 ans.

## 5. Données personnelles et accord avec le café

Cadre tunisien : **loi organique n° 2004-63 du 27 juillet 2004** sur la protection des données à caractère personnel,
contrôlée par l'**INPDP** (Instance nationale de protection des données personnelles). À faire valider par un juriste
avant la signature ; points à vérifier : déclaration préalable du traitement à l'INPDP, et information des employés.

Ce qu'on reçoit et comment on le protège :

| Donnée | Personnelle ? | Traitement |
|---|---|---|
| Tickets : date, heure, articles, prix | Non (aucun client identifié) | Utilisée telle quelle |
| Nom du serveur / caissier | **Oui** (employé) | Remplacé par un pseudonyme (« Serveur A ») avant analyse si le gérant ne veut pas de suivi nominatif ; les employés sont informés |
| Carte de fidélité, téléphone, nom de client | **Oui** | **Non demandé.** S'il est dans l'export, la colonne est supprimée à la réception |
| Chiffre d'affaires du café | Non personnelle, mais **confidentielle** | Jamais publiée ; aucun chiffre d'un café montré à un autre |

Clauses de l'accord de pilote (modèle à adapter) :
1. **Objet** : tester gratuitement SmartCaisse pendant 10 semaines ; aucune obligation d'achat.
2. **Données** : le café fournit ses exports de caisse ; SmartCaisse ne s'en sert que pour le pilote et
   l'amélioration de ses modèles.
3. **Confidentialité** : données stockées hors de GitHub (dossiers ignorés par git : `ai/pilot/cafe*/`,
   `ai/data/pilots/`), accès limité à l'équipe ; aucun chiffre publié sans accord écrit ; résultats publiés
   seulement de façon anonyme (« café de quartier, Sousse »).
4. **Durée de conservation** : suppression des données brutes 6 mois après la fin du pilote, sauf accord pour la suite.
5. **Fin** : le café peut arrêter à tout moment et demander la suppression de ses données.
6. **Contrepartie** : 6 mois d'abonnement offerts si le café continue après le pilote.

## 6. Matériel et fichiers

| Fichier | Rôle |
|---|---|
| `pilot/colonnes_exemple.json` | Correspondance entre les colonnes de l'export de **leur** caisse et le format SmartCaisse |
| `pilot/journal_previsions.csv` | Chaque jour : réel, estimation du gérant, SmartCaisse, règle simple |
| `pilot/revue_alertes.csv` | Chaque alerte : utile / deja_su / fausse, action prise ; pour une alerte produit, préciser en commentaire « rupture », « retiré volontairement » ou « autre » |
| `pilot/revue_suggestions.csv` | Suggestions proposées et acceptées par semaine |
| `pilot/score_pilot.py` | Bilan chiffré à partir des trois fichiers |
| `scripts/run_real_data_benchmark.py --till ...` | Rapport sur l'historique du café (prévision, paniers, alertes) |

Pour chaque café : copier ces modèles dans `pilot/cafe1/` (dossier ignoré par git) et les remplir.

Format accepté pour l'export de caisse (`load_till_csv`) : CSV avec séparateur `,` ou `;`, dates au format
JJ/MM/AAAA, montants « 3,500 » ou « 3.5 DT ». Colonnes obligatoires : date, n° de ticket, article, quantité,
prix unitaire. Facultatives : heure, catégorie, serveur, statut (payé / annulé).
