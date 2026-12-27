<div align="center">

# Vali

**Portail privé de relecture et de validation PDF**

[![Dernière version publiée](https://img.shields.io/github/v/release/Gegarf/Vali?style=flat-square&color=a1732c&logo=github&label=version)](https://github.com/Gegarf/Vali/releases/latest)
[![État de l’intégration continue sur main](https://img.shields.io/github/actions/workflow/status/Gegarf/Vali/ci.yml?branch=main&style=flat-square&logo=githubactions&label=CI&labelColor=a1732c)](https://github.com/Gegarf/Vali/actions/workflows/ci.yml?query=branch%3Amain)
[![Image Docker ghcr.io/gegarf/vali](https://img.shields.io/badge/Docker-ghcr.io%2Fgegarf%2Fvali-a1732c?style=flat-square&logo=docker)](https://github.com/Gegarf/Vali/pkgs/container/vali)
![Plateformes prises en charge : Linux amd64 et arm64](https://img.shields.io/badge/Linux-amd64%20%7C%20arm64-a1732c?style=flat-square&logo=linux)
![Version de Go déclarée dans go.mod](https://img.shields.io/github/go-mod/go-version/Gegarf/Vali?style=flat-square&color=a1732c&logo=go)
![Langage de l’interface : TypeScript](https://img.shields.io/badge/Langage-TypeScript-a1732c?style=flat-square&logo=typescript)

[Installation](#installation) · [Utilisation et maintenance](#utilisation-et-maintenance) · [Changelog](CHANGELOG.md)

<img src="docs/vali-relecture.png" alt="Vali affiche un plan PDF, des repères numérotés et la discussion entre le studio et le client." width="1080">

<sub>Relecture d’un plan de démonstration dans l’espace studio.</sub>

</div>

---

- 🔗 **Partager** un projet par lien privé révocable.
- 📌 **Annoter** le PDF avec des repères et une discussion.
- ✅ **Valider** le document puis télécharger le PDF annoté.

## Installation

Sur Linux (amd64 ou arm64), récupérez le [fichier Compose de la dernière version stable](https://github.com/Gegarf/Vali/releases/latest/download/compose.yaml), puis lancez dans son dossier :

```bash
docker compose up -d --wait
```

Ouvrez `http://127.0.0.1:8088` ou l’adresse HTTPS publique pour initialiser le mot de passe et renseigner l’identité du portail.

Variables facultatives dans `.env` :

- `PUBLIC_URL` — adresse HTTPS pour les liens et les e-mails.
- `IMAGE_TAG` — version de l’image, par défaut `latest`.
- `ADMIN_PASSWORD` — mot de passe initial. Si vide, le premier visiteur le choisit.
- `TRUSTED_PROXY` — désactivé par défaut. Utilisez `true` uniquement si les connexions provenant d’une adresse privée ou de bouclage passent par un proxy de confiance qui ajoute l’adresse source observée à la fin de `X-Forwarded-For` ou remplace l’en-tête par cette adresse. Pour ces connexions, Vali lit la dernière adresse de l’en-tête. Dans les autres cas, Vali utilise l’adresse de la connexion directe. La connexion administrateur est limitée à 15 tentatives par adresse sur dix minutes, avec remise à zéro après une connexion réussie.

## Utilisation et maintenance

- **Projets** — ajoutez les phases et leurs PDF (50 Mo par document). Configurez SMTP dans les paramètres pour envoyer les notifications à la demande.
- **Paramètres → Données du portail** — exportez ou restaurez SQLite, les PDF, la configuration SMTP et la clé de partage. Gardez l’archive privée. Un import remplace les données et révoque les sessions.
- **À propos de** — consultez les versions du logiciel et du schéma SQLite, ainsi que la part du volume occupée par les fichiers actifs de Vali.

Le volume Docker `data` conserve les données. Pour mettre à jour, sélectionnez au besoin un nouveau `IMAGE_TAG`, puis exécutez `docker compose pull` et `docker compose up -d --wait`. Vali accepte les bases et archives compatibles à partir de la version 1.0.0.

[Changelog](CHANGELOG.md) · [Licences des dépendances](THIRD_PARTY_LICENSES/README.md)
