# Passation

Mis à jour le 2026-12-13 (soir).

## État

- App en ligne sur GitHub Pages (dépôt public `alexandre-roura/opening-tierlist`) et sur le PC Windows d'Alexandre via Tailscale Funnel (`https://desktop-knv16qc.tailb4162d.ts.net/opening-tierlist/`). Les vidéos viennent d'abord du miroir du PC (`/media/<id>.webm`), puis d'AnimeThemes, puis de YouTube.
- **Vague 1 refaite** le 2026-12-13 : toutes les saisons d'une franchise comparées, places données aux OP les plus vus, vu par franchise, 5 Gintama forcés. 200 OP, rapport `catalog/reports/wave-1.md`. Pas encore jouée.
- Miroir : 200/200 fichiers dans `D:/OpeningTierlist/media`, 1080p quand AnimeThemes l'a ; pour les récents sans 1080p, version YouTube 1080p de même durée (`server/youtube.mjs`, choix relus à la main, `--skip=` pour refuser un choix).
- Vignettes : tirées des vidéos du miroir (image la plus représentative des 8 s du moment fort), `catalog/thumbs/`. Script ponctuel, pas encore dans le pipeline.
- Ajouté ce jour : écran Liste, pop-up de notation par critères (touche N, moyenne, tier suggéré qui pulse, bouton « Classer en … »), fondu entre openings, préchargement du suivant, menu partout, corrections des audits (`docs/audits/`).
- 2026-12-14 : gestes tactiles du lecteur (`app/src/game/useScreenTaps.ts`), en ligne. À essayer sur un vrai téléphone (iPhone : le plein écran natif de la vidéo garde les gestes d'iOS).

## Prochaines étapes

0. Playlist YouTube Music (2026-12-14) : code livré, section masquée tant qu'Alexandre n'a pas créé l'ID client Google (`docs/youtube-music.md`). Quand il le donne : le mettre dans `DEFAULT_CLIENT_ID` (`app/src/youtubeMusic/auth.ts`), pousser, `node server/release.mjs`.

1. Faire confirmer par Alexandre les choix de la notation : notes de 1 à 5, égalité vers le meilleur tier, « Tout effacer » garde les notes.
2. Reporter le script des vignettes locales dans le pipeline (option `--thumbs-from <dossier média>`), sinon une reconstruction remet les couvertures.
3. Idées de `docs/audits/2026-12-13-idees.md` : **aucune validée** par Alexandre, ne rien implémenter sans son accord.
4. Liste « vu » de l'ami dans `pipeline/seen.yaml` quand Alexandre la fournit (avant que la vague 1 soit jouée).
5. Vagues 2 et 3 (jusqu'à 500).

## À faire plus tard

- Réencoder les webm du miroir avec l'index en tête (`ffmpeg -c copy -cues_to_front 1`) pour réduire le délai de départ des openings non préchargés.

## Reprendre sur un autre PC

1. Installer Git, Node 22 ou 24, et GitHub CLI (`gh`). Se connecter avec `gh auth login` sur le compte **alexandre-roura** (jamais `alexandre-roura-Vtr`).
2. `gh repo clone alexandre-roura/opening-tierlist` puis, dans le dossier, `git config user.name alexandre-roura`, `git config user.email 78018839+alexandre-roura@users.noreply.github.com`, `git config core.autocrlf false` (config locale du dépôt seulement).
3. `cd app && npm ci && npx playwright install chromium`, puis `cd ../pipeline && npm ci`.
4. App en local : `cd app && npx vite --port 5182`, puis ouvrir http://localhost:5182/opening-tierlist/.
5. Outils externes : `yt-dlp`, `ffmpeg` (winget). Le cache `pipeline/.cache` n'est pas versionné.
6. Ce qui n'est pas dans le dépôt : la progression de partie (IndexedDB du navigateur), le cache du pipeline, les vidéos du miroir, `.claude/`.

## Points ouverts

- Jikan (membres MAL) ne répondait pas le 2026-12-13 : le score se rabat sur les membres donnés par la liste MAL.
- Pousser : seulement en HTTPS avec le jeton `gh` d'`alexandre-roura`.
