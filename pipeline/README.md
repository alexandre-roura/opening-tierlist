# Pipeline du catalogue

Construit `catalog/catalog.json`, les vignettes `catalog/thumbs/` et le rapport `catalog/reports/wave-<n>.md`.

```
cd pipeline && npm i
npm run build-catalog -- --wave 1
```

Options : `--size 200` (openings par vague), `--pool 600` (animes AniList les plus populaires),
`--shortlist 3` (présélection = taille × 3 pour les vues YouTube), `--no-youtube`, `--no-thumbs`,
`--refresh` (ignore le cache `.cache/`), `--dry-run` (rapport dans `.cache/`, catalogue inchangé).

Sources : AniList (popularité, franchises), AnimeThemes (vidéos, obligatoire), liste MAL des joueurs
(`seen.yaml`), membres MAL (API officielle si `MAL_CLIENT_ID` est défini, sinon Jikan, sinon les chiffres de la liste MAL), YouTube (vues ; `YOUTUBE_API_KEY` ou `yt-dlp`).
Outils : `ffmpeg`/`ffprobe` pour les vignettes et les durées, `yt-dlp[default]` (`uv tool install "yt-dlp[default]"`).

Réglages et corrections : `curation.yaml`. Qui a vu quoi : `seen.yaml`.
Détails du score et de la sélection : `docs/superpowers/plans/2026-12-13-phase-2-pipeline.md`.
