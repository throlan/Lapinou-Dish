# 0.19.3 — Coefficients des aliments

- Un ingrédient déclaré cuit depuis cru utilise le coefficient de sa fiche alimentaire. Un ingrédient servi cru, déjà cuit ou une préparation maison ne subit pas de nouvelle conversion.
- Les nouveaux enregistrements à état explicite ne stockent plus de coefficient de ligne ou de groupe redondant. Les anciennes lignes legacy conservent leurs calculs historiques pendant la transition.
- Aucun changement de schéma, aucun recalcul automatique de menu, aucune modification automatique des stocks. La correction des recettes divergentes et le recalcul futur seront traités séparément.
- Retour applicatif : choisir l'image ghcr.io/throlan/lapinou-dish:0.19.2 (ou son digest vérifié) dans la stack Portainer. Le workflow conserve les tags numérotés et leurs digests ; conserver au minimum les cinq versions précédentes, sans suppression d'anciennes images. Un retour d'image n'annule pas les modifications de données réalisées séparément.

## Cinq images de retour vérifiées

Les journaux de publication GHCR confirment les digests suivants. Le workflow les vérifiera et restaurera les alias manquants sans écraser un digest différent.

| Version | Digest |
| --- | --- |
| 0.18.16 | `sha256:2d8304989050321ff60026d6465d482bb6b402208ab313f73abe3f7a773112ed` |
| 0.18.17 | `sha256:93340dca151ddf707f9c96886311f3abac6c3c66ba072e8a3f111eb263931b2c` |
| 0.19.0 | `sha256:263ddb903081c3530ce5f03d08dc85c45fa158fab60105750fc0dd731d811c36` |
| 0.19.1 | `sha256:855921432b04a408a8b05387ce0efaa89316e814bd0b048d9978f3b4c497225f` |
| 0.19.2 | `sha256:ae88c6abc5a793175c6f1bdb14933d9fcfff1c235ef4fa8ef207d5a6c0cdcbb3` |
