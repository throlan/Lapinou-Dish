# Partitionnement individuel — 0.19.4

## Chemin historique
Les recettes historiques et les préparations homogènes continuent d'utiliser
`adaptIngredients` et `distributeMixedPreparation`. Le premier adapte les
quantités préparées puis le second répartit la masse du lot. Cette répartition
n'est pas appropriée aux assiettes d'ingrédients séparables.

## Premier périmètre du nouveau moteur
Pour une recette de rendement exprimé en portions, en deux ou trois services,
avec états de cuisson explicites, et à la demande lors de la planification :
- les conversions alimentaires déterminent la masse de préparation et l'énergie ;
- le coefficient alimentaire détermine la masse servie, jamais l'énergie ;
- les adultes partagent les mêmes quantités de protéines principales ; les
  sources de masse partagent le plafond commun et les œufs sont comptés à la pièce ;
- les plafonds individuels explicitement configurés, le plafond total et les
  règles d'arrondi, de quantité fixe, de minimum et de maximum s'appliquent ;
- les ingrédients variables sont calculés dans la capacité restante du profil,
  en tenant compte des dépendances proportionnelles et des autres plats ;
- chaque service et chaque profil reçoit une préparation exacte ; les préparations
  identiques réutilisent le même instantané de recette.
- une conversion inconnue, une contrainte impossible ou une dépendance
  incompatible bloque le nouveau calcul ; aucun état nutritionnel n'est inventé.

La limite énergétique est celle configurée et datée pour le profil, après les
autres plats ; le moteur n'établit pas de cible nutritionnelle. Les mineurs ne
sont pas adaptés automatiquement. Un écart de cible est signalé, pas compensé
par un dépassement forcé des contraintes. Les préférences de recettes ne sont
pas réécrites.

## Restant à faire
Normaliser et auditer les états historiques, traiter les rendements non exprimés
en portions, vérifier les cas complexes (composants, ingrédients sans conversion,
sous-recettes et recettes à choix), améliorer le retour visuel et les tests de
recettes représentatives. La répartition homogène d'une préparation réellement
mélangée demeure distincte. Ne pas recalculer les menus historiques ni les stocks.
Prévisualiser puis recalculer explicitement les menus futurs après validation du
reste de la refonte.

Aucune migration de base de données ni recalcul automatique dans cette version.
Retour à l'image précédente via Portainer et le registre des images immuables
`docker/rollback-images.json`.
