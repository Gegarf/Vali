<div align="center">

# Vali

**Portail privé de relecture et de validation PDF**

[![Dernière version publiée][badge-version]](https://github.com/Gegarf/Vali/releases/latest)
[![État de l’intégration continue sur main][badge-ci]](https://github.com/Gegarf/Vali/actions/workflows/ci.yml?query=branch%3Amain)
[![Image Docker ghcr.io/gegarf/vali][badge-docker]](https://github.com/Gegarf/Vali/pkgs/container/vali)

![Plateformes prises en charge : Linux amd64 et arm64][badge-linux]
![Version de Go déclarée dans go.mod][badge-go]
![Langage de l’interface : TypeScript][badge-typescript]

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
- `TRUSTED_PROXY` — désactivé par défaut. Activez-le (`true`) uniquement si les connexions à Vali depuis une IP privée ou de bouclage passent toutes par un proxy de confiance qui place l’IP source observée en dernier dans `X-Forwarded-For`.

## Utilisation et maintenance

- **Projets** — ajoutez les phases et leurs PDF (50 Mo par document). Configurez SMTP dans les paramètres pour envoyer les notifications à la demande.
- **Paramètres → Données du portail** — exportez ou restaurez SQLite, les PDF, la configuration SMTP et la clé de partage. Gardez l’archive privée. Un import remplace les données et révoque les sessions.
- **À propos** — consultez les versions du logiciel et du schéma SQLite, ainsi que la part du volume occupée par les fichiers actifs de Vali.

Le volume Docker `data` conserve les données. Pour mettre à jour, sélectionnez au besoin un nouveau `IMAGE_TAG`, puis exécutez `docker compose pull` et `docker compose up -d --wait`. Vali accepte les bases et archives compatibles à partir de la version 1.0.0.

[Changelog](CHANGELOG.md) · [Licences des dépendances](THIRD_PARTY_LICENSES/README.md)

[badge-version]: https://img.shields.io/github/v/release/Gegarf/Vali?style=flat&color=e4cfb7&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgdmlld0JveD0iMCAwIDE2IDE2IiBmaWxsPSJub25lIiBzdHJva2U9IiM3MDQ3MWYiIHN0cm9rZS13aWR0aD0iMS40IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxwYXRoIGQ9Ik0yLjUgMi41aDUuMmw1LjggNS44LTUuMiA1LjItNS44LTUuOHoiLz48Y2lyY2xlIGN4PSI1LjUiIGN5PSI1LjUiIHI9Ii42NSIgZmlsbD0iIzcwNDcxZiIvPjwvc3ZnPg%3D%3D&label=version&labelColor=f4ebe1&logoWidth=16
[badge-ci]: https://img.shields.io/github/actions/workflow/status/Gegarf/Vali/ci.yml?branch=main&style=flat&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgdmlld0JveD0iMCAwIDE2IDE2IiBmaWxsPSJub25lIiBzdHJva2U9IiM3MDQ3MWYiIHN0cm9rZS13aWR0aD0iMS40IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxwYXRoIGQ9Ik00IDUuNXY1bTgtNXYxYTMgMyAwIDAgMS0zIDNINCIvPjxjaXJjbGUgY3g9IjQiIGN5PSI0IiByPSIxLjUiLz48Y2lyY2xlIGN4PSI0IiBjeT0iMTIiIHI9IjEuNSIvPjxjaXJjbGUgY3g9IjEyIiBjeT0iNCIgcj0iMS41Ii8%2BPC9zdmc%2B&label=CI&labelColor=f4ebe1&logoWidth=16
[badge-docker]: https://img.shields.io/badge/Docker-ghcr.io%2Fgegarf%2Fvali-e4cfb7?style=flat&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgdmlld0JveD0iMCAwIDE2IDE2IiBmaWxsPSJub25lIiBzdHJva2U9IiM3MDQ3MWYiIHN0cm9rZS13aWR0aD0iMS40IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxyZWN0IHg9IjEuNSIgeT0iNCIgd2lkdGg9IjEzIiBoZWlnaHQ9IjgiIHJ4PSIxIi8%2BPHBhdGggZD0iTTUgNnY0bTMtNHY0bTMtNHY0Ii8%2BPC9zdmc%2B&labelColor=f4ebe1&logoWidth=16
[badge-linux]: https://img.shields.io/badge/Linux-amd64%20%7C%20arm64-e4cfb7?style=flat&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgdmlld0JveD0iMCAwIDE2IDE2IiBmaWxsPSJub25lIiBzdHJva2U9IiM3MDQ3MWYiIHN0cm9rZS13aWR0aD0iMS40IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxyZWN0IHg9IjQiIHk9IjQiIHdpZHRoPSI4IiBoZWlnaHQ9IjgiIHJ4PSIxIi8%2BPHBhdGggZD0iTTYgMS41djIuNW00LTIuNVY0bS00IDh2Mi41bTQtMi41djIuNU0xLjUgNkg0bS0yLjUgNEg0bTgtNGgyLjVNMTIgMTBoMi41Ii8%2BPHJlY3QgeD0iNi41IiB5PSI2LjUiIHdpZHRoPSIzIiBoZWlnaHQ9IjMiIHJ4PSIuNCIvPjwvc3ZnPg%3D%3D&labelColor=f4ebe1&logoWidth=16
[badge-go]: https://img.shields.io/github/go-mod/go-version/Gegarf/Vali?style=flat&color=e4cfb7&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgdmlld0JveD0iMCAwIDE2IDE2IiBmaWxsPSJub25lIiBzdHJva2U9IiM3MDQ3MWYiIHN0cm9rZS13aWR0aD0iMS40IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxyZWN0IHg9IjEuNSIgeT0iMyIgd2lkdGg9IjEzIiBoZWlnaHQ9IjEwIiByeD0iMS40Ii8%2BPHBhdGggZD0ibTQgNiAyIDItMiAybTQuNSAwSDEyIi8%2BPC9zdmc%2B&labelColor=f4ebe1&logoWidth=16
[badge-typescript]: https://img.shields.io/badge/Langage-TypeScript-e4cfb7?style=flat&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgdmlld0JveD0iMCAwIDE2IDE2IiBmaWxsPSJub25lIiBzdHJva2U9IiM3MDQ3MWYiIHN0cm9rZS13aWR0aD0iMS40IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxwYXRoIGQ9Im01IDUtMyAzIDMgM202LTYgMyAzLTMgM20tMi04TDcgMTMiLz48L3N2Zz4%3D&labelColor=f4ebe1&logoWidth=16
