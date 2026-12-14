# Pipeline du catalogue

Construit `catalog/catalog.json`, les vignettes `catalog/thumbs/` et le rapport `catalog/reports/wave-<n>.md`.

```
cd pipeline && npm i
npm run build-catalog -- --wave 1
```

Options : `--size 200` (openings par vague), `--pool 600` (animes AniList les plus populaires),
`--shortlist 3` (présélection = taille × 3 pour les vues YouTube), `--no-youtube`, `--no-thumbs`,
`--refresh` (ignore tout le cache `.cache/`), `--refresh-only mal,anilist` (seulement ces sources : `mal`, `jikan`, `mal-api`, `anilist`, `animethemes-gql`, `youtube`…),
`--dry-run` (rapport dans `.cache/`, catalogue inchangé), `--allow-degraded` (construire même si la liste MAL ou les recherches YouTube
tombent ; sinon la construction s'arrête sans rien écrire), `--reset-wave` (refait la vague ; refusé pour une vague listée dans `frozenWaves`),
`--thumbs-from <dossier>` (vignettes tirées des vidéos du miroir `<dossier>/<id>.webm` quand elles y sont : image la plus
représentative des 8 s du moment fort ; sinon depuis AnimeThemes). Une vignette déjà présente dans `catalog/thumbs/` n'est jamais refaite.

Plafonds par franchise : cumulés sur toutes les vagues (les OP déjà publiés comptent), voir `curation.yaml`.

Vague suivante, dans l'ordre : ajouter la vague précédente à `frozenWaves`, `npm run build-catalog -- --wave N --size 150 --no-thumbs --dry-run`
(relire `.cache/wave-N-dry-run.md`), la vraie construction avec `--no-thumbs`, les scripts `server/` (plan, download, youtube, verify),
puis `npm run build-catalog -- --wave N --size 150 --thumbs-from D:/OpeningTierlist/media` pour les vignettes.

Cache : la liste MAL est refaite après 1 h, AniList, Jikan et AnimeThemes après 7 jours ; les vues YouTube ne périment pas.
Une réponse GraphQL en erreur n'est jamais mise en cache.

Sources : AniList (popularité, franchises), AnimeThemes (vidéos, obligatoire), liste MAL des joueurs
(`seen.yaml`), membres MAL (API officielle si `MAL_CLIENT_ID` est défini, sinon Jikan, sinon les chiffres de la liste MAL), YouTube (vues ; `YOUTUBE_API_KEY` ou `yt-dlp`).
Outils : `ffmpeg`/`ffprobe` pour les vignettes et les durées, `yt-dlp[default]` (`uv tool install "yt-dlp[default]"`).

Réglages et corrections : `curation.yaml`. Qui a vu quoi : `seen.yaml`.
Détails du score et de la sélection : `docs/superpowers/plans/2026-12-13-phase-2-pipeline.md`.
