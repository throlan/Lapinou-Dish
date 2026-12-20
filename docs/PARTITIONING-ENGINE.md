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

## 0.19.5 — Accès au moteur depuis le calendrier
Le bouton de recalcul active automatiquement l'aperçu serveur pour une recette
éligible, même lorsque le repas a été créé avec les anciens services. Le même
prédicat d'éligibilité est utilisé côté serveur et navigateur. L'aperçu affiche
les ingrédients par convive et service ; il ne modifie les menus que lors de
l'enregistrement explicite. Les recettes non éligibles gardent leur chemin historique.

Les principales sources de protéines sont déterminées par les aliments : viande,
poisson, œuf entier, tofu et alternatives végétales identifiées (tempeh, seitan,
steak végétal, etc.). Une règle de portion contradictoire ne peut pas promouvoir
du skyr ni une sauce dans ce groupe. Ces ingrédients restent comptabilisés dans
la masse et les valeurs nutritionnelles. Les textes de préparation ne déterminent
jamais le partitionnement et ne sont pas modifiés. Les autres voies de calcul,
les rendements non exprimés en portions et les états de cuisson historiques
restent à harmoniser avant un recalcul des menus futurs.

### Proportions des trois services
Le calcul réserve les quantités fixes et les minima explicitement renseignés,
puis répartit ensemble les deux accompagnements selon les proportions de poids
servi définies dans les réglages du foyer. Il conserve les proportions de
recette entre ingrédients ajustables du même service. Les plafonds du profil,
les arrondis et les dépendances restent prioritaires ; un écart de proportion
est signalé lorsque les contraintes sont incompatibles. Les plafonds spécifiques
par créneau seront traités séparément ; aucune valeur nutritionnelle personnelle
n'est introduite par défaut dans ce changement.

### Préparation des compositions adaptées (0.19.6)

Les instantanés par service restent distincts pour les menus, les stocks et les courses. La vue Cuisiner regroupe les instantanés d'une même recette séparée, additionne les ingrédients par service et conserve les unités d'origine. Elle utilise les quantités exactes restantes après couverture par le stock ; elles sont modifiables depuis le calendrier, pas par redimensionnement de la recette de base. Une production groupée crée un lot parent technique et les lots des instantanés dans une seule transaction. Les instructions historiques de la recette sont conservées ; les quantités des menus priment.

### Affichage du calendrier (0.19.7)

Les instantanés adaptés d'une recette ont un seul titre dans le calendrier (sans suffixes techniques). Dans le détail des repas, les quantités en grammes des services sont indiquées comme servies ; si la charge de viande, poisson ou tofu est connue, son équivalent avant cuisson est affiché séparément. Le test de non-régression vérifie qu'un rendement fictif de 385 g pour 500 g crus et une quantité crue configurée de 200 g donnent 154 g servis, et que quatre portions demandent 800 g crus. Les portions déjà enregistrées ne sont pas modifiées sans recalcul et enregistrement explicites. Le moteur, les stocks et Cuisiner restent inchangés.

### Pesées de cuisine (0.19.8)

La liste Cuisiner propose des pesées arrondies pour les productions suivies. La case peut être décochée pour conserver les valeurs théoriques. Les petits écarts sont limités à 15 % et ne suppriment aucun ingrédient; les pâtisseries conservent leurs poids précis par défaut. Les cuillères peuvent utiliser les quarts, et la fiche aliment permet de régler leurs pas. Le poids servi, les menus et le moteur de partitionnement restent inchangés.

Une confirmation de production transmet les quantités théoriques et arrondies agrégées par aliment et unité. Le serveur compare les quantités théoriques aux ingrédients directs de la recette avant tout mouvement, puis déduit les quantités confirmées. La déduction et son annulation sont transactionnelles; les paramètres des lots existants ne sont pas modifiés. Les préparations imbriquées et les repas non suivis conservent leurs quantités exactes. Les courses restent des besoins théoriques calculés du planning; le stock réel est mis à jour à la confirmation (différence possible liée aux arrondis).

Aperçu sans écriture des conversions d'épices et d'herbes séchées :
```sh
sudo docker exec lapinou-dish-app-1 node /app/scripts/audit-spice-units.mjs --preview
```
Les propositions sont fondées sur les équivalences déjà présentes dans le catalogue et un écart maximal de 5 %. Aucune recette, variante, portion historique ou conversion manquante n'est écrite par cet outil.

### Préparation mélangée et féculents séparés (0.19.9)

Dans le chemin historique à deux services, le plat principal qui contient aussi des légumes ou des féculents n’est plus assimilé à une portion de protéine isolée. Le réglage commun de poids cru reste une limite de charge de viande, poisson ou tofu, sans imposer de multiplier toute la préparation pour l’atteindre. Le plafond de poids servi réduit les deux parties proportionnellement lorsque nécessaire, plutôt que de protéger le poids de toute la préparation mélangée. Les protéines réellement séparées et le mode à trois services conservent leurs règles. Les conflits de contraintes restent signalés. Aucun changement de recette, de menu enregistré, de stock, de conversion ou d’arrondi de production n’est effectué par cette version ; le recalcul est explicite.

### Catalogue de recettes (0.20.0)

Le classement du carnet (catégorie, sous-catégorie facultative) est indépendant du type technique utilisé pour les services, les ajouts au repas et les calculs. Les anciennes recettes conservent leur type : les noms explicites (burrito, wrap, brick, enchilada, etc.) sont classés automatiquement sans réécriture du moteur. Dans Administration > Catégories de recettes, le foyer peut créer, renommer et déplacer les sous-catégories entre catégories de même utilisation ; une suppression qui laisserait une recette active sans classement est refusée. L’enregistrement de la taxonomie matérialise les classifications historiques sans modifier les quantités ni les menus. Le type technique reste déterminé par l’utilisation de la catégorie choisie. Les ajouts conservent leurs identifiants historiques et leurs créneaux, présentés comme Non / Individuel / Commun.

La migration ajoute deux colonnes facultatives, sans modifier les anciens types ni les portions. Les règles avancées de portionnement existantes restent disponibles sous « Exception de portionnement » ; les lignes sans exception ne présentent plus le panneau. Le rollback des images 0.19.5 à 0.19.9 reste compatible avec les colonnes ajoutées.

### Correction 0.20.1

Le calendrier affiche uniquement les quantités de service. Les équivalents crus restent internes au moteur et à la production. Une ligne explicitement marquée `primaryProtein: false` (par exemple un œuf de panure) conserve son poids et ses nutriments mais ne consomme pas le quota de source protéique principale. En cas de conflit de garniture lors d'un recalcul explicite, une portion principale fixe recalculée à la baisse n'est plus remplacée par une ancienne quantité supérieure ; les autres portions sont conservées avec un avertissement pour révision manuelle. Les recettes et les menus enregistrés ne sont pas modifiés automatiquement.
