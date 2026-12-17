# Images versionnées et retour arrière

## Référence opérationnelle — 18 décembre 2026

L'utilisateur confirme **0.19.1** en production sur OVH : `ghcr.io/throlan/lapinou-dish@sha256:855921432b04a408a8b05387ce0efaa89316e814bd0b048d9978f3b4c497225f`. La base PostgreSQL 18.7 et les images sont sauvegardées ensemble via Duplicati/OneDrive, en plus de la sauvegarde intégrale du VPS. Voir [OVH](OVH.md) pour la restauration isolée et les contrôles. Les digests des versions antérieures ci-dessous sont historiques ; ne pas rétrograder le schéma ou restaurer une vieille base sans plan et validation utilisateur.

## Portionnement par ingrédient — travail en cours

Les tags publics `0.18.17` et `v0.18.17` correspondent à `ghcr.io/throlan/lapinou-dish@sha256:93340dca151ddf707f9c96886311f3abac6c3c66ba072e8a3f111eb263931b2c`. Le premier lot local décrit dans le [journal du portionnement](SESSION-2026-12-11-nutrition.md) ne comporte aucune migration. Le retour applicatif utilise ce digest. Pour un futur lot avec migration, vérifier la compatibilité des données avant tout retour d’image et restaurer, si nécessaire, la sauvegarde de la base réalisée avant migration.

L’intégration locale ajoute `20261211_food_portion_rules.sql` et `20261211_recipe_portion_rules.sql`. Les valeurs par défaut sont vides. Les compositions adaptées utilisent les tables existantes des recettes, menus et stocks. Un retour à la 0.18.17 laisse les deux colonnes en base et continue de lire les compositions déjà planifiées. Les règles et l’aperçu ne sont accessibles qu’avec l’image de la refonte. La colonne générée par `20261211_recipe_portioning_mode.sql` classe les modes sans changer les données d’origine et peut rester en base lors du retour applicatif.

## Objectif explicite — 0.17.3

Aucune migration. L’objectif est stocké dans les réglages existants du profil ; une ancienne image peut l’ignorer et inférer à nouveau l’objectif depuis le poids et le rythme. Un retour d’image ne restaure pas les anciennes cibles. Historiques et menus conservés ; aucun digest historique modifié.


## Capacités et repères — 0.17.2

Colonne facultative additive sur people ; les anciennes images l’ignorent et reprennent leurs anciens plafonds. Le changement du modèle nutritionnel peut créer de nouvelles révisions de cibles pour les profils en mode automatique ; une ancienne image ne restaure pas les anciennes cibles et peut recalculer selon son propre modèle. Les quantités des menus et stocks ne sont pas réécrites. Aucun tag ni digest historique modifié.


## Suivi automatique — 0.17.0

Quatre tables additives, aucune suppression ni réécriture de menus/stocks. Une image 0.16.1 ignore ces tables mais continue de lire les dernières cibles calculées dans person_nutrition_goals ; elle ne continue pas le suivi automatique. Un retour d’image ne restaure pas les anciennes cibles : les révisions restent en base. Ne supprimer ni tables ni données pour revenir à une image antérieure. Les numéros et digests historiques de docker/rollback-images.json restent inchangés.


## Questionnaire et macronutriments — 0.16.0

Migration additive : colonnes de repères lipides/glucides/fibres et questionnaire privé sur les cibles datées. Les images antérieures ignorent ces champs ; elles ne les effacent pas mais peuvent créer de nouvelles cibles sans les reprendre. Une ancienne image peut rétablir le bouton de report du maintien sans parcours guidé. Un changement d’image ne restaure pas les cibles ou données modifiées ; restauration exacte depuis sauvegarde compatible par l’utilisateur uniquement. Aucun digest historique n’est modifié.

## Cibles nutritionnelles — 0.15.0

Migration additive : person_nutrition_goals et vue effective_energy_history. Les données de profil, menus et stocks historiques restent conservées. Une image antérieure ignore les nouvelles cibles et peut donc employer les anciennes valeurs kcal/protéines. Revenir à une image antérieure ne restaure pas une cible ; une restauration exacte exige une sauvegarde compatible antérieure. Ne pas supprimer manuellement les tables ou colonnes. Les digests historiques sont inchangés ; déploiement et restauration par l’utilisateur uniquement.

## Évolution des profils — 0.14.0

PR [#207](https://github.com/throlan/Lapinou-Dish/pull/207), fusion `c4930d88fdf74243151764f34db9b0e07aa351e3`, [publication réussie](https://github.com/throlan/Lapinou-Dish/actions/runs/44273020997). Les tags `0.14.0` et `v0.14.0` pointent vers `sha256:a8b755127d209c792b1b08ba51a928d7faef844aa3cc9fded171818a45914d4d`. Les digests des tags `0.13.1`/`v0.13.1` et `0.3.32`/`v0.3.32` ont été revérifiés après publication et sont inchangés.

La migration additive conserve les profils, relevés, cibles kcal/protéines, menus, quantités manuelles, stocks et historiques 0.13.1. Une image 0.13.1 ignore les objectifs de poids et les révisions supplémentaires ; ses anciennes lectures de profil à date identique ne garantissent pas la dernière révision. Pour retrouver exactement l’état 0.13.1, restaurer une sauvegarde de base antérieure à la migration. Ne supprimer aucune colonne ou table à la main. Le changement d’image seul ne restaure aucune donnée. La 0.13.1 reste la référence de production jusqu’à validation de la nouvelle livraison par l’utilisateur.

## Référence de production — 0.13.1

La version validée en production est **0.13.1** : `ghcr.io/throlan/lapinou-dish:0.13.1` et `:v0.13.1`, digest commun `sha256:4273fb32f8bfdcec16b67936e59b744f31a140e1660f556c5a2c07d704b89e45`. PR #205, fusion `99eb6d290aedcf022e25dafd16eb4ef1f4dffdb6`, [publication réussie](https://github.com/throlan/Lapinou-Dish/actions/runs/43776135088). La 0.13.1 n’ajoute aucune migration à la 0.13.0. Les références des sections suivantes sont historiques ; leurs digests ne doivent jamais être réécrits.

La **0.3.32** reste une image historique disponible au digest `sha256:defb5b021e29975bbc6ab96576d791d54e3ca622a690082ed33341c6d87301ea`. Son image précède les comptes et l’isolation multi-foyers : ne pas l’exécuter sur une base issue des versions actuelles sans restaurer une sauvegarde compatible antérieure et vérifier les migrations. Un retour d’image, quelle que soit la version, ne restaure ni la base, ni les photos, ni les stocks ou menus modifiés depuis. Sauvegarde, déploiement et restauration restent exclusivement à la charge de l’utilisateur ; aucun accès de l’agent à Unraid ou Nginx.

## Retour depuis la 0.13.0

Aucune migration. Revenir à 0.12.1 rétablit les anciens champs de fiche et les blocages de pincées ; les mesures explicitement enregistrées restent conservées. Les valeurs calculées non saisies restent dérivées de leur référence, sans créer de mesures persistantes supplémentaires. Les anciens calculs de volume peuvent choisir une autre référence si plusieurs mesures enregistrées se contredisent : vérifier ces fiches. Aucun retour d’image ne restaure des valeurs de catalogue ou de stock déjà modifiées. Référence 0.3.32 conservée ; restauration par l’utilisateur.

## Retour depuis la 0.12.0

Aucune migration. Revenir à la 0.11.3 retire les nouveaux contrôles d’aperçu et d’actualisation ; les repas explicitement basculés vers une recette récente restent sur cette recette avec les quantités confirmées. Changer d’image ne restaure pas leurs anciennes quantités. Les anciennes recettes et les lots produits sont conservés. Référence 0.3.32 inchangée ; déploiement/restauration par l’utilisateur.


## Copies de planning — 0.11.0

La table planning_operations est additive. Revenir à l’image 0.10.0 conserve les repas déjà ajoutés et leurs quantités ; les nouveaux contrôles et le rejeu des nouvelles opérations ne sont plus exposés. Ne pas supprimer la table ni réenvoyer depuis l’ancienne interface une opération dont le résultat était incertain. La référence 0.3.32 reste figée et la règle de conservation GHCR reste inchangée. Déploiement et restauration par l’utilisateur uniquement.


## Ciblage d’une production sur un repas — 0.10.0

Migration additive : planned_meal_id facultatif dans stock_lots. Les anciennes versions ignorent ce ciblage précis et peuvent réserver le lot à un autre repas du même jour en utilisant seulement sa plage de dates. Sauvegarder avant migration ; restaurer la sauvegarde antérieure pour retrouver exactement l’ancienne allocation. Aucun retrait manuel de colonne. Les précautions antérieures concernant les choix de recettes, les foyers et la référence 0.3.32 restent applicables.


## Recettes modulables — 0.9.0

Migration additive : groupes de choix, listes privées et instantanés de combinaisons. Sauvegarder avant migration. Revenir à 0.8.0 ignore les listes/groupes et peut afficher les instantanés internes comme des recettes ordinaires : l’ancienne interface ne connaît pas leur masquage. Les compositions matérialisées restent des recettes et les repas/lots gardent leurs références ; restaurer la sauvegarde antérieure pour revenir exactement au catalogue d’avant les choix. Ne pas supprimer les tables/colonnes manuellement. Les précautions relatives à la référence 0.3.32 et aux bases multi-foyers restent applicables.


## Éditeur modal — 0.8.0

Changement d’interface sans migration. Un retour à la 0.7.2 retrouve le formulaire sous la liste avec les mêmes données et réglages. Les protections des images et les précautions de retour aux versions antérieures restent applicables. Aucun déploiement effectué par l’agent.

## Avis facultatifs — 0.7.2

Migration additive : `recipes.rating_enabled`, booléen activé par défaut. Aucun avis existant n’est supprimé. Une image antérieure ignore ce choix et peut à nouveau afficher les recettes désactivées et accepter leurs votes ; réinstaller la 0.7.2 réapplique le choix conservé. Les sauvegardes de base restent distinctes des images.

## Notation historique — 0.7.1

Correctif serveur sans migration ni changement de données. Le retour à la 0.7.0 réintroduit le refus de notation de certaines recettes historiques ; les avis déjà enregistrés restent conservés. Les précautions de retour aux versions antérieures restent applicables.

## Catalogue de recettes — 0.7.0

Migration additive : identité du créateur facultative sur les recettes. Les fiches historiques restent sans créateur. Le retour à la 0.6.0 ignore cette colonne et rétablit les anciens droits de gestion, sans attribuer ni effacer les créateurs enregistrés. La référence 0.3.32 et ses précautions de restauration de base multi-foyers restent inchangées.


## Comptes individuels à partir de la 0.4.0

Avant migration, conserver une sauvegarde de la base pour revenir à la release fonctionnelle 0.3.32. La 0.3.32 ignore les comptes individuels et ne garantit pas l’isolation des foyers ajoutés en 0.4.0. Un retour d’image seul sur la base multi-foyers réexposerait les données au mot de passe collectif. Restaurer la sauvegarde de base antérieure pour retrouver le fonctionnement et les données de la référence stable.


## Release fonctionnelle de référence — 11 novembre 2026

La version 0.3.32 est conservée comme référence fonctionnelle à la demande de l’utilisateur. Source figée au commit `bab03e3532c923c09da327f70b65b5fcb8fdc7ee`, tag Git `v0.3.32`, release GitHub `https://github.com/throlan/Lapinou-Dish/releases/tag/v0.3.32`. Les futurs développements partent de branches dédiées et utilisent un nouveau numéro applicatif dès qu’ils changent le fonctionnement.

Image de référence `ghcr.io/throlan/lapinou-dish:0.3.32`. Référence exacte `ghcr.io/throlan/lapinou-dish@sha256:defb5b021e29975bbc6ab96576d791d54e3ca622a690082ed33341c6d87301ea`. Les tags `0.3.32` et `v0.3.32` ont été vérifiés sur GHCR. Le digest est conservé dans `docker/rollback-images.json` pour les vérifications de publication. Les retours d’image ne restaurent pas la base de données. Examiner les migrations des versions futures avant tout retour à cette référence.


## Version 0.3.11

Réorganisation visuelle de Courses & stocks en onglets, sans migration ni changement de calcul ou de stock. PR #159 fusionnée au commit `36dc404a107b658c3bf0c89297f9e7e2abab5ee3`. Publication réussie : https://github.com/throlan/Lapinou-Dish/actions/runs/41821597464. Tags `0.3.11` et `v0.3.11` vérifiés sur GHCR, digest commun `sha256:36534f81dc4e4648789f2c7e42104559f4499e59a3fa7cc7edeb02df718b7089`.

## Migration de la 0.3.10

`20261104_four_meal_defaults.sql` change seulement le réglage par défaut des nouveaux foyers ; les pourcentages déjà enregistrés restent intacts. `20261104_planned_extra_productions.sql` ajoute les préparations planifiées hors menus et leur lien facultatif avec un lot produit. Une image antérieure à la 0.3.10 ignore ces plans ; elle ne les supprime pas, mais ses courses et ses prévisions ne comptent plus leurs ingrédients ou leur couverture. Vérifier cette différence avant un retour arrière après avoir créé des plans. PR #157 fusionnée ; tags 0.3.10 et v0.3.10 vérifiés sur GHCR après réussite du workflow 41811943655. Digest commun : sha256:b46eaf9e3f60e68c5ca35bb06ee1322a1db9176ccf3ddcaa2c92ff2aa4c5314a.

Le mécanisme de publication versionnée a été introduit avec la 0.2.99 ; le code applicatif courant est en **0.3.11**. La 0.3.6 ajoute le regroupement du batch cooking sans migration ; la 0.3.7 ajoute `preparation_stock_counts` pour historiser les comptages physiques. Une ancienne image qui ignore cette table ne tient pas compte des corrections : ne pas considérer un retour vers 0.3.6 comme un retour fonctionnel équivalent après comptage. Les versions 0.3.0 à 0.3.4 ont ajouté des migrations : la compatibilité d’un retour vers 0.2.97 ne doit pas être déduite du seul fait que son image existe.

## Choisir une version

Utiliser une référence explicite à la place de latest, par exemple :

```text
ghcr.io/throlan/lapinou-dish:0.2.97
```

Le préfixe v est aussi disponible : v0.2.97. latest suit les publications de main ; un numéro de version reste attaché à son image déjà publiée. Les tags techniques sha-* restent disponibles pour le diagnostic. La publication fournit les numéros package.json automatiquement et vérifie les alias après écriture.

## Historique conservé

Les cinq versions 0.2.95, 0.2.96, 0.2.97, 0.2.98 et 0.2.99 ont été retrouvées dans GHCR sous leurs tags de commit. Le fichier docker/rollback-images.json conserve leurs digests exacts et révisions, vérifiés avant restauration. Le workflow crée les alias numériques et v sans reconstruire ces anciennes images, puis vérifie leur digest.

Les versions numérotées ne sont pas supprimées automatiquement : cela conserve au minimum les cinq dernières versions publiées, et les précédentes tant qu’aucune purge externe n’intervient. Une republication documentaire de la même version ne remplace pas son image numérotée. Un désaccord entre deux alias existants ou avec une image historique attendue fait échouer la vérification, sans écrasement du numéro. Le workflow sérialise ses publications.

**La 0.2.98 est conservée pour la traçabilité mais contient le blocage de démarrage connu. Préférer 0.2.97 pour un retour arrière, ou 0.2.99 pour le correctif.**

## Application et base de données

Choisir une ancienne image ne restaure pas la base de données et ne doit supprimer aucun volume. Le dépôt ne contient aucune différence de migration SQL ni de script de migration entre les commits livrés 0.2.97 et 0.2.99. Le retour de 0.2.99/0.2.98 à 0.2.97 ne nécessite donc pas de migration inverse connue. Cette constatation ne vaut pas automatiquement pour toutes les futures versions : vérifier leurs migrations et conserver une sauvegarde avant un retour arrière.

L’utilisateur gère seul le déploiement et les sauvegardes. L’agent n’accède jamais à Unraid ni à Nginx.

## Vérification de livraison

Le workflow doit réussir sa dernière étape Preserve versioned images and restore rollback aliases. Son résumé liste les versions et digests. Vérifier aussi les manifests GHCR par tags numériques après livraison. Les documents de reprise et le journal du 23 octobre décrivent la mise en place ; les sources des anciens digests sont enregistrées dans docker/rollback-images.json.

Références : [Docker imagetools create](https://docs.docker.com/reference/cli/docker/buildx/imagetools/create/), [GitHub Container registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry).

## Restauration des alias vérifiée

Livraison vérifiée : PR #135 fusionnée au commit 7af9a023c961637f780157b6665d31110d22be28 ; tests et publication GHCR réussis : https://github.com/throlan/Lapinou-Dish/actions/runs/39991969857 . Les dix tags numériques/v des versions 0.2.95 à 0.2.99 ont été vérifiés directement dans GHCR et correspondent aux digests des images d’origine.

## Livraison 0.3.6 vérifiée

PR #149 fusionnée au commit `2359b2d287488e5b429ff5a7f9d3276a9250484a` ; tests GitHub et publication GHCR réussis : https://github.com/throlan/Lapinou-Dish/actions/runs/41244538868. Les tags `0.3.6` et `v0.3.6` ont été vérifiés directement dans GHCR et pointent vers `sha256:5f57f1c72002ae863f34ab9b82c8995ce93f54eb667bce1c88ddcdcf5d9d57fb`. Aucun changement de migration entre 0.3.5 et 0.3.6.

## Livraison 0.3.7 vérifiée

PR #151 fusionnée au commit `cf5f69f18ab9f9aabc0027a2bd12b5dd2cd0fb61` ; tests GitHub et publication GHCR réussis : https://github.com/throlan/Lapinou-Dish/actions/runs/41285703265. Tags `0.3.7` et `v0.3.7` vérifiés, digest commun `sha256:406f87c2cf3b61bce67e29f2b61b6d8c7b3588a47af62fc7258e330b083bd651`. Migration additive de comptage physique ; les versions antérieures ignorent ces corrections.

## Migration de la 0.3.8

La 0.3.8 permet les soldes d’ingrédients négatifs sans réécrire les données existantes. Les anciennes versions peuvent à nouveau refuser les productions sur ces soldes. Ne pas rétablir la contrainte SQL de quantité positive tant que des soldes négatifs subsistent ; vérifier les migrations avant tout retour arrière.

## Livraison 0.3.8 vérifiée

PR #153 fusionnée au commit `7fcc8ed34d3277c27a6f7c4c479107ebbef755bb` ; tests GitHub et publication GHCR réussis : https://github.com/throlan/Lapinou-Dish/actions/runs/41293831666. Tags `0.3.8` et `v0.3.8` vérifiés, digest commun `sha256:e7d2a7a5377943b7a3ee38d89ef58d5ffb96b059bb1a35da71de71def2bc7453`.

## Migration de la 0.3.9

La migration additive ajoute les plages des productions et les sorties automatiques par ligne de repas. Les anciennes versions ignorent les plages, les protections des repas déjà utilisés automatiquement et la correction du cumul manuel/automatique. Un retour à une ancienne image après activation ne doit donc pas être supposé compatible avec ces nouveaux usages ; examiner ces données avant de réactiver d’anciens boutons de préparation. Aucun retrait de colonne ni suppression de données n’est nécessaire. Les versions numérotées restent conservées, sans purge automatique (au moins cinq versions).

## Livraison 0.3.9 vérifiée

PR #155 fusionnée au commit `571d72bab17c4970f838a6799234e95d40495077` ; contrôles et publication GHCR réussis : https://github.com/throlan/Lapinou-Dish/actions/runs/41302800569. Tags `0.3.9` et `v0.3.9` vérifiés, digest commun `sha256:bf2735d821b157d05562fbc6d9ed28e3ead111e4de5bb12d92640a38b678ea32`. Les cinq versions 0.3.5 à 0.3.9 sont présentes ; les digests antérieurs sont conservés.

## Migration 0.5.0 — catalogue commun et avis

Tous les aliments existants deviennent communs à la demande de l’utilisateur ; leurs valeurs, identifiants et références sont conservés. Les nouvelles tables stockent les propositions de correction et les avis. Les copies de recettes déjà importées conservent une identité de notation liée à leur origine, sans réécrire leurs ingrédients ou rendements privés. Pour retrouver le comportement antérieur de confidentialité ou de modification des aliments, restaurer la sauvegarde de base prise avant cette migration en même temps que l’image antérieure. La 0.3.32 reste conservée comme référence fonctionnelle.

## Migration 0.6.0 — méthode et relecture

Ajout des informations de préparation, étapes structurées et validation de relecture. Les anciens textes sont conservés. Une ancienne application ignore ces nouveaux champs et peut les désynchroniser si elle réédite les instructions ; un retour complet au comportement antérieur doit donc utiliser la sauvegarde de base correspondante. La 0.3.32 reste figée et nécessite toujours la base antérieure à la gestion des comptes.
