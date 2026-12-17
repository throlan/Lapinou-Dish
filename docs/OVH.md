# Déploiement OVH et sauvegardes (17–18 décembre 2026)

Le déploiement de référence de l'utilisateur a migré d'Unraid vers un VPS Debian 13. Le guide [Unraid](UNRAID.md) reste valable pour une installation indépendante ; il ne décrit plus son installation active. L'utilisateur seul réalise les opérations sur les serveurs, Nginx et les données réelles ; aucun test agent en production. Ce dépôt étant public, les domaines privés, adresses, identifiants réseau, secrets et données familiales sont volontairement omis.

## État constaté

- Lapinou Dish **0.19.1**, code de référence `fcb8ff5315562b297908774229e9b89586c3cf1d`, image déployée `ghcr.io/throlan/lapinou-dish@sha256:855921432b04a408a8b05387ce0efaa89316e814bd0b048d9978f3b4c497225f`.
- PostgreSQL **18.7**, image `postgres@sha256:768da55bc59463b98ff61568830df30af8bd092a37cd58b96de65ce3ceb8b2a1`.
- Compose distinct, services `app` et `db`. PostgreSQL sur réseau privé, sans port publié. Application sur réseau partagé avec le proxy HTTPS, port hôte `127.0.0.1:3001` vers `3000`.
- Montages : `./config:/config`, `./config/images:/images`, volume PostgreSQL 18 sur `/var/lib/postgresql` (pas `/var/lib/postgresql/data` pour cette version).
- Le répertoire de l'application et des images utilise l'UID/GID 99:100 sur cette installation. Adapter aux droits du conteneur pour une nouvelle installation.
- Base `lapinoudish`, propriétaire `lapinou`, rôle de requête `lapinou_request` non-login et sans privilège de contournement RLS. Le dump contient les données et le schéma mais pas les rôles globaux.
- Migration logique et copie des images contrôlées par SHA256 ; démarrage healthy, API de santé OK, accès HTTPS, génération d'image OpenAI et connexion Home Assistant confirmés par l'utilisateur. Anciens conteneurs Unraid arrêtés ; conserver leurs volumes hors service comme archive, pas comme base de données active.

## Exploitation et mise à jour

Sur le VPS, dans le répertoire Compose de l'application (exemple `~/lapinou-dish`) :

```sh
sudo docker compose ps
sudo docker compose exec -T app node -p "require('/app/package.json').version"
curl -fsS http://127.0.0.1:3001/api/health
```

Le fichier Compose effectif et le fichier `.env` restent sur le serveur et sont sauvegardés sous chiffrement. Ne jamais copier les secrets dans Git ou un journal. Les paramètres OpenAI (`OPENAI_API_KEY`, `OPENAI_RECIPE_MODEL`, `OPENAI_IMAGE_MODEL`) et Home Assistant (`HOME_ASSISTANT_URL` à la racine du serveur et jeton dédié selon le Compose) doivent être conservés. Une migration ne doit pas changer intentionnellement les modèles ni les fonctionnalités.

Pour livrer une version : attendre CI et publication GHCR, noter le digest actif et le digest cible, préparer et vérifier une sauvegarde fraîche et l'envoyer sur le stockage distant. Examiner les migrations et leur compatibilité, modifier uniquement le digest app dans le Compose, puis lancer `sudo docker compose up -d app`. Vérifier santé, version et logs, puis tester l'accès HTTPS, les images et les fonctionnalités concernées. L'utilisateur confirme le déploiement ; un push GitHub n'est pas une installation automatique. Ne pas mettre à jour PostgreSQL en même temps que l'application. Ne jamais lancer `down -v` sur les données actives.

## Sauvegarde quotidienne hors VPS

L'installation combine une sauvegarde fournisseur complète quotidienne (OVH Premium, 7 points) et une sauvegarde applicative indépendante chiffrée AES-256 vers OneDrive via Duplicati. Les instantanés fournisseur ne remplacent pas le dump logique cohérent ni une copie hors fournisseur.

| Heure Europe/Paris | Opération |
| --- | --- |
| 03:00 | systemd `backup-lapinou-dish.timer` lance `/usr/local/sbin/backup-lapinou-dish` |
| 03:15 | Tâche Duplicati `OVH - Lapinou-Dish` |
| 05:00 | Home Assistant vérifie la réussite du jour |

Le script hôte utilise un verrou, arrête brièvement l'app pendant la préparation cohérente du dump personnalisé `pg_dump -Fc` et des images, valide la lecture complète avec `pg_restore --exit-on-error --file=/dev/null`, redémarre l'app (y compris sur erreur après arrêt), copie Compose, environnement, images, liste du dump, date et empreintes SHA256 vers un répertoire temporaire, puis publie le staging seulement après succès. La précédente copie locale est conservée. Le staging est monté en lecture seule dans Duplicati sous `/source/lapinou-dish` ; ne jamais monter le socket Docker dans Duplicati pour cette tâche.

Duplicati utilise la rétention personnalisée `7D:1D,4W:1W,12M:1M`. Option `run-script-before-required=/scripts/check-lapinou-dish.sh` : vérifie la présence du dump, des images et des empreintes, l'âge de l'export (0 à 7200 secondes) et le SHA256 ; quitte avec le code 5 en cas d'erreur. Ne pas préparer une nouvelle copie pendant que Duplicati lit le staging. La phrase de chiffrement, les accès OneDrive et la clé de chiffrement de la configuration Duplicati sont à conserver hors Git dans le coffre de l'opérateur.

Pour une sauvegarde manuelle : `sudo /usr/local/sbin/backup-lapinou-dish` puis lancer la tâche dans Duplicati ; vérifier son résultat et celui de Home Assistant.

Rapport HTTP uniquement après une sauvegarde, `send-http-level=All`, POST, paramètre formulaire `message`, format `%backup-name%|%PARSEDRESULT%|%OPERATIONNAME%`. Le webhook HTTPS Home Assistant est confidentiel ; l'automatisation stocke le dernier statut et la dernière réussite. Alerte mobile sur échec/avertissement, absence de réussite du jour à 05:00 et retour à la normale ; aucune alerte pour une réussite normale ou une restauration.

## Restauration et retour arrière

1. Restaurer la version choisie dans un répertoire isolé via Duplicati, **jamais** directement au-dessus de la production. Vérifier `sha256sum -c SHA256SUMS`, présence des images et lisibilité du dump.
2. Préparer une base vide indépendante de même version majeure, à partir de l'image PostgreSQL du Compose, sans exposition réseau. Créer le propriétaire de la base avec un nouveau secret si nécessaire et le rôle de requête avant restauration :

```sql
CREATE ROLE lapinou_request NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT lapinou_request TO lapinou;
```

3. Restaurer dans **la base vide de test**, pas dans la base active :

```sh
pg_restore --exit-on-error --single-transaction -U lapinou -d lapinoudish lapinou.dump
```

4. Vérifier le schéma, les comptages métier comparés au point de sauvegarde et les droits RLS. Pour une restauration complète, réinstaller Compose et environnement depuis la copie chiffrée, remettre les images avec les droits corrects, lancer l'image d'application du même point de sauvegarde puis vérifier santé et fonctions avec un accès isolé. Ne jamais exposer simultanément deux installations actives aux utilisateurs avec les mêmes données.
5. Pour un rollback d'image uniquement, utiliser le digest précédemment validé si le schéma est compatible ; sinon planifier la restauration cohérente base/images et accepter la perte de données depuis le point choisi. Ne jamais écraser une base à l'aveugle. Voir [ROLLBACK](ROLLBACK.md).

Test du 17 au 18 décembre : restauration OneDrive des fichiers comparés à la source, dump entièrement lisible, restauration PostgreSQL isolée annoncée réussie (le comptage post-restauration n'a pas été affiché ; à confirmer). Notifications échec et retour à la normale testées. Premier cycle automatique planifié du 18 décembre et alerte d'absence de sauvegarde à vérifier.

## Sécurité et limites

SSH par clé uniquement, root SSH désactivé ; pare-feu IPv4/IPv6 persistant avec filtrage des ports publics et des publications Docker. Administration du proxy, de Duplicati et Portainer via réseau privé Tailscale, pas de proxy public d'administration. Les accès et secrets sont gérés hors dépôt. Les mises à jour de sécurité Debian sont automatiques, pas les redémarrages. Contrôler périodiquement les sauvegardes, les clés autorisées, les mises à jour, les points OVH et les règles d'accès. Aucun test de restauration intégrale du VPS ni redémarrage de validation du nouveau pare-feu n'a été réalisé durant cette session.
