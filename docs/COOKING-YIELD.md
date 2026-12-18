# Référence unique du rendement de cuisson

## Étape 0.19.3
Le rendement de poids servi est résolu par une fonction commune à l'éditeur de recettes, au graphe des préparations, au service et au calcul de composition. Pour un aliment explicitement cuit dans la recette, seul le coefficient du catalogue est utilisé ; si celui-ci est absent, le calcul est incomplet. Les aliments servis crus ou déjà cuits et les préparations liées utilisent 1. Pour les lignes historiques, la donnée catalogue prime et les anciennes valeurs restent un recours de compatibilité en l'absence de donnée catalogue. Les nouveaux enregistrements à état explicite ne dupliquent plus le coefficient.

Audit de production du 18 décembre : 58 lignes explicitement cuites (aucun coefficient catalogue manquant, 7 anciens coefficients divergents), 1615 lignes historiques (112 sans coefficient catalogue, 39 divergences explicites), 310 lignes servies crues (70 sans coefficient catalogue, état cru dispensé de rendement). Le nombre de divergences ne comprend que les valeurs explicites non nulles, pas les anciens coefficients globaux.

Pas de migration SQL ni de réécriture automatique des menus ou lots au déploiement. Les recettes historiques restent consultables ; un travail distinct de classification et de vérification des rendements est nécessaire. Le recalcul des menus futurs doit être réalisé avec un aperçu, en excluant les repas passés et les préparations déjà réalisées. Aucun changement de cible nutritionnelle ou de politique de portionnement dans cette étape.
