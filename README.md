# Vali

Portail privé de relecture et de validation PDF par **DahDah Studio**. Un compte administrateur gère les projets et partage des liens privés révocables. Les clients annotent les PDF et les valident. Le studio peut ensuite clôturer la relecture et télécharger les PDF annotés.

## Installation

Sur Linux (amd64 ou arm64), récupérez le [fichier Compose de la dernière version stable](https://github.com/Gegarf/Vali/releases/latest/download/compose.yaml), puis lancez dans son dossier :

```bash
docker compose up -d --wait
```

Ouvrez `http://127.0.0.1:8088` ou l’adresse HTTPS publique pour initialiser le mot de passe et renseigner l’identité du portail. Pour l’accès client, configurez un proxy inverse HTTPS vers `127.0.0.1:8088` et définissez `PUBLIC_URL` avec l’adresse publique. Le proxy doit accepter au moins 51 Mio par requête (davantage pour l’import) et masquer les chemins privés `/r/` dans ses journaux.

Variables facultatives dans `.env` :

- `PUBLIC_URL` — adresse HTTPS pour les liens et les e-mails.
- `IMAGE_TAG` — version de l’image, par défaut `latest`.
- `ADMIN_PASSWORD` — mot de passe initial. Si vide, le premier visiteur le choisit.

## Utilisation et maintenance

- **Projets** — ajoutez les phases et leurs PDF (50 Mo par document). Configurez SMTP dans les paramètres pour envoyer les notifications à la demande.
- **Paramètres → Données du portail** — exportez ou restaurez SQLite, les PDF, la configuration SMTP et la clé de partage. Gardez l’archive privée. Un import remplace les données et révoque les sessions.
- **Paramètres → À propos de** — consultez la version et la part du volume occupée par les fichiers actifs de Vali.

Le volume Docker `data` conserve les données. Pour mettre à jour, sélectionnez au besoin un nouveau `IMAGE_TAG`, puis exécutez `docker compose pull` et `docker compose up -d --wait`. Vali accepte les bases et archives compatibles à partir de la version 1.0.0.

## Développement

Avec Node 24 et Go 1.26.12, exécutez `npm ci`, puis `npm run build` et `npm start`. `npm run check` lance les vérifications, dont les tests Chromium (installation via `npx playwright install chromium`).

Le backend Go et ses migrations SQLite numérotées sont dans `backend/`, l’interface dans `web/`, les tests d’intégration dans `tests/`. La publication manuelle d’une release stable `vX.Y.Z` déclenche le workflow des binaires et images Docker.

[Changelog](CHANGELOG.md) · [Licences des dépendances](THIRD_PARTY_LICENSES/README.md)
