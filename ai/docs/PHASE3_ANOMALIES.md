# Phase 3 : détection d'anomalies

**Résultat :** les alertes du tableau de bord ne reposent plus sur des seuils fixes, mais sur des tests statistiques qui comparent ce qui se passe à la normale de chaque café. Sur 40 cafés simulés sans anomalie : **0 fausse alerte**. Sur des anomalies plantées : un serveur qui annule 15 % de ses commandes (contre 3 %) est détecté **20 fois sur 20**, une journée à 30 % des ventes **20 fois sur 20**, et une rupture de stock **20 fois sur 20**. Sur les données de démonstration, les trois anomalies volontaires sont détectées.

Fichiers : [`smartcaisse_ai/anomalies.py`](../smartcaisse_ai/anomalies.py), route `POST /anomalies` du service IA, fonction `fetchAiAnomalies` dans `backend/controllers/statsController.js`.

---

## 1. Pourquoi abandonner les seuils fixes

L'ancienne alerte disait : « plus de 15 % d'annulations sur 7 jours, avec au moins 5 commandes ». Trois défauts :

1. **Le même seuil pour tous les cafés.** 15 % peut être normal ici et alarmant ailleurs.
2. **Aucune prise en compte du hasard.** Avec 6 commandes, une seule annulation fait 17 % : fausse alerte.
3. **L'effet de bord.** Exemple réel sur les données de démonstration : Sami a annulé **11 commandes sur 74 (14,9 %)** pendant que sa collègue en annulait 1 sur 70 (1,4 %). Il annule 10 fois plus, mais l'ancienne règle ne dit rien, à 0,1 point près. Le test statistique le signale avec une probabilité de hasard inférieure à 1 sur 1000.

## 2. Le principe commun : la p-valeur

Chaque détecteur pose la même question : **si rien d'anormal ne se passait, quelle serait la probabilité d'observer un écart au moins aussi grand ?** C'est la **p-valeur**.

- On alerte si elle est **inférieure à 1 %** **et** si l'écart est assez grand pour compter en pratique. Un écart statistiquement réel mais minuscule n'intéresse pas un gérant.
- **Correction de Bonferroni.** Tester 10 produits à la fois multiplie les chances qu'un seul paraisse anormal par pur hasard. La p-valeur est donc multipliée par le nombre de tests.

## 3. Les trois détecteurs

### Annulations par serveur (test exact de Fisher)
On compare un serveur au reste de l'équipe sur 14 jours, avec un tableau 2 × 2 : ce serveur ou les autres, commandes annulées ou payées.

| Condition d'alerte | Valeur |
| --- | --- |
| Commandes minimales du serveur | 10 |
| p-valeur après correction | < 1 % |
| Taux du serveur | ≥ 1,5 fois celui de l'équipe |

**Erreur corrigée en cours de route.** La première version utilisait un test binomial, qui traite le taux de l'équipe comme connu exactement. Or il est lui aussi mesuré sur un échantillon. Résultat : une fausse alerte sur 5 cafés simulés sans anomalie (une serveuse à 7 % contre 3 %, alors que les deux avaient le même vrai taux). Le test de Fisher tient compte de l'incertitude des deux groupes : 0 fausse alerte sur 40 cafés.

### Journées inhabituelles (score robuste sur échelle logarithmique)
1. La valeur attendue d'un jour est la **médiane des 4 mêmes jours de la semaine** précédents (la médiane n'est pas faussée par un jour exceptionnel).
2. L'écart est mesuré par **log((réel + 1) / (attendu + 1))**.
3. Le **score** est cet écart divisé par la dispersion habituelle des écarts du café, mesurée par la **MAD** (écart absolu médian, ×1,4826 pour être comparable à un écart-type), sur les jours antérieurs aux 14 derniers.
4. On alerte si le score dépasse **3,5** en valeur absolue : en dessous pour une journée effondrée, au-dessus pour une journée exceptionnelle (signalée en information).

**Pourquoi un logarithme ? Deuxième erreur corrigée.** La première version mesurait l'écart en pourcentage. Or une baisse ne peut pas dépasser −100 %, alors qu'une hausse n'a pas de limite. Sur la démo, où les ventes varient de ±26 % d'un jour à l'autre, une journée à −86 % obtenait un score de −3,27, sous le seuil, et même une journée fermée l'aurait à peine franchi. En logarithme, diviser par 2 et multiplier par 2 sont symétriques : la même journée obtient un score d'environ −6. Un test de non-régression vérifie ce cas sur un petit café très variable (8 jours détectés sur 10, 0 fausse alerte).

**Pourquoi la MAD et pas l'écart-type ?** Une seule journée exceptionnelle dans l'historique gonflerait l'écart-type et rendrait le détecteur aveugle. La MAD n'est presque pas affectée par les valeurs extrêmes.

### Produits en chute (test de Poisson)
Le rythme de vente habituel d'un produit est calculé sur les 6 semaines précédant les 14 derniers jours, ce qui donne le nombre de ventes attendu sur 14 jours. On le compare au nombre observé.

| Condition d'alerte | Valeur |
| --- | --- |
| Ventes attendues minimales | 10 (en dessous, trop peu de données) |
| Baisse | Plus de 40 % |
| p-valeur après correction | < 1 % |

La loi de Poisson décrit le nombre d'événements rares et indépendants sur une période, comme les ventes d'un produit.

## 4. Intégration

```
API Express (statsController.js)
   │  commandes des 120 derniers jours (payées ET annulées), jusqu'à hier,
   │  heures converties à l'heure de Tunis
   │  POST /anomalies   (cache 1 h, délai maximal, clé secrète)
   ▼
Service IA (anomalies.py) : 3 détecteurs → alertes triées par gravité
```

- **120 jours d'historique.** Le détecteur de journées a besoin de 4 semaines pour calculer la normale de chaque jour, puis d'au moins 3 semaines pour connaître les variations habituelles du café, en plus des 14 jours examinés : 63 jours au minimum. **Troisième erreur trouvée en test** : avec 60 jours, le détecteur restait silencieux, faute d'historique suffisant.
- **Heure de Tunis.** Les dates sont envoyées en heure locale, sans fuseau. Une commande à 0h30 appartient ainsi à la bonne journée.
- **Clé du cache** : nombre de commandes, dernier jour, et date de la dernière modification. Une annulation modifie la commande, donc l'analyse est recalculée.
- **Ce qui reste en règles métier** (toujours actives) : avis négatifs de la semaine, activité faible du jour en cours (à partir de 15 h), produit vendu à perte, produit jamais vendu. Ce ne sont pas des anomalies statistiques, mais des faits à signaler.
- **Repli** : si le service IA ne répond pas, l'ancienne règle des annulations à 15 % reprend, avec ses défauts décrits plus haut.
- **Affichage** : les alertes issues du service IA portent un petit badge « IA » dans la frise du tableau de bord.

## 5. Données de démonstration

`seed.js` contient trois anomalies volontaires, pour vérifier qu'elles sont trouvées :

| Anomalie | Détectée |
| --- | --- |
| Sami annule environ 20 % de ses commandes | Oui : 39 sur 174 en 14 jours, contre 1 % pour l'équipe |
| Il y a 6 jours, une journée à 30 % des ventes | Oui : 46 DT au lieu d'environ 323 DT (−86 %) |
| La citronnade ne se vend plus depuis 9 jours | Oui : 49 vendues au lieu d'environ 122 (−60 %) |

## 6. Tests

| Test | Vérifie |
| --- | --- |
| `test_donnees_normales_aucune_alerte` | Aucune alerte sur des données normales |
| `test_serveur_qui_annule_beaucoup` | Le serveur à 20 % est signalé, et lui seul |
| `test_pas_d_alerte_sur_un_petit_nombre` | 2 annulations sur 6 commandes : pas d'alerte |
| `test_journee_effondree` | Une journée à 30 % est détectée |
| `test_journee_effondree_dans_un_cafe_tres_variable` | Non-régression de l'échelle logarithmique |
| `test_produit_en_rupture` | La rupture d'un produit est détectée, et seulement celle-là |
| `test_route_anomalies` | Format de la réponse |

Mesures de fiabilité sur données simulées :

| Situation | Résultat |
| --- | --- |
| 40 cafés sans anomalie | 0 fausse alerte |
| Serveur à 15 % (contre 3 %) | Détecté 20 fois sur 20 |
| Journée à 30 % des ventes | Détectée 20 fois sur 20 |
| Rupture de stock d'un produit | Détectée 20 fois sur 20 |
| Petit café très variable : journée effondrée | Détectée 8 fois sur 10, 0 fausse alerte |

Au total, 31 tests Python et 37 vérifications de l'API Express réussis.

## 7. Limites

- **Données simulées.** Les taux de détection sont mesurés sur des données construites pour l'occasion. De vrais cafés auront des comportements plus complexes : fêtes, météo, événements. Le calendrier tunisien n'est pas encore utilisé par le détecteur de journées : un jour d'Aïd pourrait être signalé comme inhabituel. C'est la prochaine amélioration.
- **Détection, pas explication.** Le système dit « cette journée est anormale », pas « il y a eu une panne ». L'agent IA (phase 4) pourra croiser les informations pour proposer des explications.
- **Pas de détection de fraude fine** (remises abusives, ouverture du tiroir sans vente) : ces données n'existent pas encore dans SmartCaisse.

## 8. Questions probables

**Qu'est-ce qu'une p-valeur, simplement ?** La probabilité d'observer un écart au moins aussi grand si tout était normal. 0,001 signifie : dans un monde où Sami annulerait comme ses collègues, on ne verrait un tel nombre d'annulations qu'une fois sur mille.

**Pourquoi 1 % et pas 5 %, le seuil habituel des études ?** Le tableau de bord pose ces questions chaque jour, pour chaque serveur et chaque produit. À 5 %, les fausses alertes s'accumuleraient, et le gérant arrêterait de les lire. Une alerte doit être rare et fiable.

**Est-ce de l'intelligence artificielle ?** C'est de la détection d'anomalies statistique, une branche de l'apprentissage automatique : la normale n'est pas écrite à la main, elle est apprise sur l'historique de chaque café, et le système quantifie sa confiance. Ce n'est pas un réseau de neurones, et c'est voulu : chaque alerte est explicable par un chiffre.
