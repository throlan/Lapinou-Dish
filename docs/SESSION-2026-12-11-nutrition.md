# Refonte du portionnement — état de travail du 11 décembre 2026

Référence 0.18.17, commit `1bda2f8`. Les manifestes publics `0.18.17` et `v0.18.17` ont le même digest `sha256:93340dca151ddf707f9c96886311f3abac6c3c66ba072e8a3f111eb263931b2c`. La suite locale de départ a compté 520 réussites. Tests et modifications sur la branche locale `fix/nutrition-portioning-engine`, avec des données fictives.

## Parcours existants

- Choisir les repas et Recalculer les portions utilisent les propositions de `web/app.js` et `cappedMealPortions`. Les propositions portent sur des quantités de recette ou de composant, pas sur les lignes d’ingrédients. Le plafond de poids cuit s’applique après le calcul du service et peut créer des fractions qui ne suivent plus le pas de cuisine. Le réglage de protéine commune reste exprimé en brut. Le minimum de 80 g cuits existe pour le service séparé et peut devenir irréalisable sous plafond.
- `serving-parts.mjs` produit des sous-recettes et leurs rendements. Les composants retirés restent référencés par les anciens menus. Les coefficients alimentaires priment lors de la synchronisation, tandis que `recipeWeight` donne priorité à la ligne dans son parcours historique. Les états cru et déjà cuit neutralisent le rendement de cuisson. Une recette liée entre déjà préparée dans le calcul.
- `recipe-ingredients.mjs` partage le graphe pour les poids cuits, la cuisine planifiée, les courses et les entrées de production. Le graphe développe les lignes proportionnellement au rendement. La cuisine libre doit garder ce parcours avec la composition d’origine. Les minimums de production, la couverture par les lots et leur ordre chronologique restent des règles du graphe.
- Les variantes choisies ont déjà un instantané de recette. L’identité de stock peut partager des lots entre versions compatibles. Une composition adaptée devra porter une identité distincte lorsque ses ingrédients ou rendements diffèrent, avant d’être utilisée par le stock. Les confirmations consommées gardent leurs propres instantanés nutritionnels.
- Le serveur protège les mineurs dans le rééquilibrage journalier, indépendamment des cibles datées accessibles par foyer. Une future intégration au calendrier doit conserver ce chemin et les contrôles d’accès.

## Premier lot local

Le répertoire affiche et filtre les modes déduits des services déjà enregistrés et des rendements natifs en pièces ou tranches. Les rendements d’origine dont le mode est indéterminé sont signalés. Les réglages rapides suggèrent les féculents et les légumes d’après les fiches quand on passe d’une recette originale ou d’un service unique à un service séparé. La sélection reste modifiable avant enregistrement. La classification de ce lot est calculée à la lecture.

Le calcul de domaine expérimental arrondit une seule fois dans l’unité de préparation, signale les intervalles incompatibles, recalcule masse et énergie et répartit un plat homogène dans les plafonds de ses convives. Les deux bowls, la sauce proportionnelle et l’eau retenue d’un one pot sont testés avec des coefficients et apports fictifs. L’aperçu signale les conflits entre coefficients de fiche et de ligne. Le calendrier utilise encore le calcul de la 0.18.17. « Recalculer les portions » conserve les quantités enregistrées du convive lorsqu’une contrainte de portion est incompatible et affiche une alerte.

## Points à traiter avant intégration

- Enregistrer les règles alimentaires et de recette, y compris les dépendances entre ingrédients. Le réglage d’un aliment peut être commun au catalogue tandis que les surcharges de recette et les profils appartiennent au foyer.
- Décrire explicitement, pour les one pots, la part d’eau de cuisson déjà incluse dans un rendement et celle qui reste dans la sauce. Utiliser le rendement mesuré du plat lorsqu’il existe. Le calcul expérimental en déduit un rapport entre masse théorique et masse mesurée et l’applique à la nouvelle composition. C’est une estimation si la composition change. Les données de la 0.18.17 ne permettent pas de déduire le bilan des seuls coefficients cru/cuit.
- Persister le résultat de planification et faire consommer les mêmes quantités par les parcours aval. Un lot d’une autre composition, y compris d’une recette originale, peut être choisi en substitution explicite avec ses propres apports. L’aperçu doit recalculer les apports du repas avant validation. Vérifier les réservations, les repas confirmés et préparés, les permissions et la restauration.
- Terminer la migration et l’édition des modes, l’aperçu groupé, les suggestions d’import, les parcours des quatre modes et la validation complète avant publication.

## Intégration locale des règles et du calendrier

Les fiches aliments enregistrent les pas d’arrondi par unité. Chaque ligne de recette a ses propres réglages dans le panneau **Portionnement**. Les surcharges de ligne priment sur les réglages de la fiche. Un coefficient cru/cuit propre à la ligne est conservé et l’aperçu signale son écart éventuel avec la fiche. Les minimums et maximums saisis sur une ligne s’expriment par préparation, dans l’unité de cette ligne. Une référence proportionnelle doit pointer vers une ligne du même service.

Dans l’éditeur d’un déjeuner ou dîner, activer **Adapter les ingrédients des plats configurés aux convives** et utiliser **Recalculer les portions** pour consulter l’aperçu. Le serveur calcule sur les objectifs datés et les plafonds du foyer. L’aperçu est annulé en base et une empreinte vérifie lors de l’enregistrement que la composition n’a pas changé depuis le calcul. Un conflit laisse le repas précédent en place. Un profil mineur, dont l’âge est inconnu ou sans objectif daté, conserve les quantités saisies pour la préparation commune.

Pour les plats configurés en un, deux ou trois services, le repas enregistré référence des recettes internes contenant les quantités retenues, leur rendement cuit et leur nutrition. Le graphe habituel sert ces mêmes données à la cuisine, aux courses, aux réservations et au débit des ingrédients. La base est partagée pour les services séparés et les accompagnements sont calculés par convive. Les recettes internes ont leur propre identité de stock. Pour sélectionner un lot d’une autre composition, choisir explicitement la recette qui l’a produit, par exemple avec **Choisir la recette originale** sur le plat adapté. Le calendrier affiche alors les apports de cette recette.

Les rendements en pièces continuent de suivre les proportions de la recette et les unités du calendrier. Le calcul par ingrédient est activé dans l’éditeur du repas, sur les recettes comportant des règles, pour les services compatibles. La cuisine libre conserve le parcours de la recette d’origine. Un rendement en grammes déclaré pour un plat homogène calibre le poids estimé lorsque sa composition est adaptée.

Deux migrations additives ajoutent des objets JSON vides par défaut aux aliments et aux ingrédients. Elles ne réécrivent pas les portions, recettes historiques ou lots. Le retour applicatif conserve ces colonnes. Une image antérieure ignore leurs règles et le calcul adapté, et lit les compositions déjà enregistrées comme des recettes internes.

## Choisir les repas, migration des modes et modification groupée

« Choisir les repas » propose l’adaptation lorsqu’un plat configuré est sélectionné au déjeuner ou au dîner. **Voir les portions adaptées** vérifie ensemble les créneaux, calcule les compositions et affiche leurs portions et le total calorique de la journée. Les sauces, boissons et compléments choisis font partie de l’aperçu. Toute modification du choix impose un nouvel aperçu. L’enregistrement est atomique si des créneaux deviennent occupés ou si un résultat a changé. L’option peut être décochée pour suivre les propositions classiques.

La migration additive `20261211_recipe_portioning_mode.sql` classe les recettes à partir de leurs services configurés et de leur rendement déclaré. Un service existant prévaut sur un rendement compté. Une recette pesée et non séparée relève d’un service. Un rendement en portions sans mesure ni nombre de pièces reste **Mode à vérifier**. La migration n’applique aucune répartition d’ingrédients aux recettes anciennes.

Dans la bibliothèque, **Modifier les modes en masse** utilise les recettes des filtres actifs. Sélectionner jusqu’à 60 fiches et demander un aperçu pour voir les affectations, les rendements et les conflits. La validation applique l’ensemble dans une transaction. Elle reprend la gestion des versions de l’éditeur pour que les menus et lots déjà référencés conservent leur recette. Les règles d’ingrédients et les variantes restent associées à leurs lignes. Une conversion vers **Pièce** demande un rendement compté déjà déclaré.

## Recette fonctionnelle du 12 décembre 2026

Navigateur local, base PGlite neuve en mémoire, aliments et profils fictifs. La semaine du 14 décembre a servi aux essais. Les objectifs quotidiens sont entiers, ce qui a donné 916,4 et 1 035,2 kcal au déjeuner pour les deux cibles demandées de 916,2 et 1 035 kcal.

| Cas | Observation |
| --- | --- |
| Bowl quinoa-poulet | Aperçu et repas identiques pour les quatre plafonds de 400, 500, 600 et 600 g. Cuisine et courses à 800 g de poulet cru et 290 g de quinoa cru. Lot de 2 100 g entièrement réservé. Le retrait manuel a passé le repas à « Préparé » sans recréer de besoin d’achat. |
| Bowl saumon-avocat-œufs-skyr | Pour deux convives, la fiche cuisine affiche 4 œufs, 150 g de saumon et 200 g de skyr. Lot de 1 090 g entièrement réservé. |
| Poulet, riz et légumes | Base de 300 g cuits issue de 400 g crus. Riz servi à 240 et 210 g, légumes à 75 et 67,5 g. Les cinq préparations ont été produites et réservées. Les variantes d’un même accompagnement ont des libellés identiques dans le sélecteur de cuisine. |
| Pâtes et boulettes | Base de 404 g cuits. Pâtes à 150 et 100 g cuits. Les trois préparations ont été produites et réservées. |
| Lasagnes | 879 g planifiés, produits et réservés. |
| Pancakes | Deux pièces planifiées, produites et réservées. La mise à l’échelle affiche 50 g de farine, 75 ml de lait et 0,5 œuf pour deux pièces. |
| One pot surgelé | La cuisine affiche 180 g de riz cru, 400 g de poulet, 120 g de courgettes et 120 ml de bouillon. L’API locale confirme 892,56484 g planifiés, 892,565 g produits et 0,00016 g libre. Le stock affiche 892,57 g fabriqués et 892,56 g réservés. |
| Contraintes incompatibles | Avec le plafond fictif de 100 g, l’aperçu indique les contraintes incompatibles et le créneau reste libre. |
| Variante, sauce et complément | Variante aux boulettes, 30 g de sauce skyr pour Bibinette seule, une compote par convive. Les courses après production ne demandent plus que 200 g de compote et 30 g de skyr, tous deux hors suivi des lots. |
| Cuisine libre | La fiche d’origine du bowl retrouve les neuf quantités du cahier des charges, dont 500 g de poulet cru et 200 g de quinoa cru pour quatre portions. |

Les libellés de cuisine répétés et l’écart d’affichage de 0,01 g du one pot restent à traiter. Le demi-œuf des pancakes est un résultat de la mise à l’échelle du lot d’origine, distinct de la contrainte des œufs entiers du bowl. L’essai couvre les lots de préparations et leur réservation ou retrait. Les débits de matières premières suivies séparément n’ont pas été rejoués dans le navigateur.

### Corrections après la recette

Le sélecteur de cuisine distingue les préparations de même nom par la quantité prévue et les convives. Les suggestions de production, les lots et les corrections de stock conservent désormais les cinq décimales du calendrier. La migration élargit les colonnes existantes et conserve les valeurs historiques. Le test du one pot utilise 892,56484 g et vérifie que le stock libre reste à zéro après réservation.

### Version 0.19.0

L’éditeur et les brouillons importés proposent un mode selon le rendement, le nom de la préparation et les consignes explicites de service. L’aperçu indique les regroupements proposés. Le bouton d’application laisse la décision à la personne qui relit la recette. Les cas sans indication suffisante restent « Mode à vérifier ».

La mise à jour applique quatre migrations additives de cette branche. Les règles alimentaires et de recette ainsi que le mode sont ajoutés aux données existantes. La précision des lots et des corrections de stock passe à cinq décimales. La 0.18.17 reste épinglée pour le retour arrière.
