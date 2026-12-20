# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Délégué : l'utilisateur demande les bonnes pratiques et des librairies récentes, sans imposer de framework. Le choix est consigné dans `docs/superpowers/specs/2026-12-03-opening-tierlist-design.md` : application 100 % navigateur, sans backend, et pipeline de données hors ligne.

## Users

Deux amis assis devant le même écran (PC ou téléphone) qui construisent ensemble une seule tier list d'openings d'anime. Ils regardent, réagissent, débattent, puis placent l'opening dans un tier. Une seule personne tient la souris ou l'écran à la fois.

## Product Purpose

Faire une tier list d'openings où chaque opening se joue vraiment : un extrait de 15 à 30 s sur le moment le plus fort (le « trigger »), avec la possibilité de passer à l'opening complet, puis on enchaîne avec le suivant. La tier list se construit petit à petit, sur de nombreuses soirées. Le succès, c'est une tier list de plusieurs centaines d'openings qui leur ressemble, et des soirées où classer est un plaisir et pas une corvée.

## Positioning

Contrairement à TierMaker, où l'on glisse des images, ici on écoute et on regarde chaque opening au moment de le classer. Le catalogue est choisi avec soin, on ne prend pas « tout et n'importe quoi ».

## Operating Context

- Même écran, deux personnes, souvent le soir, son allumé.
- Partie sans fin fixe : un seul catalogue d'environ 500 OP, qui peut encore grandir. La progression est sauvegardée en continu et on reprend exactement là où on s'était arrêté.
- Ordre de passage aléatoire, sans enchaîner deux OP de la même franchise, et sans jamais montrer les prochains (suspense).
- La tier list complète reste visible et modifiable : on peut y déplacer un opening déjà classé.

## Capabilities and Constraints

- Vidéos : AnimeThemes.moe (webm sans générique, liés aux ID MAL/AniList). La version TV d'environ 1 min 30 sert de version « complète ».
- Extrait « moment fort » : zone par défaut, puis détection automatique (pic du graphique « Les plus revus » de YouTube calé sur la vidéo, ou analyse audio), puis corrections manuelles (exemple : Unravel commence à 0:00). Correction possible en direct dans l'app.
- Lecteur : trois versions, Intro (les 10 premières secondes, comme le démarrage d'un blind test), Extrait (moment fort) et Complet, avec une barre de lecture classique. Chaque version garde sa position.
- Réécoute : on peut revoir et réécouter un opening déjà classé dans le lecteur principal, puis revenir à la partie.
- Catalogue : les OP les plus populaires (AniList/MAL et vues YouTube), mélangés avec ceux qu'ils ont vus. L'un a un compte MAL, l'autre non (sélection à la main). Des séries qu'aucun des deux n'a vues entrent aussi. Les séries longues (Naruto, One Piece) peuvent garder bien plus de 3 OP, mais pas forcément tous : la popularité de chaque OP décide. Un fichier de curation à la main permet d'ajouter, d'exclure et de corriger.
- Tiers modifiables : on peut renommer, ajouter (jusqu'à 10), réordonner, recolorer (palette pastel) et supprimer des tiers. Les openings d'un tier supprimé passent au tier suivant, avec Annuler.
- Tier list façon TierMaker : une couleur par tier, une image par opening, tout visible d'un coup. On classe et on reclasse par glisser-déposer : toute la carte de l'opening se glisse, et elle rétrécit à la taille d'une case au-dessus d'un tier.
- Les badges « vu par » ont peu d'importance.
- 100 % local (navigateur), pas de comptes. Export/import JSON pour sauvegarder ou changer d'appareil.
- Pages : accueil, partie (classement), tier list complète, paramètres, critères. Le contenu de la page critères sera fourni plus tard par l'utilisateur.
- Plus tard : endings, OST, mode mixte.

## Evidence on Hand

- Maquette retenue : `mockups/k-tiermaker.html` (avec `mockups/core.js`). Les autres maquettes du dossier sont des pistes écartées.
- Aucun asset de marque. Les visuels (couvertures AniList, vidéos AnimeThemes) viennent de sources publiques ; aucun asset inventé ne doit être présenté comme officiel.

## Product Principles

1. La musique d'abord : l'opening qui joue est le cœur de l'écran de partie.
2. Classer doit être immédiat : un geste, pas un formulaire.
3. Sobre, juste le nécessaire : la couleur est réservée aux tiers.
4. Une partie longue doit rester légère : progression visible, reprise sans friction, annulation possible.
5. Ça marche aussi bien au doigt qu'à la souris.
