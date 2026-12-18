# 0.19.3 — Coefficients des aliments

- Un ingrédient déclaré cuit depuis cru utilise le coefficient de sa fiche alimentaire. Un ingrédient servi cru, déjà cuit ou une préparation maison ne subit pas de nouvelle conversion.
- Les nouveaux enregistrements à état explicite ne stockent plus de coefficient de ligne ou de groupe redondant. Les anciennes lignes legacy conservent leurs calculs historiques pendant la transition.
- Aucun changement de schéma, aucun recalcul automatique de menu, aucune modification automatique des stocks. La correction des recettes divergentes et le recalcul futur seront traités séparément.
- Retour applicatif : choisir l'image ghcr.io/throlan/lapinou-dish:0.19.2 (ou son digest vérifié) dans la stack Portainer. Le workflow conserve les tags numérotés et leurs digests ; conserver au minimum les cinq versions précédentes, sans suppression d'anciennes images. Un retour d'image n'annule pas les modifications de données réalisées séparément.
