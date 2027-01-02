# Historique

## Non publié

- Extraction du chargement et du rendu PDF.js dans un module dédié.
- Identité du portail déplacée dans l’en-tête global et actions administrateur regroupées dans le menu utilisateur.
- Filtres de projets intégrés à la navigation latérale et cinq accès rapides mémorisés localement.
- Présentation modernisée des états d’accès client, de la copie du lien et des confirmations de partage.
- Envoi d’e-mails et relances centralisés sur la fiche projet, avec historique et indicateurs de dernier envoi.
- Lien client créé automatiquement avec chaque projet ; les états « Pas encore partagé », « Accès actif » et « Accès coupé » sont désormais distincts.
- La coupure puis le rétablissement de l’accès réutilisent la même URL ; seule la régénération du lien ou le changement d’e-mail du client révoquent définitivement les anciens liens. Migration SQLite 002.
- L’export du projet est disponible dans ses paramètres et l’en-tête administrateur occupe toute la largeur avec un retrait gauche responsive.
- La liste des projets utilise toute la largeur disponible, sans e-mail redondant sous le nom de chaque projet.
- L’aperçu client s’ouvre dans une modale responsive avec iframe et bouton de fermeture ; le framing same-origin est limité à cette route avec une session administrateur valide et un projet actif.
- L’affichage client reprend l’en-tête global du studio sans logo ni barre « Espace de travail » ; la visionneuse conserve sa barre des documents dépliable sur écran étroit et les projets redeviennent des cartes en grille. Les badges de statut sont retirés de la barre supérieure pour les deux rôles.
- La barre de navigation présente `Projets > Nom du projet > Nom du document` pour les administrateurs et les clients, avec une adaptation responsive des noms longs. La flèche de retour isolée est supprimée ; le nom du projet assure ce retour.
- Sur mobile (≤ 820 px), le studio utilise un menu sandwich avec un tiroir réutilisant les filtres, les accès rapides et les actions de compte ; le lecteur conserve un bouton « Documents » tactile et referme sa liste après le choix d’un PDF.
- L’avatar utilisateur utilise les initiales dynamiques sur le fond accent de Vali, avec un menu enrichi d’un en-tête d’identité et d’une mention « Apparence — Mode clair » sans sélecteur de thème. Les cartes de projets et les accès rapides partagent le même pictogramme SVG de dossier.

## 1.1.1 — Statut de fin de relecture

- Le statut « Terminé » s’affiche côté studio et côté client après la validation du studio.

## 1.1.0 — Navigation par phase

- Le studio et le client peuvent replier et rouvrir chaque phase depuis son en-tête. L’état des phases est conservé pendant la navigation et après une actualisation de la page dans le même onglet.
- Chaque phase affiche le nombre de PDF en attente de validation client, y compris lorsqu’elle est repliée.
- Les statuts et les boutons de relecture sont adaptés au rôle de chacun. La pastille de verrouillage des documents est retirée et l’action de révocation devient « Couper l’accès ».
- La notification des retours clients est centrée dans la barre latérale sur ordinateur.
- Les badges du README adoptent de nouveaux pictogrammes aux couleurs de Vali.

## 1.0.7 — Lisibilité de la relecture

- Textes français et typographie harmonisés, et dates des annotations PDF affichées à l’heure de Paris.
- En-têtes de phase teintés pour mieux les distinguer des lignes de documents PDF.
- Sur mobile, un cadenas remplace la pastille « Verrouillé » dans les lignes PDF, avec un libellé accessible.
- Les statuts de relecture distinguent les actions attendues en ocre des validations et des réponses du studio en vert.

## 1.0.6 — Discussion mobile et correctifs

- Arrêt du serveur avec suivi des envois SMTP en cours, refus d’envoi sans configuration et annulation des envois en attente à l’import.
- Téléchargements préparés avec affichage des erreurs, défilement réinitialisé au changement de page et copie du lien corrigée en HTTP.
- Actualisation automatique suspendue lorsque l’onglet est masqué et déclenchée immédiatement à son retour au premier plan.
- Désactivation des sourcemaps dans la compilation de l’interface.
- Marge supérieure stabilisée sur les pages courtes jusqu’à 560 px de largeur.
- Plus de place pour la discussion dans le visionneur administrateur sur mobile, avec une saisie repliable et des actions de relecture sur une ligne.
- Le brouillon reste visible au passage en vue mobile et le bouton « Envoyer » reste désactivé pendant l’envoi, même après un changement de filtre ou de page.
- Badges du README mis à jour automatiquement pour la version et la CI, et configuration de `TRUSTED_PROXY` simplifiée dans la documentation.

## 1.0.5 — Confort tactile et notifications

- Messages d’erreur affichés plus longtemps et refermables, avec un retour visuel au toucher sur les actions principales.
- Aperçu du zoom pendant le pincement avec maintien du point visé, et boutons adaptés aux fenêtres étroites.

## 1.0.4 — Sécurité et confort de relecture

- Limite de 15 tentatives de connexion administrateur par IP, avec prise en charge explicite des proxys de confiance.
- Zoom proportionnel avec Ctrl + molette, appliqué au relâchement pour le pincement. Les flèches laissent défiler les pages larges et la visionneuse affiche la progression du chargement du PDF.
- Recherche de projets insensible aux accents et à la casse, et favicon Vali local.
- Version du schéma SQLite affichée dans « À propos de Vali », où s’effectue la vérification des mises à jour.

## 1.0.3 — Lecture PDF et navigation mobile

- Rendu des pages PDF avant affichage, résolution du canevas plafonnée et recalcul à la largeur utile.
- Changement de page au clavier et zoom avec Ctrl + molette ou par pincement.
- Statuts visibles dans la liste des documents sur téléphone, sélecteur de document dans la visionneuse sur mobile et tablette, et champ de commentaire à 16 px.
- Adresses directes, historique du navigateur et titres d’onglet contextualisés pour les projets et documents.
- Mode sombre retiré et présentation d’« À propos de Vali » harmonisée avec les paramètres.

## 1.0.2 — Navigation et mode sombre

- Accès direct à « À propos de » depuis la navigation latérale de l’administration.
- Cartes Version et Stockage côte à côte sur grand écran, empilées sur mobile.
- Logo sur fond crème en mode sombre et badge Administration assorti au thème.
- Fonds et contrastes du mode sombre corrigés sur les écrans de connexion et dans les formulaires.

## 1.0.1 — Disponibilité et confort de lecture

- Limite de 1 Mio et délai de cinq secondes pour les corps JSON, lus avant les verrous.
- Compression, transfert et vérification des archives en dehors du verrou exclusif. L’import revérifie la session avant la bascule.
- Confirmation du changement d’adresse client, noms de phase uniques par projet et indication du dernier échec d’e-mail réservée au studio.
- Modèles d’e-mails de 6 000 caractères, polices libres hébergées localement et thème sombre mémorisé par onglet.
- Onglet À propos de avec version installée et occupation du volume. Téléchargement de l’image Docker à la demande lors des mises à jour.

## 1.0.0 — Première version stable

- Schéma SQLite initial 1 et migrations numérotées transactionnelles. Les bases prototypes sont refusées.
- Configuration obligatoire du nom du portail et de l’organisation après initialisation du mot de passe, avec logo Vali neutre.

## 0.9.3 — Déploiement Docker et gestion des données

- Déploiement exclusivement via Docker Compose, port local 127.0.0.1:8088.
- Paramètres réorganisés, section À propos et vérification des versions stables.
- Export et import complets des données du portail.

## 0.9.2 — Organisation du projet et mise à jour PDF.js

- Regroupement du backend Go dans `backend/` et gestion de PDF.js par npm, avec intégration de ses ressources à la compilation.
- Regroupement de l’interface, des ressources publiques et de la configuration Vite et TypeScript dans `web/`.
- Mise à jour de PDF.js vers la version 6.2.108 pour corriger la [CVE-2026-16633](https://github.com/advisories/GHSA-hq66-cqwq-w95j).

## 0.9.1 — Installation Docker simplifiée

- Accès direct au portail Docker par l’adresse IP ou le nom du serveur, avec détection automatique de l’adresse visitée et port configurable.
- Rotation des journaux Docker limitée à trois fichiers de 10 Mo et attente du démarrage avec `--wait` dans les commandes d’installation et de mise à jour.
- Guide Docker Compose générique et tests de l’adresse automatique, des paramètres Docker et des liens de partage.

## 0.9.0 — Déploiement simplifié et paramètres mobiles

- Publication des images Docker Linux amd64 et arm64 sur GitHub Container Registry lors des releases stables manuelles (tags versionnés et `latest`).
- Déploiement direct dans Dockhand avec un fichier Compose autonome, port configurable et volume de données persistant. Suppression de la procédure Docker de copie technique et restauration.
- Tests Docker réactivés dans GitHub Actions et paramètres adaptés aux écrans tactiles.

## 0.8.7 — Déploiement Docker

- Installation supplémentaire avec Docker Compose, image autonome et volumes persistants pour les données et les copies techniques.
- Mise à jour Docker par reconstruction de l’image depuis une release stable, avec sauvegarde vérifiée et restauration sur le serveur.
- Guide d’installation commun aux déploiements Docker et systemd.

## 0.8.6 — Relecture client et suivi des e-mails

- Statut « À valider » et historique des e-mails harmonisés.
- Bouton E-mail orange après un envoi réussi pour le document.
- Remarques client exclusivement associées à des repères sur le PDF et avis global facultatif lors de la validation définitive.

## 0.8.5 — Chronologie et actions de relecture

- Envois d’e-mails désactivés pour les PDF dont la relecture est terminée, avec annulation des envois encore en attente.
- Bouton de validation du studio déplacé dans le bloc Relecture, avec le même style que côté client.
- Commentaire général client intégré à la chronologie de la discussion selon sa date de dernière modification ou de création.

## 0.8.4 — Reprise de la lecture

- Mémorisation locale de la dernière page consultée et du niveau de zoom pour chaque PDF, côté studio et client.

## 0.8.3 — Validation définitive

- Suppression du déverrouillage des documents. Les commentaires restent verrouillés après validation client puis administrateur.
- Requêtes de projet regroupées, calcul des empreintes PDF pendant la lecture et aperçu d’e-mail chargé en une seule requête.

## 0.8.2 — Verrouillage et actualisation

- Accès client confirmé dans des fenêtres intégrées et création de projet simplifiée.
- Commentaires verrouillés pour les deux parties après validation administrateur, réouverture depuis les paramètres du document.
- Actualisation automatique des projets, de la discussion, des notifications et des mises à jour.

## 0.8.1 — Ergonomie de la relecture

- Validation du retour client unique, contrôlée côté serveur.
- Déplacement libre du repère avant envoi du commentaire.
- Actions des PDF simplifiées et formulaire d’identité unifié.

## 0.8.0 — Identité et validation définitive

- Identité personnalisable (organisation et logo).
- Projets sans phases initiales, client identifié par son e-mail.
- PDF individuels de 50 Mo, titre obligatoire, suppression définitive et simplification des documents.
- Validation client irréversible et verrouillage des commentaires.
- Partage réutilisable, relance automatique du modèle après un envoi et historique des e-mails.
- Nouveau schéma SQLite 11, sans reprise des prototypes.

## 0.7.0 — Installation, relecture et fiabilité
- Installation en une commande depuis la dernière GitHub Release stable (SHA-256), configuration serveur interactive et unifiée, réédition des paramètres à chaque relance.
- Initialisation unique du mot de passe administrateur depuis le navigateur et restauration serveur vérifiée.
- Filtres de projets, dépôt multiple de PDF avec progression, aperçu client en lecture seule et export ZIP organisé par phase et document.
- Prévisualisation des e-mails et test SMTP depuis l’administration.
- Nettoyage des fichiers PDF orphelins et vérifications automatiques avant publication.
- Chargement différé du lecteur PDF et organisation du frontend par fonctionnalité.

## 0.6.1 — Première connexion et gestion des accès
- Initialisation unique du mot de passe administrateur depuis le navigateur, y compris à l'adresse HTTPS publique, sans tunnel SSH.
- Suppression des anciens mécanismes de configuration du compte et schéma SQLite initial 9. Les bases des versions précédentes sont refusées sans modification.
- Avertissement avec confirmation avant de couper l’accès client et d’invalider ses liens et sessions.

## 0.6.0 — Installation et relecture simplifiées
- Schéma initial allégé et suppression des chemins de compatibilité des prototypes : liens sans expiration, notifications manuelles et confirmation unique. SMTP configuré uniquement dans le portail.
- Modèles d’e-mails Nouveau document et Relance, envoyés uniquement sur demande.
- Commentaire général client unique par révision, épinglé en haut de la discussion.
- Liens clients sans expiration, révocation manuelle et confirmation avant régénération.
- Recherche et installation des mises à jour sur demande, installation serveur simplifiée.

## 0.5.0 — Révisions, validation et confort de lecture
- Choix des phases standard à la création du projet, ajout par sélection de leur nom et suppression définitive des phases.
- Accès client par lien privé réutilisable pendant 30 jours, avec révocation ou régénération depuis le projet.
- Nom du portail personnalisable depuis les paramètres administrateur, appliqué aux interfaces et notifications.
- Téléchargement des PDF annotés avec repères natifs et note contenant la discussion et les décisions, y compris dans le ZIP du projet.
- Suppression définitive confirmée d'un document avec toutes ses révisions ou d'un projet complet ; nettoyage des fichiers, données et accès associés, reprise après interruption et identifiants SQLite auto-incrémentés.
- Discussion directe par commentaires généraux ou repères sur le PDF, avec modification et suppression de ses propres remarques jusqu’au verrouillage. Retour client modifiable après annulation tant que le studio n’a pas verrouillé le PDF, et retour global du studio avec notification et verrouillage en une seule action.
- Notification visuelle des retours clients dans l’espace administrateur, avec compteur permanent et accès direct aux documents en attente de réponse.
- Schéma initial unique avec révisions successives, empreinte SHA-256 obligatoire dès le dépôt et archivage de la révision précédente. Les bases des prototypes sont refusées sans modification.
- Export ZIP du projet avec PDF, annotations et échanges.
- Largeur de la colonne des commentaires ajustable à la souris et mémorisée dans le navigateur.
- Installateur relançable, vérification du port et test SMTP explicite en ligne de commande.
- SMTP configurable depuis les paramètres. Copie technique vérifiée uniquement avant mise à jour.

## 0.4.0 — Go autonome
- Backend Go complet, SQLite pur Go, PDF Go, SMTP TLS, interface TypeScript/Vite embarquée.
- Distribution Linux amd64 et ARM64, aucune configuration Docker.
- Port par défaut 8088, installation systemd isolée.
- GitHub Releases stables avec binaires autonomes, vérification SHA-256, bascule atomique, rollback de l'exécutable.
- Sauvegardes complètes quotidiennes, avant mise à jour et manuelles; téléchargement protégé, restauration hors ligne documentée.
- Changement du mot de passe administrateur depuis les paramètres avec ancien mot de passe, confirmation, révocation de toutes les sessions admin seulement; récupération hors ligne.
- Tous les flux de projets, annotations, décisions et réinitialisations clients conservés. Charte visuelle inchangée.
- Base indépendante, aucune migration destructrice des versions précédentes.
