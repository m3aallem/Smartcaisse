# Le calendrier tunisien

**Résultat :** le modèle de prévision connaît désormais les jours qui font varier les ventes d'un café tunisien : fêtes nationales, veilles de fête, Ramadan (jour par jour), Aïd el-Fitr et Aïd el-Adha, Nouvel An de l'Hégire, Mouled, vacances scolaires, saison touristique et fin de mois. Les dates religieuses officielles annoncées en Tunisie remplacent le calcul astronomique ; 8 tests automatiques vérifient les dates connues.

Fichier : [`smartcaisse_ai/calendar.py`](../smartcaisse_ai/calendar.py). Export lisible : [`reports/calendrier_tunisie_2026_2027.csv`](../reports/calendrier_tunisie_2026_2027.csv).

---

## 1. Pourquoi c'est important pour un café

Un modèle ne peut pas deviner qu'un jour est particulier : il faut le lui dire. Sans calendrier, le premier jour de l'Aïd ressemble à un mercredi ordinaire, et la prévision est fausse au moment où l'erreur coûte le plus cher (stock, personnel). Le Ramadan est encore plus marquant : l'activité d'un café tunisien se déplace vers la soirée après la rupture du jeûne.

Le calendrier ne dit **pas** au modèle dans quel sens ces jours changent les ventes : il les signale seulement. C'est le modèle qui apprend l'effet réel de chaque événement à partir de l'historique de chaque client. Un café de plage et un café de quartier réagiront différemment, et c'est voulu.

## 2. Les variables

| Variable | Valeurs | Sens |
| --- | --- | --- |
| `holiday` | 0 / 1 | Jour férié (national ou religieux) |
| `holiday_eve` | 0 / 1 | Veille d'un jour férié (les sorties du soir augmentent souvent) |
| `is_ramadan` | 0 / 1 | Jour du mois de Ramadan |
| `ramadan_day` | 0 à 30 | Numéro du jour de Ramadan (le début et les derniers jours ne se ressemblent pas) |
| `eid_fitr_day` | 0 à 3 | Jour 1, 2 ou 3 de l'Aïd el-Fitr |
| `eid_adha_day` | 0 à 3 | Jour 1, 2 ou 3 de l'Aïd el-Adha |
| `school_holiday` | 0 / 1 | Vacances scolaires (primaire, collège, lycée) |
| `tourist_season` | 0, 1, 2 | Saison basse, moyenne ou haute (zone de Sousse) |
| `days_to_month_end` | 0 à 30 | Jours avant la fin du mois (effet possible des salaires) |

La table du pays `US`, utilisée pour le jeu de test new-yorkais, a **les mêmes colonnes dans le même ordre** : seuls les jours fériés y sont remplis, les autres valent 0. Le modèle n'a donc pas besoin de savoir de quel pays viennent les données.

## 3. Comment les dates sont obtenues

### Fêtes nationales (date fixe)

| Date | Fête |
| --- | --- |
| 1er janvier | Jour de l'An |
| 20 mars | Fête de l'Indépendance |
| 9 avril | Journée des Martyrs |
| 1er mai | Fête du Travail |
| 25 juillet | Fête de la République |
| 13 août | Fête de la Femme |
| 15 octobre | Fête de l'Évacuation |
| 17 décembre | Fête de la Révolution |

Liste fixée par le décret présidentiel n° 2021-223 du 7 décembre 2021, qui a placé la fête de la Révolution le 17 décembre : le 14 janvier n'est plus férié.

### Fêtes religieuses (calendrier lunaire)

Ces fêtes avancent d'environ 11 jours chaque année. La méthode se fait en deux étapes.

1. **Le calcul.** La bibliothèque `hijridate` convertit les dates de l'Hégire avec le calendrier **Umm al-Qura**. On obtient une date pour n'importe quelle année, même future :
   - 1er Ramadan ;
   - 1er Chawwal (Aïd el-Fitr) ;
   - 10 Dhou al-Hijja (Aïd el-Adha) ;
   - 1er Mouharram (Nouvel An de l'Hégire) ;
   - 12 Rabi' al-Awal (Mouled).
2. **Les dates officielles.** En Tunisie, seul le **Mufti de la République** fixe officiellement le début des mois lunaires, après l'observation du croissant de lune. Quand une date est annoncée, elle est ajoutée dans `TN_OFFICIAL` et **remplace le calcul**.

Le calcul ne suffit pas seul, comme le montrent les dates de 2025 et 2026 :

| Événement | Calcul Umm al-Qura | Date officielle en Tunisie |
| --- | --- | --- |
| Aïd el-Fitr 2025 | 30 mars | **31 mars** ([annonce du Mufti](https://www.tunisienumerique.com/tunisie-lundi-est-officiellement-le-premier-jour-de-laid-al-fitr/)) |
| 1er jour du Ramadan 2026 | 18 février | **19 février** (le 19 mars était le 29e jour) |
| Aïd el-Fitr 2026 | 20 mars | 20 mars ([annonce du Mufti](https://kapitalis.com/tunisie/2026/03/14/tunisie-le-20-mars-jour-de-laid-el-fitr/)) |
| Aïd el-Adha 2026 | 27 mai | 27 mai ([annonce du Mufti](https://businessnews.com.tn/2026/05/16/aid-el-kebir-le-mufti-de-la-republique-annonce-officiellement-la-date-du-27-mai/1401922/)) |

Un jour d'écart sur l'Aïd, c'est une prévision complètement fausse pour deux jours. Le calcul sert donc de **valeur par défaut**, et la date officielle de **correction**.

La fin du Ramadan se déduit : le dernier jour du Ramadan est la veille de l'Aïd el-Fitr, ce qui donne automatiquement 29 ou 30 jours.

### Vacances scolaires
Seules les périodes **confirmées** par le ministère de l'Éducation sont saisies : mi-trimestre et hiver 2025-2026, été 2026 (fin d'année le 30 juin, rentrée le 15 septembre 2026), mi-trimestre et hiver 2026-2027 ([calendrier 2026-2027](https://businessnews.com.tn/2026/08/31/education-le-calendrier-scolaire-2026-2027-devoile/1416283/)). Les vacances de printemps et les congés de l'Aïd 2027 seront ajoutés quand ils seront publiés.

### Saison touristique
Une grille par mois pour la zone de Sousse : basse de novembre à mars, moyenne en avril, mai et octobre, haute de juin à septembre. **C'est une hypothèse de départ**, pas une donnée officielle. Le modèle apprend l'effet réel à partir des ventes ; la grille sera ajustée avec les données des clients, et pourra différer par ville (Djerba, Hammamet, Tunis).

## 4. Les tests (`tests/test_calendar.py`)

Lancer `pytest` dans le dossier `ai/`. Les tests vérifient :
- les fêtes nationales 2026, et que le 14 janvier n'est plus férié ;
- que la date officielle remplace le calcul : Aïd 2025 le 31 mars, et 30e jour de Ramadan le 30 mars ;
- le Ramadan 2026 : du 19 février au 19 mars (29e jour), Aïd le 20 mars, Aïd el-Adha le 27 mai ;
- qu'une année sans annonce officielle (2027) utilise le calcul ;
- les veilles de fête, les vacances, la saison et la fin du mois ;
- que les deux pays produisent exactement les mêmes colonnes, dans le même ordre.

Un second test (`tests/test_forecast.py`) vérifie l'absence de **fuite du futur**. On modifie toutes les ventes après le jour de coupure, et les variables du modèle doivent rester identiques. Le calendrier peut être utilisé pour le jour prévu parce qu'il est **connu à l'avance**, contrairement aux ventes.

## 5. Effet sur les résultats de la phase 1

Sur le jeu de test new-yorkais, le calendrier ne change presque rien (8,85 % → 8,84 %). C'est attendu : ces cafés n'ont ni Ramadan ni saison touristique. Son vrai test viendra avec des données tunisiennes.

**Un piège évité.** En ajoutant `days_to_month_end`, l'erreur du modèle « contrôle » est passée de 12,9 % à 10,4 %. Ce n'était pas un progrès : cette nouvelle variable redonnait au modèle le cycle mensuel artificiel du jeu de données, que le contrôle devait justement retirer. Le contrôle retire maintenant toutes les variables de position dans le mois, et revient à 12,8 %. Leçon : quand une variable « miracle » apparaît, il faut vérifier ce qu'elle apprend vraiment.

## 6. Maintenance : à faire chaque année

1. Après chaque annonce du Mufti : ajouter la date dans `TN_OFFICIAL` (Ramadan, Aïd el-Fitr, Aïd el-Adha, Nouvel An de l'Hégire, Mouled).
2. À la publication du calendrier scolaire : compléter `TN_SCHOOL_HOLIDAYS`.
3. Ajouter un test pour chaque nouvelle date officielle.
4. Régénérer l'export : `python scripts/export_tunisia_calendar.py 2026 2027`.

**Plus tard :** les grands matchs de football, les festivals locaux et les jours de marché pourront être ajoutés de la même façon, comme de nouvelles colonnes.

## 7. Questions probables

**Pourquoi ne pas simplement utiliser une bibliothèque de jours fériés ?** Les bibliothèques génériques calculent les fêtes religieuses sans tenir compte de l'annonce officielle tunisienne, et ne connaissent ni le Ramadan jour par jour, ni les vacances scolaires, ni la saison touristique.

**Pourquoi le numéro du jour de Ramadan plutôt qu'un simple « oui / non » ?** Le comportement change pendant le mois : la première semaine, les dernières nuits et la veille de l'Aïd ne se ressemblent pas. Avec le numéro, le modèle peut apprendre ces différences.

**Pourquoi le calendrier n'est-il pas une fuite du futur ?** Une fuite, c'est utiliser une information qu'on n'aurait pas eue au moment de prévoir. Les jours fériés et le Ramadan sont connus des semaines à l'avance ; seule l'Aïd peut bouger d'un jour, et le modèle sera ré-entraîné après l'annonce officielle.
