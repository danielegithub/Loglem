# Limites

Ce que Loglem ne fait pas, ou ne promet pas.

## Plateformes

- Linux et macOS. Le service est systemd (Linux) ou launchd (macOS). Mises à jour signées : Linux seulement.
- Windows 11 Pro x64 : la collecte, la recherche, la page web, la sauvegarde et les conteneurs Podman fonctionnent avec `loglem serve` ; les 93 tests de la bibliothèque passent. Il n'y a ni service (utilisez `loglem serve`), ni journal, ni mises à jour signées. [Résultats sous Windows (en anglais)](../performance.md#windows-11-pro-x64)
- Les versions sont construites automatiquement à chaque modification et sont expérimentales. L'installateur Windows n'est pas signé (SmartScreen peut vous avertir) et il n'y a pas de paquet macOS : compilez-le en local.
- Dans un conteneur, Loglem lit seulement les fichiers de journal que vous montez. Podman, Docker, Kubernetes et le journal de l'hôte demandent Loglem sur l'hôte.

## Ce qu'il lit

- Lignes de texte UTF-8 jusqu'à 1 Mio. Les autres encodages ne sont pas lus.
- Les filtres de gravité, de code et de chemin lisent le texte de la ligne. Ils connaissent Caddy (JSON), Nginx et Apache (combined) et le journal. Les autres formats ne se trouvent qu'en cherchant le texte.
- Les statistiques marchent avec les journaux Caddy en JSON et Nginx/Apache au format combined.
- Pas encore d'expressions régulières.
- Les classements des statistiques utilisent jusqu'à 256 adresses et 256 chemins par résumé. Quand les compteurs sont pleins, la page affiche « Classement approximatif ». Les nombres de requêtes et de codes restent exacts.

## Ce qui peut être perdu

- Podman, Docker et Kubernetes gardent les journaux seulement tant que le conteneur ou le pod existe. S'il est retiré pendant que Loglem est éteint, ces lignes sont perdues. Loglem affiche un **trou** sur la fiche.
- Pour Kubernetes, suivez l'application par étiquette (`app=web`). Un pod seul disparaît à chaque déploiement.
- Si Loglem est éteint, les lignes n'expirent pas et rien n'est nettoyé. Voir [stopping.md](stopping.md).
- Disque plein : les fichiers pas encore archivés sont gardés. Loglem ne peut pas libérer de place.

## Sécurité des données

- Les archives sont des fichiers SQLite sur un disque local, pas sur un partage réseau. Arrêtez Loglem avant de les copier à la main, ou utilisez `loglem backup`.
- Supprimer une ligne dans Loglem ne la supprime pas des sauvegardes ni des fichiers d'origine.
- Loglem ne chiffre pas les données sur le disque. Utilisez un disque chiffré et des sauvegardes chiffrées.
- La liaison vers la page web n'est pas chiffrée. Utilisez un VPN ou un reverse proxy HTTPS.
- Loglem ne peut pas savoir si un programme a fini avec un fichier. Le nettoyage attend 24 heures et ne touche jamais le fichier en cours d'usage.
- Le mode preuve montre qu'un jour scellé n'a pas changé. Il ne prouve pas que les lignes étaient vraies. Voir [privacy.md](privacy.md).

## Ce qui a été testé

Testé sur macOS avec Podman, journald (dans un conteneur Linux), Caddy, Chrome et une vraie autorité d'horodatage : ajout de sources depuis la page, recherche, direct, connexion avec mot de passe, redémarrage sans ligne perdue ni dupliquée, expiration, rotation de Caddy, reverse proxy, sauvegarde et restauration, mode preuve, effacement.

Testé sur un vrai Linux (Linux Mint 22.3, systemd 255, glibc 2.39, x86_64) : journald, Podman 4.9 (pilotes journald et fichier, conteneurs recréés et supprimés), logrotate (`create`, `delaycompress`, `dateext`, `copytruncate`), Caddy 2.11 avec sa propre rotation, le service systemd (installation, redémarrage après `kill -9`, redémarrage propre, `check`, désinstallation), sauvegarde, vérification et restauration. Détails et chiffres : [performance.md](performance.md).

Testé sur Windows 11 Pro x64 (build 26300) : sources de fichiers avec rotation et `.gz`, dossiers, conteneurs Podman avec Nginx et Apache (via un relais vers Podman dans WSL), recherche, statistiques, direct, la page web dans Edge, alertes, sauvegarde et restauration, effacement aussi dans les fichiers d'origine, arrêt avec Ctrl+C. Détails, chiffres et problèmes trouvés : [performance.md](../performance.md#windows-11-pro-x64).

Jamais testé sur : un vrai cluster Kubernetes, Docker, Nginx et Apache installés sur un hôte (testés seulement dans des conteneurs Podman), ARM64, un vrai redémarrage de la machine et une mise à jour depuis une version publiée.
