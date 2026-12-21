# Pipeline du catalogue

Construit `catalog/catalog.json`, les vignettes `catalog/thumbs/` et le rapport `catalog/reports/wave-<n>.md`.

```
cd pipeline && npm i
npm run build-catalog -- --wave 1
```

Options : `--size 200` (openings par vague), `--pool 600` (animes AniList les plus populaires),
`--theme-pool 3500` (génériques les plus présents dans les playlists AnimeThemes, dont les animes s'ajoutent aux précédents),
`--shortlist 3` (présélection = taille × 3 pour les vues YouTube), `--no-youtube`, `--no-thumbs`,
`--refresh` (ignore tout le cache `.cache/`), `--refresh-only mal,anilist` (seulement ces sources : `mal`, `jikan`, `mal-api`, `anilist`, `animethemes-gql`, `youtube`…),
`--dry-run` (rapport dans `.cache/`, catalogue inchangé), `--allow-degraded` (construire même si la liste MAL ou les recherches YouTube
tombent ; sinon la construction s'arrête sans rien écrire), `--reset-wave` (refait la vague et supprime les suivantes ; refusé pour une vague listée dans `frozenWaves`),
`--thumbs-from <dossier>` (vignettes tirées des vidéos du miroir `<dossier>/<id>.webm` quand elles y sont : image la plus
représentative des 8 s du moment fort ; sinon depuis AnimeThemes). Une vignette déjà présente dans `catalog/thumbs/` n'est jamais refaite.

Plafonds par franchise : cumulés sur toutes les vagues (les OP déjà publiés comptent), voir `curation.yaml`.

Le catalogue est construit d'un coup : 511 openings, une seule vague (le champ `wave` ne sert qu'au pipeline, l'app ne le lit pas).
Le refaire, tant que personne n'a commencé à classer :

1. `npm run build-catalog -- --wave 1 --size 511 --reset-wave --no-thumbs --dry-run`, relire `.cache/wave-1-dry-run.md`, puis sans `--dry-run` ;
2. `npm run youtube-full`, puis les scripts `server/` (plan, download, youtube, verify) ;
3. `npm run build-catalog -- --wave 1 --size 511 --thumbs-from D:/OpeningTierlist/media` pour les vignettes (les ids publiés sont gardés).
   Pour ajouter des openings à une partie commencée : `frozenWaves: [1]`, puis `--wave 2 --size <n>` sans `--reset-wave`.
   Les scores (`popularity.score`) sont recalculés sur tout le catalogue à chaque construction : un seul barème, quelle que soit la vague.

Opening absent d'AnimeThemes : liste `manual` de `curation.yaml` (vidéo YouTube relue à la main). Il est toujours pris, même si sa
franchise est exclue ; il n'a pas de `video.url`, et `server/youtube.mjs` télécharge sa vidéo.
Score : `yt` et `at` (vues YouTube et playlists AnimeThemes) mesurent l'opening et pèsent 95 % ; `al` et `mal` mesurent l'anime.
`unseenSeasonMinViews` : vues exigées d'une saison que personne n'a vue dans une franchise vue (les OP forcés passent quand même).
Openings marqués `nsfw` chez AnimeThemes : gardés, avec leur version sans nudité quand elle existe.
`classics` : openings (id) ou franchises gardés par le réglage « Séries non vues : Classiques seulement » de l'app ; chaque opening
porte `franchiseSeenBy` (joueurs qui ont vu une saison de sa franchise) et `classic`. Après un changement de `classics`,
`npm run annotate` remet ces deux champs à jour sans rien reconstruire (une entrée qui ne désigne rien arrête la commande).
`minSeenBy` : nombre minimal d'openings que chaque joueur connaît. `retire` : ids publiés retirés, jamais repris ensuite.

Cache : la liste MAL est refaite après 1 h, AniList, Jikan et AnimeThemes après 7 jours ; les vues YouTube ne périment pas.
Une réponse GraphQL en erreur n'est jamais mise en cache.

Sources : AniList (popularité, franchises), AnimeThemes (vidéos, obligatoire), liste MAL des joueurs
(`seen.yaml`), membres MAL (API officielle si `MAL_CLIENT_ID` est défini, sinon Jikan, sinon les chiffres de la liste MAL), YouTube (vues ; `YOUTUBE_API_KEY` ou `yt-dlp`).
Outils : `ffmpeg`/`ffprobe` pour les vignettes et les durées, `yt-dlp[default]` (`uv tool install "yt-dlp[default]"`).

Réglages et corrections : `curation.yaml`. Qui a vu quoi : `seen.yaml`.
Détails du score et de la sélection : `docs/superpowers/plans/2026-12-13-phase-2-pipeline.md`.
