# Journal — 17–18 décembre 2026 : migration OVH

- Installation de production déplacée d'Unraid vers un Compose indépendant sur VPS Debian 13, sans changement de version applicative : 0.19.1 confirmée sur le serveur.
- PostgreSQL 18.7 restauré logiquement ; images transférées et contrôlées ; fonctions OpenAI et Home Assistant confirmées. Anciens conteneurs arrêtés par l'utilisateur, volumes conservés.
- Duplicati vers OneDrive chiffré, export cohérent programmé, contrôle de fraîcheur et SHA256 ; sauvegardes et récupération des fichiers testées. Restauration PostgreSQL isolée terminée sans erreur apparente, comptage métier à confirmer.
- SSH par clé, pare-feu persistant, interfaces administratives privées via Tailscale ; notifications Home Assistant d'échec et de rétablissement testées. Premier passage automatique nocturne à confirmer.
- Aucun changement du code applicatif, ni de migration SQL ajoutée, ni de nouvelle version publiée. Les recommandations de développement du portionnement restent à examiner séparément sur données synthétiques.
- Voir [OVH](OVH.md), [ROLLBACK](ROLLBACK.md) et [TODO](TODO.md). Les paramètres réels, secrets et informations personnelles restent hors de ce dépôt public.
