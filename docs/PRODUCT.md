# Cahier produit Lapinou Dish

## Portionnement par ingrédient — travail en cours

Le [chantier du portionnement](SESSION-2026-12-11-nutrition.md) prévoit quatre modes indépendants de la catégorie culinaire et conserve la recette d’origine pour la cuisine libre.

## Rééquilibrage quotidien — 0.17.4

Chaque réduction proposée doit rapprocher de la cible journalière : dessert entier, nouveau total, puis féculents séparés par pas de 10 g si utile. Les retraits qui éloignent davantage sont évités ; l’écart résiduel reste affiché. Aperçu et confirmation restent obligatoires, sans modification au déploiement.


## Objectif explicite et suivi du maintien — 0.17.3

Le profil rétablit trois choix distincts : maintien, perte de poids, prise de poids. Les rythmes rapide/modéré/lent apparaissent uniquement en perte de poids. Un maintien explicitement choisi reste sans déficit même si le poids de forme est inférieur au poids mesuré ; le préréglage 35/35/30 reste réservé à la perte. Les anciens profils sans objectif explicite gardent leur interprétation précédente jusqu’à l’enregistrement du choix. Modèle profile-auto-v5.

Prise de poids : choix enregistrable, mais aucun surplus n’est inventé ni appliqué ; la cible précédente reste conservée tant que la règle n’est pas définie, selon la décision de l’utilisateur. Les objectifs de poids ont désormais leur propre formulaire et bouton, sans obligation de compléter les antécédents. Cela permet notamment de les enregistrer pour un adolescent sans lui appliquer le déficit ou la projection adultes.

Le suivi affiche les pesées réelles même quand le modèle adulte n’est pas applicable. Le volet de maintien est ouvert et explique son tableau mensuel ; la simulation adulte reste dans son domaine existant. Chez les adolescents, l’historique est affiché, sans prédire la croissance par une courbe adulte. Les quantités des menus restent inchangées. Aucune migration supplémentaire.


## Capacités personnelles et répartition en perte de poids — 0.17.2

Décision validée le 19 novembre : pour les adultes en perte de poids uniquement, appliquer le repère applicatif 35 % protéines / 35 % glucides / 30 % lipides aux calories obtenues après le rythme lent −10 %, modéré −20 % ou rapide −30 %, déficit alimentaire toujours limité à 750 kcal/j. Conversion 4/4/9, arrondie au dixième de gramme. Ce repère choisi n’est pas une recommandation thérapeutique universelle ; maintien, objectif atteint et profils mineurs ne reçoivent pas ce préréglage. Les garde-fous existants et le contrôle du minimum protéique restent actifs. Modèle profile-auto-v4 : les profils déjà en suivi automatique actualisent leurs repères à leur prochaine consultation ; les historiques et quantités des menus restent conservés.

Chaque profil dispose d’un champ facultatif « Capacité du plat principal », en grammes cuits, avec un enregistrement indépendant du questionnaire nutritionnel. Aucun plafond imposé par prénom. Le total couvre toutes les parties du plat principal, même séparées ; les ajouts individuels restent distincts. Une valeur personnelle remplace le plafond historique du plat mélangé ; les autres limites d’ingrédients restent conservées. Champ vide : retour aux réglages antérieurs. Plage technique de saisie 1–5 000 g, sans valeur présélectionnée ni prétention médicale.

La limite intervient dans les prochaines propositions ou après « Recalculer les portions », sans modifier automatiquement un menu existant. Les parties viande/poisson séparées sont conservées si possible ; les accompagnements diminuent. Si la viande seule ou une pièce indivisible ne tient pas, les quantités sont conservées et un conflit est signalé. Un plat mélangé peut être réduit globalement, avec avertissement sur ses ingrédients intégrés. Une masse cuite inconnue reste inconnue et déclenche un avertissement. Aucun dessert ou collation ajouté automatiquement ; l’aperçu de compléments validables reste à développer séparément.

Migration additive 20261119_person_meal_capacity.sql : people.main_dish_cap_g, facultatif. Accès propre profil ou gestionnaire, foyer contrôlé. Aucun accès Unraid/Nginx ni données réelles. Les travaux interrompus restent dans leur worktree ; aucun ajout de complément non validé n’est publié avec cette version.


## Rythmes validés et plafond — 0.17.1

Choix du 19 novembre : rapide 30 %, modérée 20 %, lente 10 %, maintien 0 %, déficit alimentaire limité à 750 kcal/j. Sélecteur dans le profil, niveau modéré conservé pour les profils sans choix. Calcul et application automatiques ; arrondi de l’apport à la kcal supérieure, pour respecter strictement taux et plafond. Au poids de forme, maintien. Les garde-fous médicaux et les apports trop bas restent prioritaires. Modèle profile-auto-v3, aucune migration supplémentaire.

Ces catégories et ce plafond sont des choix validés pour l’application, pas une recommandation universelle de perte de poids. Sources, origine de l’ancienne règle, limites et exemples : [DEFICIT-CALORIQUE.md](DEFICIT-CALORIQUE.md). Le plafond concerne le déficit alimentaire calculé, pas la somme de celui-ci et d’une activité supplémentaire simulée. Les quantités des menus et les stocks restent conservés.

Validation locale : 17 tests ciblés réussis couvrant les quatre niveaux, le plafond exact malgré les arrondis, le maintien et l’objectif atteint, la persistance du choix, l’interface, la suppression du champ de malaises et les droits API/SQL. Contrôles complets sur la PR de livraison.


## Profils automatiques, activité et projection — 0.17.0

Décision du 19 novembre : le parcours normal est désormais automatique. Après enregistrement des faits du profil (naissance, taille, poids mesuré, activité habituelle, objectifs de poids et antécédents), le système calcule et applique les cinq repères datés : calories, protéines, lipides, glucides, fibres. Plus de saisie de calories, de minima protéiques, de déficit, de pourcentage de lipides ou de formule médicale dans ce parcours. Cette décision remplace les choix manuels des versions 0.15–0.16 décrits ci-dessous ; les historiques restent conservés. Aucun profil n’est converti silencieusement au déploiement : le premier enregistrement des faits active ce mode.

Maintien Mifflin–St Jeor × activité ; objectif déduit du poids de forme choisi, pas de l’objectif intermédiaire déjà atteint. Ajustement applicatif de 20 % plafonné à 500 kcal/j. Protéines calculées depuis le profil et un budget applicatif de 20 % des calories si supérieur au minimum de référence ; glucides 45 %, lipides par différence, fibres EFSA/ADA. Ces choix applicatifs ne sont pas des prescriptions spécifiques au diabète ou à une chirurgie. « Cholestérol élevé connu » (oui/non/inconnu) apporte un repère sur la qualité des graisses, sans prédiction de LDL ni modification de traitement. Les contextes hors domaine sont signalés et conservent la cible antérieure.

Les pesées, objectifs et changements de profil actualisent les repères. Un bilan est également enregistré à la prochaine consultation après chaque anniversaire mensuel de la première pesée, sans tâche planifiée ni diagnostic automatique de stagnation. Les quantités des menus, les productions et les stocks ne sont pas réécrits. Les réglages administratifs de répartition des calories par repas restent disponibles.

Disponibilités en minutes/séance et séances/semaine ; journal séparé des marches réellement effectuées. Les saisies sont idempotentes, annulables et privées. Projection mensuelle et mois approximatif des objectifs par modèle dynamique réduit à deux compartiments, avec dépenses adaptatives et plateau possible. Activité nette ajoutée seulement si déclarée supplémentaire ; aucune calorie alimentaire ajoutée après une séance. Watch/HealthKit reportés. Sources, équations et limites : [ACTIVITE-PROJECTION.md](ACTIVITE-PROJECTION.md).

Migration additive 20261119_automatic_activity.sql, avec contrôle API et RLS propre profil/gestionnaire. Validation et publication : voir le journal du 19 novembre et la PR de livraison. Déploiement exclusivement par l’utilisateur ; aucun accès Unraid/Nginx/base réelle.


## Proposition nutritionnelle guidée — 0.16.0

Le parcours guidé distingue le maintien estimé et la cible proposée. Un poids de forme inférieur au dernier poids mesuré suggère « perte de poids », avec confirmation obligatoire ; aucun déficit n’est choisi automatiquement. L’utilisateur choisit explicitement un ajustement de 10/15/20 % ou une valeur en kcal. Les pourcentages sont des réglages applicatifs, pas une prescription issue d’une recommandation. Les calories restent la base des calculs et les protéines un repère indicatif.

Le questionnaire facultatif couvre diabète, risque d’hypoglycémie, fonction rénale, grossesse/allaitement, intervention bariatrique et date, dumping. « Je ne sais pas » reste possible. Les réponses ne sont stockées qu’avec la cible confirmée dans person_nutrition_goals.questionnaire, protégée par les mêmes droits API/RLS que le profil ; aucun envoi à l’IA ou à un service externe. Les conflits empêchent le report de la proposition automatique ; les consignes professionnelles restent saisissables directement.

Repères sourcés : HAS 2024 R98 pour les protéines après chirurgie (minimum 60 g/j, idéalement au moins 1,1 g/kg de poids idéal/j), avec formule médicale explicitement choisie (Lorentz/Hamwi/référence théorique IMC 25), distincte du poids de forme personnel. ADA 2026 : aucun ratio universel des trois macronutriments pour le diabète ; repère fibres 14 g/1 000 kcal avec adaptation digestive. EFSA : choix général de lipides entre 20 et 35 % ; glucides calculés comme complément des calories après le repère protéique et les lipides choisis (4/4/9), sans présenter cette répartition comme une prescription. Les sources et conditions sont visibles dans l’aperçu. Voir NUTRITION-RECOMMANDATIONS.md.

Décisions prudentes de l’application : pas de report automatique avec maladie rénale ou statut incertain, risque d’hypoglycémie, grossesse/allaitement, diabète de type 1/inconnu, dumping, première année après chirurgie ou intervention non précisée. Aucune moyenne ni priorité arbitraire entre recommandations contradictoires. Une cible générale ≤1 200 kcal/j renvoie à un accompagnement spécialisé. Une baisse de protéines sous le repère bariatrique est signalée à arbitrer. Ces règles de parcours ne constituent pas un protocole médical individuel.

Les cibles datées ajoutent lipides, glucides et fibres, visibles dans le profil, l’accueil et le calendrier comme repères journaliers. Les valeurs inconnues restent absentes. La note est lisible ; les données du calcul et du questionnaire sont conservées séparément. Une modification manuelle après proposition conserve le contexte et change l’origine en choix personnel, sauf choix explicite d’une autre origine. Les menus, quantités, stocks et rééquilibrages existants ne sont pas réécrits. Migration additive 20261118_nutrition_macros.sql ; les anciennes lignes restent intactes.

Validation : 31 tests ciblés réussis ; suite complète et contrôles/publication à consigner dans la PR de livraison. La 0.13.1 reste la référence explicitement validée en production ; l’utilisateur a utilisé la 0.15.0 et signalé la limite du report de maintien. Déploiement exclusivement par l’utilisateur, aucun accès Unraid/Nginx/base réelle.

## Cibles datées, estimation et suivi — 0.15.0

Version 0.15.0 : cibles kcal et minima protéiques datés, origine, méthode et confirmation explicite, révisions conservées. Administration et Mon compte partagent le formulaire avec aperçu. Les anciennes cibles et les anciens minima sont repris ; les secours par prénom sont matérialisés une seule fois par identifiant à la migration, puis retirés du calcul courant. Calories utilisées par le calendrier, les propositions, le rééquilibrage journalier et la réserve ; protéines indicatives. Aucun menu, quantité ou stock réécrit.

Estimation facultative de maintien : Mifflin–St Jeor simplifiée (1990), poids mesuré et taille datés, âge à la date choisie, paramètre sexué et PAL explicitement sélectionnés (1,4 / 1,6 / 1,8 / 2). Le choix de combiner cette formule et ces repères PAL EFSA est une estimation générale, pas une prescription ni une mesure de dépense. Résultat, entrées et sources reportés dans la méthode uniquement après choix explicite, puis confirmation de la cible. Aucun déficit imposé. Estimation adulte seulement ; âge manquant, mineur ou hors plage 18–78 : saisie personnalisée. Situations médicales particulières, grossesse et allaitement : privilégier une cible professionnelle. Sources : https://pubmed.ncbi.nlm.nih.gov/2305711/ et https://www.efsa.europa.eu/sites/default/files/assets/DRV_Summary_tables_jan_17.pdf .

Bilan mensuel à la date anniversaire de la première pesée, ajustée au dernier jour des mois courts sans décaler les mois suivants. Alerte supplémentaire à ±5 kg du poids mesuré de référence lors de la dernière cible validée. Affichage sur l’accueil et dans le profil ; tendance descriptive, aucun diagnostic de stagnation. Confirmation possible du maintien de la cible. Les pesées récentes insuffisantes sont signalées. Une nouvelle cible est proposée avec aperçu ; aucun changement automatique, aucune modification des repas existants.

Migration additive 20261118_nutrition_goals.sql. La 0.13.1 reste la référence validée sur l’installation de l’utilisateur ; la 0.14.0 et la 0.3.32 restent conservées. Déploiement uniquement par l’utilisateur, aucun accès Unraid/Nginx/base réelle.

Les sections antérieures ci-dessous conservent le contexte de leurs versions. Le prochain lot est celui des préférences, allergies et informations privées ; ne pas recommencer les cibles et l’estimation générale.

## État effectif et écarts des profils — 0.13.1

Comptes, foyers privés et droits, variantes choisies, portions individuelles, rééquilibrage journalier avec aperçu, stocks et batch cooking sont livrés. Les profils conservent date de naissance, poids datés, taille, activité et cible kcal avec origine et méthode. La 0.14.0 ajoute l’âge calculé, le poids de forme choisi, l’objectif intermédiaire facultatif et les révisions à date identique. `nutrition_targets` existe seulement en base ; les objectifs protéiques sont aujourd’hui des réglages du foyer, avec certains secours liés au prénom. Aucun estimateur Mifflin–St Jeor n’est livré. La section « Personnes et objectifs » plus bas décrit aussi la cible future ; [TODO.md](TODO.md) sépare les lots suivants.

### Lot 1 réalisé dans la 0.14.0

Âge calculé à la date consultée, avec état inconnu lorsque la naissance manque. Poids de forme choisi et objectif intermédiaire facultatif sont datés et distincts des pesées. Les corrections de profil ou d’objectif au même jour restent consultables, la plus récente étant applicable. Les dates futures ne changent pas la valeur du jour. Administration et Mon compte appliquent les droits du foyer. La migration conserve les données historiques et le moteur de portions inchangé. La 0.13.1 reste la référence de production jusqu’à validation de la nouvelle version par l’utilisateur.

## Ordre de développement validé — 18 novembre 2026

1. **Profils et poids** : afficher l’âge à la date pertinente si la naissance est connue ; distinguer poids mesuré, poids de forme choisi et objectif intermédiaire facultatif ; conserver dates d’effet et chaque révision, même à date identique. Administration et Mon compte réutilisent les droits existants. Aucun objectif automatique fondé sur un IMC de 24,9.
2. **Objectifs nutritionnels** : intégrer des cibles datées avec origine, méthode et validation explicite, sans confondre valeurs choisies, prescriptions et estimations. Migrer sans perdre les cibles kcal et protéiques actuelles.
3. **Estimation des besoins** : calcul explicable, dont Mifflin–St Jeor lorsque les entrées nécessaires sont connues, avec paramètres, méthode, date et validation conservés. L’estimation ne devient jamais une cible sans confirmation ; aucune perte de poids automatique pour mineur ou âge inconnu.
4. **Préférences et informations privées** : préférences, allergies et informations facultatives privées du profil, protégées par les droits du foyer ; aucune donnée de santé n’est transmise automatiquement à OpenAI ou à un autre service externe.

Après ces lots : enrichir les nutriments, optimiser les portions, puis proposer deux scores distincts — qualité intrinsèque d’une recette et adéquation à une personne et à un repas. Les allégations européennes sur les protéines relèvent d’une règle séparée. La planification assistée reste à développer dans cet ordre d’étude : compléter des créneaux selon les kcal restantes et les stocks, équilibrer une semaine, puis proposer des menus hebdomadaires avec aide IA facultative. Un plat principal reste commun avec quantités individuelles ; accompagnements, desserts et collations peuvent varier. Préserver plats mélangés, composants séparables, variantes, productions, restes et ajustements manuels. Les calculs restent déterministes ; les propositions et modifications de menus exigent aperçu et confirmation.

## Fiches alimentaires et corrections guidées — 0.13.0

Les champs essentiels restent visibles : valeurs nutritionnelles pour 100 g, coefficient poids cuit/cru, densité, poids de la cuillère à café, cuillère à soupe, scoop de 60 ml et pièce. La cup de 240 ml complète les mesures de contenants. Marque/autres noms et courses/conditionnement sont repliables. Un seul mode de conditionnement est affiché : quantité par paquet ou unité nommée ; magasin et classement du foyer sont conservés.

Une densité ou une mesure de contenant connue calcule les autres selon les volumes demandés : 5/15/60/240 ml. Les champs calculés portent leur référence ; seuls les poids explicitement saisis sont enregistrés comme mesures pour permettre un recalcul ultérieur. Le poids d’une pièce et le coefficient de cuisson ne se déduisent pas d’un volume. Les valeurs explicites restent prioritaires. En cas de contradiction, les mesures sont conservées et un écart avec la densité est signalé (plus de 5 %, avec tolérance de 0,1 g). La référence de calcul est déterministe : densité, puis café, soupe, scoop, cup ; les conversions directes propres à chaque unité priment toujours. Aucun arbitrage de données réelles ni aucune moyenne externe appliquée automatiquement. Les décisions produit par produit et rendements de cuisson restent à valider par l’utilisateur.

Depuis une erreur nutritionnelle par ingrédient, un bouton ouvre l’aliment au nutriment ou à la mesure à corriger ; une préparation liée reste accessible. Les apports du catalogue de recettes sont actualisés après correction enregistrée. Les aliments communs gardent le circuit de proposition pour les membres et de validation par l’administrateur. Le poids d’une pincée disparaît de la saisie, des filtres de champs manquants et des choix de revue/groupage. Les conversions historiques masquées sont conservées. Les pincées restent dans les ingrédients et les courses, ne bloquent plus le coefficient ou le poids servi faute de conversion, et ne bloquent pas la production faute de poids ; aucun grammage ni débit de stock n’est inventé. Les autres conversions manquantes restent signalées et aucune valeur nutritionnelle absente n’est changée en zéro.

460 tests complets locaux réussis. Tests ciblés : parcours de correction et enregistrement du vrai formulaire, conditionnements exclusifs, mesures calculées réactives sans écrasement, cohérence avec les conversions serveur, conservation des valeurs absentes/historiques, recette à services séparés avec pincée, courses, production et stock fictifs. Vérification visuelle locale non réalisée : le navigateur intégré ne joint pas le serveur local. Pas de migration. Aucun accès à Unraid/Nginx ; déploiement par l’utilisateur. Contrôles et publication à vérifier dans la PR de livraison.

## Apports des variantes et cohérence du batch cooking — 0.12.0

Sur une recette modulable, Apports selon les choix ouvre une comparaison consultative depuis la fiche. La fenêtre de choix avant Cuisiner ou Planifier affiche aussi les apports de la combinaison sélectionnée dès le changement d’une protéine, d’une saveur ou d’un topping. Calories par portion/pièce/tranche ou pour 100 g/ml, badge de densité calorique et macronutriments utilisent les quantités, états et coefficients réels de la recette ; aucune moyenne ni remplacement de valeur absente par zéro. Les badges du catalogue portent la mention par défaut. L’éditeur d’une recette existante propose une comparaison de sa version enregistrée : enregistrer les nouvelles quantités/ingrédients avant de les comparer. Les réponses tardives d’un ancien choix sont ignorées. La comparaison GET ne crée ni recette, ni déclinaison, ni repas ; seule l’utilisation explicite d’une combinaison conserve le mécanisme d’instantané existant. Les membres du foyer peuvent comparer.

Les préparations Hors menus prévues mais non produites apparaissent maintenant aussi dans leur groupe de production, notamment le batch cooking, sur la plage choisie. Elles portent un libellé Hors menus et gardent leur quantité explicite et la confirmation de production. Une semaine partielle vide ne masque plus le premier hors menus planifié : le choix par défaut tient aussi compte de ces dates. Les courses utilisaient déjà ces demandes : l’affichage ne les additionne pas une seconde fois au moteur des besoins. Après confirmation, la préparation quitte les tâches à faire et son lot est ajouté une seule fois au stock. Les autres catégories conservent la période générale des courses.

Quand une modification de recette a conservé une ancienne version pour protéger les lots, les cartes de préparation concernées et le message d’enregistrement proposent Actualiser les repas à préparer. L’aperçu indique source, nouvelle recette, dates et personnes de la plage choisie. Les quantités identiques ou convertibles par une équivalence explicitement déclarée sont préremplies ; sans équivalence d’unité, l’utilisateur doit saisir la quantité. Un découpage incompatible en parties reste à reprendre manuellement dans le calendrier. L’application est transactionnelle et refuse un aperçu périmé. Elle conserve les dates, participants, autres recettes et repas déjà préparés/utilisés ; les lots et l’historique restent liés à leur ancienne recette. Les besoins, calendrier et courses sont ensuite recalculés. Les préparations hors menus déjà planifiées ne sont pas automatiquement réécrites par cette mise à jour des repas. Une simple modification de recette actualise aussi les vues de besoins et courses.

Aucune migration ni nouvelle règle de portions. Aucun accès à Unraid ni Nginx ; déploiement par l’utilisateur, référence 0.3.32 conservée. Validation : aperçu comparé aux déclinaisons réellement résolues, avec ingrédients liés, service séparé, absence de topping, conversions et nutriments manquants ; lecture sans création et droits du foyer ; mise à jour de repas, équivalences explicites, saisie manuelle, ancien aperçu refusé, historiques/lots conservés et courses actualisées. Chrome local sur données fictives : comparaison poulet/bœuf avant planification, hors menus de 12 portions visible puis produit une seule fois dans le batch, ancienne recette basculée après vérification des quantités. Inspection à 1440/900/390 px ; pas d’appareil physique. 451 tests complets réussis. Publication finale consignée dans la PR fonctionnelle.


## Planification multiple, copies de journées/semaines et actualisations stables — 0.11.0

Dans Recettes → Planifier, les périodes proposées sont Cette semaine (lundi–dimanche), La semaine prochaine, Les deux prochaines semaines (les deux semaines complètes à partir du prochain lundi) et Ce mois (mois civil actuel). Les dates exactes sont affichées et restent modifiables avec Autres dates. Le moment du repas filtre les créneaux libres selon les moments de la recette. Plusieurs dates se cochent ensemble, par exemple mercredi et samedi au dîner. Les personnes, variantes, portions et compléments sont vérifiés une seule fois dans le formulaire habituel, puis copiés à l’identique sur toutes les dates ; aucun recalcul propre à une date future n’est inventé. La liste des cibles reste visible et les champs date/moment sont protégés pour une sélection multiple. Pour une seule cible, la date et le moment restent ajustables.

Dans le calendrier, Dupliquer la journée figure dans chaque en-tête de jour ; Dupliquer la semaine se trouve dans la barre de navigation. Choisir source et destination affiche les dates, moments, noms des recettes et nombres de personnes avant confirmation. Pour les semaines, les dates se calent sur le lundi. Les recettes, instantanés de variantes, parties séparées, compléments, personnes, notes et quantités sont conservés. Les états préparé, avis et mouvements de stock ne sont pas copiés : le moteur habituel réserve ensuite les stocks disponibles pour les nouveaux repas. Aucun repas existant n’est écrasé. Si un créneau cible est occupé, toute l’opération est refusée ; si la source change après l’aperçu, un nouvel aperçu est requis. Les enregistrements multiples sont transactionnels et leur identifiant persistant empêche un double ajout après un délai réseau dépassé ou un nouvel essai. Gestionnaires uniquement, dans le foyer actif.

Le calendrier n’est plus reconstruit toutes les minutes : le contrôle périodique n’actualise qu’au changement de jour, sans interrompre un formulaire. Les lectures simultanées sont partagées ; le catalogue et une vue de calendrier récente sont réutilisés pendant au plus une minute. Une écriture invalide immédiatement cette fraîcheur. Les résultats tardifs d’une ancienne demande de semaine sont ignorés. Une actualisation ne retire plus la liste ou la semaine déjà affichée ; un échec laisse les données visibles et affiche un message. Le délai de lecture passe de 8 à 30 secondes. Le catalogue charge les données alimentaires et recettes en groupe (trois requêtes, cinq avec préparations imbriquées), au lieu de relire chaque recette et chaque sous-préparation séparément. DTO, nutrition, coefficients et calculs inchangés.

Migration additive 20261115_planning_operations.sql : journal privé par foyer des opérations, avec droits et sécurité de ligne. Aucun menu ni stock existant n’est réécrit. Référence fonctionnelle 0.3.32 conservée. Aucun accès à Unraid ni Nginx ; déploiement par l’utilisateur.

Validation : tests de périodes et changement d’année, double mercredi/samedi, atomicité et rejeu, collisions et source modifiée, refus d’un profil inactif sans copies partielles, rôles et isolation HTTP, équivalence du catalogue groupé avec les lectures individuelles et bornage du nombre de requêtes. Chrome local sur données fictives : sélection de deux dates, formulaire commun, journée puis semaine copiées, minute sans rechargement et erreur réseau sans disparition du catalogue ; inspection PC/tablette/mobile à 1440/900/390 px. 436 tests complets réussis. Publication finale consignée dans la PR fonctionnelle.


## Planifier depuis les recettes et cuisiner depuis le calendrier — 0.10.0

Dans le catalogue, les gestionnaires disposent de Planifier. Choisir une plage (63 jours maximum) affiche seulement les créneaux libres parmi les quatre moments actuels, en respectant les moments adaptés de la recette. La recette et ses éventuels choix de variantes sont transmis au formulaire de repas ; les personnes, portions et compléments restent à vérifier avant Enregistrer. Le catalogue et ses filtres restent ouverts après l’enregistrement. Le serveur protège aussi le créneau sous verrou d’inventaire : s’il a été pris entre-temps, aucun repas existant n’est remplacé. L’ancien ajout explicite de plusieurs repas sur un créneau reste inchangé.

Décision utilisateur : pas de nouvelles cases boisson/dessert dans les recettes. Le dialogue propose les catégories du foyer (boisson, sauce, dessert, accompagnement, etc.) et Un autre plat. Cocher ajoute une ligne de choix au même repas, jamais une recette choisie automatiquement. Les sauces déjà intégrées comme ingrédients restent dans la composition ; aucune sauce n’est déduite du nom d’une salade ou de pancakes. Les catégories personnalisées et les règles commun/individuel existantes sont conservées.

Le bouton Cuisiner des cartes du calendrier permet de choisir une des recettes réellement présentes, puis Ce repas uniquement, Cette semaine, Cette semaine et la suivante ou Ce mois. La semaine commence le lundi du repas sélectionné ; les deux semaines comprennent la suivante ; le mois est le mois civil de ce repas. Les dates exactes, le nombre de repas concernés, les quantités prévues, couvertes par le stock et à préparer sont affichés avant ouverture de Cuisiner. Les recettes en parties séparées sont regroupées une seule fois. La combinaison de variante du menu reste conservée, sans nouvelle question qui modifierait ses ingrédients.

Les besoins sont recalculés sur toute la plage, dans l’ordre des repas et avec le stock physique, les réservations et les lots minimums du moteur existant. Aucune somme naïve de résultats hebdomadaires. Les quantités des parties de service restent indépendantes. Les recettes non suivies en stock peuvent être consultées avec les quantités des menus, sans être transformées en productions suivies. Après production, besoins, calendrier, accueil et stocks sont actualisés ; la période de la liste de courses reste inchangée.

Ce repas uniquement réserve réellement le lot au repas sélectionné : un déjeuner ne prend pas les portions destinées au dîner du même jour. Le lot et ses éventuels sous-lots partagent ce ciblage ; un surplus devient disponible après le jour ciblé. Déplacer le repas fait suivre la réservation à sa nouvelle date. Les productions sur une plage gardent la priorité chronologique dans cette plage. Le ciblage fait partie du contrôle de rejeu : une même requête ne peut pas être réutilisée pour un autre repas. Dans le stock, le lot indique sa réservation à un repas précis.

Migration additive 20261115_target_meal_production.sql (lien facultatif du lot vers le repas). Les anciens lots restent sans ciblage précis et gardent leur fonctionnement. Menus, historique, formules de portions et de nutrition, choix de variantes et droits existants conservés. Aucun accès à Unraid ni Nginx ; déploiement par l’utilisateur. Référence fonctionnelle 0.3.32 conservée.

Validation : 429 tests complets réussis, dont périodes/DST/frontières de mois et d’année, créneau devenu occupé, stock unique sur plusieurs semaines, lot minimum, ciblage dîner, rejeu, déplacement du repas, sous-lots séparés, recettes non suivies, droits et isolation des foyers. Chrome local sur données fictives : planification depuis le catalogue avec sauce/boisson/autre plat, repas occupé conservé, deux personnes et second plat, confirmation dans le catalogue, sélection du calendrier et production ciblée enregistrée. Inspection PC/tablette/mobile à 1440/900/390 px ; pas d’appareil physique. Références de publication finale dans la PR fonctionnelle.


## Listes de choix et recettes modulables — 0.9.0

Décisions confirmées le 15 novembre : une recette de base avec plusieurs groupes indépendants, pour tous les types (plats, desserts, boissons, sauces, etc.). Exemples : Bowl → légumineuse + protéine ; Flan → saveur + topping. Les listes sont réutilisables et modifiables dans le foyer. Tous leurs ingrédients doivent référencer le catalogue alimentaire ; aucun aliment textuel n’est inventé. La même combinaison est utilisée pour les personnes du repas, avec les portions adaptées par le moteur existant.

Dans Recettes, « Listes de choix » crée, renomme, modifie ou archive les listes. L’éditeur d’une recette permet d’attacher une liste à une ligne d’ingrédient, nommer ce groupe, régler les quantités/unités/états de chaque option et autoriser « Sans cet ingrédient ». Une recette peut avoir plusieurs groupes ; les autres ingrédients restent communs. Le choix par défaut correspond à la ligne existante. Les nouvelles options reprennent la quantité/unité de cette ligne pour préremplissage, sans garantir une équivalence nutritionnelle : vérifier avant enregistrement. Les coefficients restent ceux des fiches alimentaires et des règles d’état déjà livrées.

Une liste est indépendante de ses usages : modifier ou archiver la bibliothèque ne réécrit pas les recettes ni les repas. Dans chaque recette, « Actualiser les choix depuis la liste » reprend volontairement la liste courante, conserve les quantités des options déjà configurées et demande de vérifier les nouvelles. Les listes privées ne sont pas publiées avec leurs identifiants de foyer ; le partage d’une recette transmet ses choix et tous les aliments nécessaires, et l’import garde les références du catalogue.

Le choix est demandé avant Cuisiner hors menus, la planification d’un repas, la production directe ou la planification d’une préparation hors menus. Plusieurs choix du dessert s’appliquent à tous les participants. « Modifier les choix » permet de changer la combinaison du repas. Les ingrédients retenus déterminent nutrition, unités, grammes servis, courses, stocks et productions. Une information nutritionnelle absente reste signalée ; aucun zéro n’est inventé.

Les combinaisons ne sont jamais générées en masse. Seule une combinaison effectivement choisie crée un instantané interne réutilisé pour les mêmes choix et version de recette. Cet instantané garde les lignes et quantités choisies ; une édition future de la recette ou des listes ne le modifie pas. Les données du catalogue restent la source des noms, nutriments et conversions, comme ailleurs dans l’application. Les instantanés sont cachés du catalogue, des suggestions libres et du partage en lot ; ils restent visibles dans les repas, préparations et stocks qui les utilisent. Le serveur refuse deux combinaisons différentes d’une même recette de base dans un même repas.

Les listes sont privées au foyer, lisibles par ses membres et gérées par ses gestionnaires ou l’administrateur de l’application. Les droits des recettes restent inchangés ; un membre peut choisir une combinaison pour consulter Cuisiner sans modifier les stocks. Les instantanés de composition ne sont pas des fiches à éditer : modifier la recette de base ou changer les choix du repas.

Migration additive 20261115_recipe_choices.sql : listes, références aux aliments (suppression protégée), groupes et identité des instantanés. Les recettes sans choix et tous les menus, lots, stocks et calculs existants sont conservés. Aucune conversion automatique des quelque 200 recettes ni fusion/suppression. La référence 0.3.32 reste figée. Aucun accès à Unraid ni Nginx ; déploiement par l’utilisateur uniquement.


## Éditeur de recette en fenêtre et onglets — 0.8.0

La création, la modification, la duplication et la vérification d’un brouillon importé ouvrent maintenant une fenêtre modale centrée, au lieu de descendre sous la liste. Quatre onglets regroupent les champs : Informations (nom, description, type, moments, source), Ingrédients (rendement, service et lignes), Préparation (temps, difficulté, étapes et validation de relecture) et Réglages (production, lot minimum, équivalences et avis).

En-tête, navigation et enregistrement restent visibles pendant le défilement du contenu. Les saisies sont conservées entre les onglets. La validation ouvre l’onglet du premier champ invalide, y compris les champs dans un volet replié. Les onglets se pilotent aussi au clavier. Fermer une saisie modifiée demande de confirmer l’abandon ; un enregistrement en cours bloque les modifications et les doubles envois. Après fermeture, la position dans la liste et le focus sont restaurés.

Les fiches aliments s’ouvrent au-dessus de la recette sans perdre sa saisie. Une préparation maison liée se consulte dans la fiche Cuisiner au-dessus de l’éditeur. Les imports conservent leur texte original. Tous les champs, les droits, les calculs, les menus, les productions et les historiques sont conservés. Aucun changement de schéma ni accès à Unraid ou Nginx ; déploiement par l’utilisateur uniquement.

Validation : parcours Chrome sur données fictives (modification, création, brouillon importé, saisies entre onglets, champ invalide masqué, fiche aliment imbriquée, abandon protégé et position de la liste). Inspection visuelle à 1280, 900, 390 et 320 px ; pas d’appareil physique. 416 tests complets réussis. Les contrôles GitHub et la vérification de publication sont consignés dans la PR de cette version.

## Avis facultatifs par recette — 0.7.2

Dans Modifier une recette, la case « Autoriser les avis » permet de désactiver la notation pour cette recette dans le foyer actif, par exemple un café ou un skyr. Elle est activée par défaut ; aucune désactivation n’est déduite du nom. Les personnes autorisées à modifier la recette peuvent changer ce réglage. Une recette désactivée ne figure plus dans les suggestions à noter, le classement local, les filtres par avis ni les étoiles de la fiche Cuisiner. Le serveur refuse aussi un nouveau vote direct.

Les notes déjà enregistrées sont conservées et redeviennent visibles après réactivation. Le choix reste privé au foyer, n’est pas exporté avec une publication et n’est pas imposé au foyer qui importe une recette. Une duplication conserve le choix de la recette source ; un nouveau brouillon démarre avec les avis activés. Migration additive `20261112_recipe_rating_enabled.sql`, sans réécriture des menus, stocks, quantités ni avis existants.

Validation : 412 tests complets réussis. Chrome local sur données fictives : désactivation dans le vrai formulaire, enregistrement, réouverture avec choix conservé et disparition des avis ; inspection visuelle à 1280 et 390 px. Les contrôles et la vérification de publication sont consignés dans la PR de cette version. Aucun accès à Unraid ni Nginx ; l’utilisateur seul déploie.

## Notation des recettes historiques — 0.7.1

Certaines recettes historiques (notamment les boissons ajoutées par la migration 0009) possèdent un identifiant PostgreSQL issu d’un MD5, sans bits de version/variante RFC. La notation les refusait avec le message trompeur « Choisis une note entière entre 1 et 5 ». La validation du seul identifiant recette des votes accepte désormais ces UUID au format canonique. Les notes restent des entiers de 1 à 5 ; participation au repas, date, foyer et identité du compte restent contrôlés. Plusieurs recettes peuvent être notées à la suite, puis la note modifiée ou retirée sans double vote.

Aucune migration, réécriture des identifiants, modification des calculs, des menus, des stocks ou des historiques. Aucun accès à Unraid ni Nginx ; déploiement par l’utilisateur uniquement. Validation : 410 tests complets réussis, dont une reproduction qui échouait avant correction. Vérification dans Chrome local temporaire : quatre recettes fictives notées successivement, modification et retrait d’une note, trois votes restants confirmés côté serveur. Publication de la 0.7.1 vérifiée après fusion (voir PR #192).

## Recettes : cartes et droits — 0.7.0

Les badges kcal, moyenne des avis, whey et validation sont superposés à la photo. Cuisiner reste l’action principale ; le menu ⋯ regroupe les actions secondaires et ouvre les réglages rapides à la demande. Grille/liste, nombre de colonnes et pagination sont conservés. Recherche, type, moment et relecture tiennent dans une barre compacte ; service, données manquantes et avis restent dans Plus de filtres. Les filtres actifs s’effacent individuellement ou ensemble. Présentation responsive PC, tablette et mobile.

Photo et duplication sont réservées à l’administrateur de l’application ou au gestionnaire du foyer actif. Modifier, renommer, supprimer et régler une recette sont également permis à son créateur. Ces droits sont contrôlés côté serveur dans le foyer actif, pas seulement par masquage des boutons. Le créateur réel des nouvelles recettes est enregistré depuis la session ; il n’est pas déduit pour les anciennes recettes, qui restent gérées par les administrateurs/gestionnaires. Une copie privée importée appartient à son importateur ; l’identité du créateur ne circule pas dans les publications. Les nouvelles versions structurelles conservent le créateur d’origine. Les suppressions restent soumises aux protections des références existantes.

Les calculs des portions, menus, stocks et historiques restent conservés. La référence fonctionnelle 0.3.32 reste figée. Aucun accès à Unraid ni Nginx. Contrôles : 409 tests réussis et parcours Chrome local sur données fictives aux trois formats ; vérification des droits directs par API, des copies importées et de l’isolation des foyers.


## Fiche Cuisiner, étapes et validation de relecture — 0.6.0

La fiche Cuisiner adopte une présentation éditoriale Encre framboise : photo ronde, repères de temps, mode de cuisson/température, difficulté et moyenne des avis ; ingrédients cochables à gauche et étapes numérotées à droite sur PC, puis une colonne sur mobile. Les quantités et les modes menus/hors menus restent dans « Ajuster ». Les enregistrements de productions, réservations, sources et publications Instagram sont conservés.

L’éditeur propose préparation, repos/pause et cuisson en minutes, température en °C, mode de cuisson et difficulté choisie (non renseignée, facile, intermédiaire, difficile). Une étape par champ, avec ajout, suppression et déplacement. Le texte historique reste intact en base jusqu’à une édition ; il se présente automatiquement en étapes sans supprimer son contenu. Les valeurs absentes restent non renseignées. Les temps exprimés explicitement dans le texte peuvent préremplir l’éditeur sans être inventés.

Le rappel de préchauffage est affiché seulement pour le four, avec durée et température renseignées, sans repos déclaré ou mentionné dans les étapes, et sans instruction de préchauffage existante. Il n’est pas enregistré comme une nouvelle étape et ne modifie pas la recette. Les durées de cuisson ne sont pas multipliées avec les ingrédients.

Imports texte, archives Norish/Tandoor et parsing IA transmettent étapes et informations de préparation au même éditeur de brouillon. L’IA produit directement une liste d’étapes ; la version texte compatible est reconstruite sans payer deux sorties identiques. Les durées et difficultés absentes ne sont pas déduites. Le temps d’attente ambigu de Tandoor est conservé dans l’original et signalé à la vérification, sans le transformer arbitrairement en cuisson ou repos (contexte du format : https://github.com/TandoorRecipes/recipes/discussions/1790).

« Recette validée » est un repère manuel de relecture, jamais un verrou. Toutes les recettes existantes commencent non validées. La coche est conservée lors des modifications et peut être retirée ; ingrédients, quantités, rendement et étapes restent modifiables. La liste possède un filtre Toutes / Non validées / Validées, mémorisé dans le navigateur, et un badge sur les fiches validées. Une duplication ou une importation dans un autre foyer repart non validée ; la validation locale n’est pas publiée avec la recette.

Les colonnes ajoutées n’altèrent ni les menus ni les stocks et ne recalculent pas les portions. La release fonctionnelle 0.3.32 reste conservée. Aucun accès à Unraid ni Nginx.

## Comptes, catalogue commun et avis — 0.5.0

Les écrans Comptes et foyers séparent Mon compte, Mon foyer et Administration de l’application. Mes accès affiche le rôle global, le foyer actif et le rôle dans ce foyer. Un gestionnaire est aussi membre. L’administrateur peut associer directement un compte, un rôle et un profil dans chaque foyer depuis la gestion des foyers ; les derniers administrateur et gestionnaire actifs restent protégés.

Tous les aliments existants et nouveaux sont communs par défaut, quelle que soit leur provenance. Les stocks, magasins, formats et unités d’achat restent propres au foyer. Les nouvelles fiches peuvent être ajoutées par les gestionnaires ; les modifications de définitions existantes sont réservées à l’administrateur. Les autres utilisateurs proposent une correction depuis la fiche. L’administrateur compare avant/proposé dans Partage et démarrage, puis accepte ou refuse. Une proposition ne change rien avant validation ; une fiche modifiée depuis la proposition provoque un conflit explicite. Aucune valeur nutritionnelle n’est inventée et aucun doublon alimentaire existant n’est fusionné automatiquement.

Le partage des recettes possède une recherche et une sélection multiple, y compris tous les résultats filtrés. Publication en lot, import en lot et création directe d’un package depuis la sélection : jusqu’à 500 recettes par package ou requête serveur. L’interface publie par groupes de dix avec progression, pour éviter les délais des gros catalogues. Une publication existante est mise à jour sans en créer une nouvelle ; les copies privées déjà importées restent indépendantes. Les aliments communs sont réutilisés par identifiant à l’import. Un package contient des recettes, pas des rôles ni un second catalogue d’aliments.

Chaque compte lié à un profil peut donner de 1 à 5 étoiles aux recettes d’un repas passé auquel il participe. Une seule note par compte, repas et recette ; la modifier remplace le vote. Les parties séparées d’une recette ne créent pas plusieurs votes. Un autre repas autorise un nouvel avis. Les copies partagées conservent une identité de notation commune ; seules la moyenne et le nombre d’avis sont publics, pas les participants ou leurs votes individuels. Les cartes affichent un badge et un filtre permet de retrouver les notes de 4 étoiles et plus, de moins de 3 étoiles ou les recettes non notées. L’accueil montre les recettes les mieux notées et les derniers repas à noter ; le détail du repas permet aussi de voter.

Le calcul des portions, les menus et les lots existants restent conservés. La référence 0.3.32 reste figée ; un retour avant la gestion des comptes exige la sauvegarde de base antérieure. Aucun accès à Unraid ni Nginx.

## Modèle comptes et foyers validé — 11 novembre 2026

Un compte possède un rôle global d’administration et une appartenance distincte à chaque foyer, avec le rôle gestionnaire ou membre et un profil personnel facultatif. Les profils sans compte sont conservés. Le gestionnaire gère les données du foyer ; le membre consulte les données communes et modifie son profil. L’administrateur gère les comptes et foyers, puis rejoint explicitement un foyer pour en gérer les données.

Tous les aliments sont communs par défaut. Les corrections de leurs définitions sont validées par l’administrateur. La publication des recettes reste volontaire ; leur import crée une copie privée et réutilise les aliments communs. Les packages officiels sont composés par l’administrateur à partir des recettes publiées. Les données de menus, profils et stocks restent privées.


Dans Administration, « Catalogue à compléter » regroupe les fiches alimentaires en liste simple : valeur actuelle, estimation éditable, provenance et sélection. Les estimations de cuisson s'appliquent uniquement aux fiches que l'utilisateur choisit de valider ; elles ne changent pas les portions déjà enregistrées dans les menus.

Une ligne d'ingrédient indique désormais si l'aliment est servi cru, cuit à partir de sa quantité crue ou ajouté déjà cuit. Le coefficient de cuisson appartient à la fiche aliment et ne s'applique que dans le deuxième cas. Les recettes historiques gardent leur calcul antérieur jusqu'à vérification dans l'éditeur.

La version 0.3.16 ajoute des catégories alimentaires indépendantes des rubriques de courses, un filtre par donnée manquante et une édition groupée avec aperçu et provenance. Les valeurs estimées de cuisson et de mesure ne sont pas appliquées automatiquement.

Une scoop correspond par défaut à 60 ml. Pour la whey, 30 g par scoop est une estimation de secours, tandis qu'un poids pesé dans la fiche aliment ou une densité connue prévaut. Le calcul n'invente pas une masse pour les autres poudres.

Le catalogue alimentaire peut être exporté en CSV depuis la page Aliments, avec identifiants, valeurs et réglages d’achat du foyer sélectionné. L’export porte sur toutes les fiches, sans modifier les données. Il prépare une vérification documentée des champs manquants et un futur classement par catégories alimentaires.

## Règles courantes depuis 0.3.13

Le coefficient poids cuit / poids cru appartient à la fiche aliment. Il est prioritaire sur les anciens coefficients des lignes de recettes ; une valeur absente conserve le calcul historique. Les contradictions anciennes sont listées dans Administration et demandent une décision de l'utilisateur. Les grammes cuits des menus déjà enregistrés et les stocks historiques ne sont pas réécrits ; les ingrédients et courses restent en quantités crues. Les conversions entre deux aliments distincts servent séparément aux achats.

Les catégories de repas sont configurables par créneau et peuvent être communes ou individuelles selon le créneau. Pâtisserie commune au petit-déjeuner et individuelle à la collation ; entrée et laitage facultatifs ; accompagnement, sauce et assaisonnement conservés. Le rôle technique reste un champ de compatibilité des repas historiques et n'est plus présenté comme un choix métier. Les proportions d'assiette d'Administration servent à la proposition initiale des recettes séparées. L'ajustement calorique retire un dessert entier avant de réduire les féculents séparés par pas de 10 g ; il conserve le plat principal et la part viande/poisson. Un plat indivisible reste entier et peut dépasser le plafond du repas. Les protéines sont une indication, sans seuil automatique de 40 g par repas. Le rééquilibrage quotidien donne un aperçu à valider ; aucun rééquilibrage hebdomadaire automatique. Le compte épargne montre le dépassement résiduel. Les menus enregistrés ne sont recalculés que sur demande explicite.

Les sections historiques ci-dessous documentent aussi les règles des versions antérieures ; les règles courantes ci-dessus priment lorsqu'elles diffèrent.

La présentation utilise les couleurs du logo lapin sur des fonds doux. La navigation s’adapte au téléphone, à la tablette et au PC. Les cartes de recettes, repas et préparations montrent la photo disponible, ou le logo en repli. L’accueil conserve la semaine civile de sept jours et quatre créneaux ; sur téléphone, le jour se choisit dans la semaine.

Ce document décrit le produit cible. Pour les fonctions effectivement livrées, consulter [l'état actuel](STATUS.md) et [le cahier de reprise](REPRISE.md). Les règles de planification ci-dessous sont complétées par [le fonctionnement kcal actuel](MEAL-ENERGY.md).

## Préparations, réservations et sorties de stock

Une préparation supplémentaire se planifie hors menus avec une date et une quantité respectant le minimum propre à la recette. Ses ingrédients sont à acheter dès la planification et son surplus prévu peut couvrir les menus suivants. Elle ne devient du stock physique qu’après confirmation de la fabrication ; l’annulation du lot remet la préparation à faire.

Une préparation déjà fabriquée peut être réservée aux menus d’une plage de dates. Les repas prêts sont reconnus à partir du stock réel, dans l’ordre des dates et créneaux ; chaque partie d’un service séparé doit être couverte. Le stock réservé reste physiquement présent jusqu’à la fin du jour du repas (Europe/Paris), puis ses portions sont retirées automatiquement, sans nouvelle déduction des ingrédients bruts. Les sorties sont idempotentes et rattrapées après redémarrage ; les menus antérieurs à l’activation restent préservés. Une annulation restitue les sorties et suspend l’automatisme pour ce repas. Ce mécanisme ne constitue pas un journal nutritionnel de consommation réelle.

## Objectif

Aider un foyer à décider quoi manger, en quelle quantité pour chaque personne, quoi acheter et quoi fabriquer à l'avance. Le logiciel affiche les apports calculés à partir des aliments réellement utilisés sans demander de journal alimentaire après les repas.

Ce produit aide à organiser les repas. Il ne diagnostique pas, ne prescrit pas et ne transforme pas une estimation en conseil médical.

## Présentation et formats

Depuis la 0.2.89, la charte validée est **Magazine culinaire · Encre framboise**, en mode clair : fond rose très pâle, surfaces papier, encre sombre, accents framboise et titres à empattements. Navigation latérale sur PC, haute sur tablette, basse sur mobile avec accès Plus aux autres pages. Photos existantes valorisées et formulaires adaptés, sans changer les fonctions, les quantités ni les calculs. L’impression hebdomadaire conserve sa mise en page A4. Depuis la 0.2.90, la webapp est installable depuis le navigateur : identité lapin/cocotte, fenêtre autonome et guide iOS/Android/PC. Le site et l’app partagent le même serveur et la même authentification. Une connexion est nécessaire ; aucune nouvelle couche de cache hors ligne. Les mises à jour se chargent à la réouverture ou à l’actualisation, après enregistrement des saisies. Le hors-ligne et la synchronisation restent des évolutions distinctes.

## Personnes et objectifs

- Une personne du foyer est un profil alimentaire; elle n'a pas besoin d'un compte pour être planifiée. Les comptes servent à se connecter, les profils servent à planifier et suivre les personnes.
- Le profil conserve les données nécessaires aux estimations : date de naissance si renseignée, taille, niveau d'activité et historique daté de leurs changements.
- Le poids est saisi par l'utilisateur, avec une date pour chaque relevé. L'interface facilite un relevé hebdomadaire et affiche l'historique sans inventer ni extrapoler de mesures.
- Les besoins quotidiens estimés (dont le maintien énergétique) restent distincts des objectifs choisis ou validés. La méthode, les données d'entrée, l'origine, la date d'effet et l'état de validation sont visibles et historisés.
- Aucun objectif de perte de poids n'est calculé ou proposé automatiquement à un mineur; aucune estimation ne s'applique sans validation de l'utilisateur.
- Les préférences, exclusions et allergies sont des informations distinctes des comptes et permissions.
- Les profils de développement et de test sont synthétiques. Les informations de santé réelles restent hors Git, des images Docker, des journaux et des fixtures.

## Catalogue alimentaire

- Une seule liste globale à l'instance; Ciqual est une source d'import initiale, pas une deuxième base consultée à l'exécution.
- Chaque aliment a un identifiant stable, un nom canonique, des alias, des valeurs nutritionnelles pour 100 g, leur provenance et les champs inconnus explicitement vides.
- Les fiches sont corrigibles; les produits de marque sont ajoutables depuis leur étiquette. La fusion guidée des doublons a été retirée des travaux prévus ; cette ancienne intention ne déclenche pas de chantier.
- Les équivalences d'unités dépendent de l'aliment: g et ml ne sont pas interchangeables sans densité; une pièce ou une cuillère peut avoir un poids seulement si une équivalence documentée existe.
- Les recettes et recherches utilisent le même identifiant alimentaire et affichent le nom canonique. Aucun champ de nom libre parallèle ne sert au calcul.
- Administration permet de définir, pour le foyer, un rendement explicite entre un aliment de départ (sec/cru) et le produit obtenu (cuit/égoutté). Le coefficient décrit le poids obtenu par gramme de départ. Il suggère le coefficient de cuisson de cet ingrédient et sa conversion inverse peut alimenter les courses ; une règle d’achat explicite prime. Les recettes existantes ne sont pas réécrites.
- Le catalogue reste dans le flux normal de la page, avec pagination haute et basse, tailles de 25 à 250 fiches et lignes compactes sur ordinateur. La sélection groupée porte sur la page ou les résultats filtrés et passe par un aperçu ; toute fiche liée à une recette, un stock, un achat ou une conversion est protégée.

## Courses et unités d’achat

Les règles d’achat sont propres au foyer. Une fiche aliment peut définir l’unité d’achat habituelle et son contenu (par exemple sachet de 500 g) ; les équivalences de recette connues convertissent les cuillères, pièces et autres mesures vers l’achat affiché. Les achats au format saisi directement sur une ligne restent prioritaires. Une préférence distincte peut lier un aliment de recette à un autre produit de courses avec une conversion explicite (par exemple pois chiches cuits égouttés vers pois chiches secs). Ces règles ne changent pas les ingrédients ni les apports de la recette. La page Aliments sert à consulter, modifier, ajouter, dupliquer et supprimer les fiches, avec protection des aliments référencés.

## Recettes et composition

- Depuis la 0.2.94, renommage direct du titre dans les vues grille et liste, validation ou annulation explicites. Les titres des parties liées suivent sans changer les ingrédients, quantités ni historiques.


- Depuis la 0.2.93, les coefficients de cuisson sont choisis par ingrédient dans l’éditeur et les réglages rapides, sans réglage global visible. Choix Semoule ×2, valeurs historiques préservées, préparations maison déjà cuites à ×1. Les coefficients estiment le poids ; ils ne multiplient pas les apports nutritionnels.


- Une recette inutilisée peut être supprimée explicitement, avec confirmation. Un menu ou un historique de production lié à la recette ou à une partie empêche la suppression pour préserver les références ; aucune suppression automatique de doublons.
- Les types de recette de base incluent Plat, Salade, Sauce, Boisson, Accompagnement et Dessert. L’administration du foyer permet d’ajouter des catégories de recette personnalisées et de choisir les créneaux où chaque catégorie peut être proposée.
- Au calendrier, le plat principal reste commun au repas. Chaque ajout complémentaire (accompagnement, boisson, sauce, dessert ou catégorie personnalisée) se choisit et se quantifie séparément pour chaque personne ; une quantité nulle signifie qu’elle n’en prend pas. Les rôles connus continuent d’appliquer leurs règles nutritionnelles et de calcul.
- Lorsqu’une recette est décomposée en protéines, légumes et féculents, ses lignes dérivées sont affichées comme composants liés à cette recette, et non comme de nouvelles recettes complémentaires. Les quantités restent ajustables par personne. Un changement de composition conserve les parties déjà utilisées avec les anciens repas et stocks ; seules les parties actives sont proposées aux nouveaux menus.
- Les salades peuvent être complètes ou vertes, servies comme plat ou accompagnement ; elles utilisent les mêmes modes de service et calculs que les plats.
- La ligne structurée de recette est: aliment, quantité, unité d'usage, état (cru/sec/cuit si pertinent), composant optionnel et variante optionnelle.
- L'import texte/URL crée un brouillon à examiner. Il ne crée pas silencieusement un aliment ni une correspondance.
- Les calculs nutritionnels proviennent exclusivement des lignes liées au catalogue. Les valeurs importées peuvent être conservées comme référence non vérifiée, jamais comme calcul validé.
- Une recette définit un ou plusieurs rendements explicites: muffin individuel, g de pâte fraîche, nombre de portions ou lot familial. Les variantes, comme avec/sans whey, sont distinctes.
- Un repas combine une ou plusieurs recettes et composants (protéine, féculent, légumes, sauce, dessert, etc.). Un petit déjeuner peut donc être 2 muffins + 100 g de skyr.
- Pour un plat composé, les quantités de chaque composant sont personnalisables indépendamment par personne. Un plat mélangé permet une attribution par poids, pièce ou fraction de rendement.
- Le total préparé, les quantités attribuées et les restes sont visibles et doivent s'équilibrer.

## Planification et objectifs

- Calendrier hebdomadaire sur écran ordinateur: 7 jours lisibles, créneaux visibles, navigation compacte et résumés par personne. Pas de colonne étroite avec défilement intérieur imbriqué ni de page interminable.
- Ajouter/modifier un repas se fait dans un panneau latéral ou une fenêtre compacte, en gardant la semaine visible.
- Chaque repas indique qui sera présent; le foyer entier n'est jamais supposé automatiquement.
- Le plan affiche par personne les portions et apports nutritionnels prévus, avec indicateurs de complétude et provenance.
- Les repères protéiques journaliers sont réglables par personne dans Administration et affichés par jour ; les repères kcal du résumé par personne sont comparés sur la semaine.
- Les totaux représentent des prévisions. L’utilisateur ne souhaite pas de saisie après repas ni de journal du consommé ; « Préparé » gère les stocks, pas un relevé nutritionnel réel.
- Les propositions de portions sont optionnelles, explicables, modifiables et limitées aux données connues. Elles ne s'appliquent jamais sans validation.

## Production en lots et stocks

- Depuis la 0.3.8, un stock suivi insuffisant ne bloque pas la production : les écarts restent en négatif et sont indiqués pour recomptage. Les ingrédients non suivis ne reçoivent pas de stock initial inventé. Les fabrications courantes utilisent seulement les parties actives ; les parties archivées conservent leurs anciens menus/lots. Les conversions et identifiants restent validés.
- Depuis la 0.3.7, une préparation déjà fabriquée peut être comptée par quantité physiquement restante avant réservations. Les écarts sont historisés, sans réécrire les lots ni rembourser les ingrédients ; besoins et stock prennent ce comptage en compte. Les réservations sont affichées séparément, avec le manque éventuel.
- Depuis la 0.3.6, le batch cooking peut être regroupé depuis une semaine choisie sur 1, 2 ou 3 semaines, ou sur toute la période des courses. La liste contient chaque recette une fois avec ses quantités cumulées ; un calcul unique de la plage partage le stock et les surplus de lots entre les repas. Une semaine partielle vide ne décale pas la sélection initiale. Les autres productions et les courses conservent leurs dates ; enregistrer une production actualise les besoins et le stock.
- Modes dédiés: usine à petits déjeuners, usine à pâtes fraîches, batch de repas.
- L'utilisateur choisit les recettes/variantes et le rendement visé (ex. 24 muffins ou 1,5 kg de pâte); l'application agrège les besoins d'ingrédients et tient compte du stock confirmé.
- Dans Administration, les types de production servent au classement et au suivi ; le minimum de lot et son unité se définissent sur chaque recette. Avec des équivalences explicites, le minimum peut être une unité métier différente du rendement : 1 pain entier peut correspondre à 350 g et à 10 tranches. Bagels (24 pièces) et pancakes (36 pièces) gardent leurs lots distincts même s’ils sont du même type. Si le besoin restant est inférieur au minimum, la préparation et les courses couvrent le lot complet ; le surplus est réservé aux menus suivants puis suivi en stock. Sans minimum configuré, la production reste calculée au besoin exact.
- L’administration du foyer est organisée en sept rubriques accessibles par onglets ; les types de production existants sont chargés dès son ouverture avant toute modification.
- Une session garde cible, quantités réellement produites, date, stockage, emplacement, étiquettes, et consignes de refroidissement/congélation/réchauffage saisies ou validées par l'utilisateur.
- Un mode explicite Hors menus — quantité libre permet de cuisiner le nombre de portions de la recette d’origine, notamment pour des invités, sans ajustement aux objectifs personnels. Il conserve les proportions de la recette et ne modifie pas les menus.
- La fabrication proposée depuis les menus couvre uniquement leurs quantités nécessaires, quel que soit le service : préparation entière ou viande/légumes/féculents séparés. Les ingrédients de chaque partie suivent son propre besoin ; aucun surplus n’est créé pour arrondir à une recette de base.
- Une production ajoute des lots de stock. Planifier un repas ne consomme pas le stock; seul un acte explicite d'utilisation le décrémente.
- Le stock à utiliser/décongeler prochainement et les écarts de rendement sont visibles.
- La whey est une option explicite d'une recette quand elle est adaptée; elle est traitée comme un ingrédient provenant de l'étiquette, sans promesse de brûle-graisse.

## Courses

- Les besoins de menus et de sessions de production peuvent alimenter une liste de courses, après révision explicite.
- Les mêmes aliments du catalogue sont consolidés; quantité exacte nécessaire et quantité d'achat arrondie au paquet sont distinctes.
- Le stock placard et congélateur confirmé est déduit. Grosses courses mensuelles, frais chaque lundi par défaut et achats en ligne mensuels sont séparables et configurables.
- Une substitution/variante reste visible; aucune liste n'est modifiée en ouvrant simplement un calcul.

## Interface

- Depuis la 0.2.92 : filtre par service, réglages rapides repliables du service/rendement et affectation explicite des ingrédients. Grille/liste et pagination 12/24/48/96, 1 à 4 colonnes PC plafonnées à 2 sur tablette et 1 sur mobile. Préférences mémorisées localement ; même validation et protection des historiques que l’éditeur complet.


- Ordinateur en premier, responsive ensuite.
- La page d'accueil répond rapidement à: quoi aujourd'hui, quoi décongeler, quels objectifs restent, prochaine session de production, courses à faire.
- Le calendrier est la vue principale: semaine entière visible à une largeur desktop courante, navigation par semaine, résumés nutritionnels simples et accès direct aux détails.
- Une impression hebdomadaire A4 paysage présente les menus et quantités par personne sur les sept jours, sans les prévisions et commandes de l’interface.
- Les recettes ont une fiche synthétique et un éditeur structuré. Chaque aliment n'est affiché qu'une fois comme nom canonique; la quantité et l'unité sont dans la même ligne.
- Recherche avant listes longues; filtres utiles et filtres persistants.
- Pas de scroll dans scroll dans les vues de planification. L'information secondaire se replie; les totaux et actions principales restent visibles.

## Évolutions produit à cadrer

La page Importer, les vignettes avec photos, les filtres de données manquantes, la réserve kcal, la webapp, les comptes/foyers et les listes réutilisables de variantes sont livrés. Les évolutions à cadrer sont recensées dans [TODO.md](TODO.md) et [AMELIORATIONS.md](AMELIORATIONS.md), notamment la planification assistée décrite ci-dessous. Le nettoyage du catalogue et le filtre des aliments inutilisés sont retirés des chantiers demandés.

## Planification assistée — demandes du 15 novembre 2026, non développées

- **Menus automatiques pour la semaine via l’IA** : proposer une semaine de menus à partir des recettes du catalogue, des profils et des réglages du foyer. Présenter les propositions avant leur ajout au calendrier ; conserver les repas déjà saisis.
- **Équilibrage automatique des semaines** : proposer un ajustement de la semaine selon les objectifs de chaque personne. Ce chantier est distinct du rééquilibrage journalier et des alertes hebdomadaires déjà livrés ; ses règles et son aperçu restent à définir avant développement.
- **Compléter une journée selon les kcal restantes** : proposer des recettes et quantités pour les créneaux encore libres, en tenant compte des repas déjà planifiés, du quota journalier de chaque profil, des ratios kcal configurés par repas et des stocks de préparations déjà produits. Exemple demandé : déjeuner et dîner renseignés → suggestions de petit-déjeuner et de collation adaptées au budget restant. Favoriser les stocks disponibles après réservations, sans les compter plusieurs fois ; conserver les plafonds de portions et les variantes choisies. Rendre visibles les écarts et laisser l’utilisateur choisir avant enregistrement.

Ces trois demandes sont inscrites au cahier d’améliorations ; elles ne sont pas encore développées. Leur ordre de réalisation reste à choisir.

Le nettoyage du catalogue, le filtre des aliments inutilisés et la fusion guidée des doublons sont retirés des chantiers à prévoir à la demande de l’utilisateur. Les outils du catalogue déjà livrés restent disponibles ; la fiabilisation des données nutritionnelles, conversions et mesures personnelles reste un sujet distinct.

## Jalons de validation

1. **Fondation:** catalogue global, profil synthétique, recette avec lignes alimentaires structurées, calcul nutritionnel vérifiable.
2. **Repas familial:** recette composée, personnes présentes, quantités indépendantes par composant, calendrier semaine desktop sans scroll vertical global.
3. **Prévisions et réserve :** objectifs datés, épargne glissante et occasions ; pas de journal de consommation.
4. **Production:** rendement unitaire, usine petit déjeuner et pâtes, sessions, inventaire congelé.
5. **Courses:** consolidation depuis menu et production avec déduction du stock et arrondi de paquets.

Chaque jalon aura des scénarios d'acceptation exécutables et une validation navigateur avant publication.

## Décisions de la session du 13 octobre 2026

- Les modes de service distinguent préparation entière, viande-légumes + féculents, et viande/protéines + légumes + féculents. Les grammes sont estimés depuis les ingrédients et coefficients explicites ; aucune pesée systématique après cuisson n'est demandée.
- Les nouveaux menus utilisent quatre créneaux : petit-déjeuner, déjeuner, collation de l’après-midi et dîner. Les anciennes collations du soir restent consultables. La répartition kcal reste modifiable dans Administration avec un total de 100 % ; le choix actuel est 20/40/10/30 %, sans figer ces valeurs pour le foyer.
- Les profils sont compacts et repliables dans Administration. Le calendrier garde les détails dans l'éditeur et affiche le cumul quotidien personnel en pied de journée.
- Les boissons et desserts peuvent être choisis individuellement. La duplication conserve les recettes, personnes, quantités et notes, sans recalcul implicite.
- Le calcul ne remplit pas les budgets à tout prix : plafonds de portions du batch et du petit-déjeuner, saisie manuelle possible et limites protéiques visibles.
- Le rééquilibrage des adultes passe par un aperçu : petit-déjeuner puis déjeuner/dîner si nécessaire. Les adolescents ne subissent pas cette réduction automatique ; une donnée inconnue ne devient pas un objectif implicite.
- Repère historique du 13 octobre, désormais livré en 0.2.42 : réserve glissante et occasions avec estimation globale par adulte. Le [brouillon](drafts/ENERGY-RESERVE.md) reste archivé et ne doit pas être réappliqué.
- L'utilisateur gère seul Unraid. Aucun accès, contrôle ou déploiement par l'agent n'est autorisé.

## Préparations comme ingrédients — 0.2.82

- Une ligne de recette référence soit un aliment canonique, soit une recette du même foyer, jamais une copie des apports de cette recette. Les compositions circulaires sont refusées.
- Le rendement de base reste la référence. Il peut être en tranches ; d’autres équivalences explicites sont facultatives : par exemple une fournée de 6 bagels et un pain de 20 tranches. Les grammes sont estimés depuis les ingrédients/coefficient de cuisson ou définis explicitement pour le lot complet. Pas de poids de tranche inventé, ni de volume supposé égal au poids.
- Le composant déjà préparé ne reçoit pas une seconde fois le coefficient de cuisson du féculent. Les services du plat restent indépendants.
- Pour les menus, les besoins directs et imbriqués partagent le même stock ; les menus antérieurs réservent en premier. Les matières premières correspondant aux manques alimentent les courses, et les composants suivis apparaissent dans les préparations à faire.
- Un composant suivi en stock doit être fabriqué avant le plat qui l’utilise. Son assemblage déduit la préparation terminée ; ses matières premières ont déjà été déduites à sa fabrication. Les sauces non suivies se préparent avec le plat et leurs ingrédients sont déduits à cette étape. Annuler restitue les mouvements d’origine, pas un calcul depuis une recette modifiée.
- Une recette référencée ne peut pas être supprimée. La modification d’un composant actualise les apports et poids de service de ses parents et leurs versions ; les menus déjà préparés restent protégés, y compris à travers plusieurs recettes. Les changements d’unité/format incompatibles avec un historique d’utilisation nécessitent une nouvelle variante.

## Unités pratiques et compensation calorique — 0.2.86

La 0.2.83 est la dernière référence fonctionnelle validée. Les calculs des 0.2.84 et 0.2.85 sont abandonnés. Le moteur initial et les proportions d’Administration ne sont pas modifiés : le calcul en grammes se fait d’abord pour chaque personne. Ensuite seulement, les parties à unité connue sont arrondies à l’entier positif le plus proche selon leur équivalence. Exemple : 84 g d’œuf à 50 g/pièce → 2 œufs ; 86 g de pain à 35 g/tranche → 2 tranches. Ces masses sont des équivalences déclarées, pas des constantes appliquées à tous les aliments.

La partie en grammes (légumes/soupe en priorité ; sinon l’unique partie libre) compense l’écart **calorique** : nouvelle quantité = ancienne quantité − somme des écarts kcal des unités / kcal par gramme de soupe. Le total calorique de la proposition initiale est conservé ; les proportions finales peuvent donc varier légèrement. Aucun maintien forcé du poids total ni des pourcentages après arrondi. Les protéines sont recalculées depuis les quantités obtenues.

Une saisie manuelle d’œufs/tranches applique la même formule depuis les quantités juste avant la modification, uniquement pour la personne et la préparation concernées. Une ouverture sans modification conserve exactement les anciens grammes, même fractionnaires. Les menus enregistrés en 0.2.84/85 ne permettent pas de retrouver automatiquement leur proposition d’origine : utiliser Recalculer les portions après mise à jour.

Les grammes restent la quantité canonique pour nutrition, menus, courses, fabrication et stock. Ni poids d’œuf/tranche ni données nutritionnelles ne sont inventés. Si les parties sont incomplètes/répétées, les kcal inconnues, ou la compensation nécessiterait une quantité nulle ou négative, une explication est affichée ; pas de compensation arbitraire ni de valeur négative. Le recalcul automatique conserve alors la proposition initiale. Le rééquilibrage quotidien retrouve celui de 0.2.83 ; cette modification concerne le bouton Recalculer et la saisie manuelle de l’éditeur.

## Produits d’achat communs et exclusions — 0.2.87

Dans Courses & stocks, chaque ligne expose Détails et réglages → Acheter sous… et exclusions. Un aliment peut être rattaché à un produit du catalogue avec une équivalence explicite : par exemple 1 pièce d’œuf dur nécessite 1 pièce d’œuf cru. Les blancs d’œufs ne sont jamais rattachés automatiquement : l’utilisateur choisit œufs entiers ou produit en bouteille et leur équivalence. Ce réglage appartient au foyer et ne change ni les ingrédients ni les valeurs nutritionnelles des recettes.

Les besoins sont convertis vers le produit d’achat, additionnés, puis confrontés une seule fois à son stock et enfin arrondis au format/unité d’achat. Magasin, paquet et unité d’achat sont ceux de la cible. Les recettes liées sont réunies et cliquables ; les aliments d’origine restent consultables. Lors d’une préparation ou fabrication, le produit commun est déduit du stock avec les mêmes conversions. Les annulations restituent les mouvements d’origine, même si le réglage change ensuite. Le calcul de portions n’est pas modifié.

Les conversions doivent être documentées dans les deux fiches aliments. Sans conversion, le besoin reste visible avec une explication et la préparation ne peut pas déduire un stock arbitraire. Chaînes/cycles et unités cibles incohérentes entre sources sont refusés. Le rattachement est refusé tant qu’un stock/seuil propre à la source subsiste, ou qu’une préparation active pourrait encore restituer son ancien stock. Les écritures de stock sur une source rattachée renvoient vers le produit commun. Aucun transfert silencieux des stocks ou des historiques.

Exclure des courses masque un aliment uniquement pour les dates exactes de la liste ou durablement (par exemple eau du robinet, sel). Cela ne supprime pas l’ingrédient des recettes, sa nutrition ni son utilisation du stock à la préparation. Les exclusions d’une source sont appliquées avant regroupement ; exclure la cible masque tout le produit commun. Les exports/copier/téléchargement/Home Assistant utilisent la même liste filtrée. Le panneau Regroupements et exclusions reste présent lorsque la liste est vide ; il permet de modifier/retirer un regroupement et de réafficher une exclusion permanente ou de la période courante.

Migration additive : db/migrations/20261018_shopping_products.sql (tables household_purchase_products et household_shopping_exclusions). Aucun aliment regroupé ou exclu par défaut.

## Saisie dans l’unité d’achat — 0.2.88

Lorsque la liste propose 26 œufs avec une règle 1 œuf = 50 g, le champ Quantité réellement achetée est en œufs et vaut 26 par défaut. Le comptage de stock utilise aussi les œufs ; 400 g sont affichés comme 8 œufs (400 g). Les confirmations indiquent nombre d’unités et poids correspondant. La conversion selon la règle explicite se fait une seule fois lors de l’envoi à l’API ; le stock reste enregistré en grammes.

Même principe pour les pots/unités personnalisées appliquées. Un format de paquet configuré reste prioritaire : saisie en nombre de paquets, comptage fractionnaire permis pour un paquet entamé. Sans règle ou paquet appliqué, la saisie garde l’unité native ; aucune équivalence en grammes n’est inventée. Pas de migration ni modification des besoins/recettes, des regroupements ou des données de stock existantes.


## Source Instagram dans la fiche cuisine

Depuis la 0.2.91, la source d’une recette peut être consultée dans une incrustation Instagram à la demande. La publication affiche sa vidéo si elle en contient une et si Instagram autorise la lecture. Le lecteur est arrêté à la fermeture/au masquage, et le lien d’origine reste disponible. Aucun téléchargement ou hébergement de vidéo ; pas de détection certaine vidéo/photo à partir du seul lien, ni modification des quantités ou productions.
