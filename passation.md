# Passation

Mis à jour le 2026-12-13.

## État

- Étapes 1 (écran de partie), 3 (pages) et 4 (PWA, workflow Pages) codées et commitées. Dépôt distant : `alexandre-roura/opening-tierlist`, **privé**, créé le 2026-12-13 pour reprendre le travail sur le PC Windows. GitHub Pages ne marche pas sur un dépôt privé en compte gratuit : le passer en public au moment de publier (tâche 3 du plan d'étape 4).
- Lecteur : contrôles en plein écran, clip YouTube en secours (181/200 openings ont `video.youtube`).
- Étape 2 (pipeline) : code fait et testé dans `pipeline/` (plan `docs/superpowers/plans/2026-12-13-phase-2-pipeline.md`). L'app résout les vignettes locales `thumbs/<id>.webp`.
- **Vague 1 générée** (2026-12-13) : 200 OP, 149 animes, 115 franchises, 75 % d'animes vus par Alex. Rapport : `catalog/reports/wave-1.md`.
- L'API REST d'AnimeThemes et Jikan étaient en panne : le pipeline passe par l'API GraphQL d'AnimeThemes. Le serveur vidéo `v.animethemes.moe` répondait aussi 503 pour la plupart des fichiers : les 200 vignettes sont en repli (couverture AniList) et seules 8 durées sont connues.
- Tant que la vague 1 n'est pas jouée, elle peut être régénérée : les 200 ids publiés sont forcés à chaque reconstruction.

## Prochaines étapes

1. Quand `v.animethemes.moe` répond à nouveau : `cd pipeline && npm run build-catalog -- --wave 1` (tout est en cache sauf ffmpeg/ffprobe) pour faire les vignettes et les durées, puis commit.
2. Si Alexandre fournit un Client ID MAL : `MAL_CLIENT_ID=… npm run build-catalog -- --wave 1` pour avoir les vrais membres MAL.
3. Vagues 2 et 3 (jusqu'à 500) : à 500, le ratio 75/25 ne tient qu'en relâchant le plafond des franchises vues (projection : 248 OP vus sur 500 avec les plafonds actuels ; Alex a 457 OP disponibles sur 204 animes vus). Naruto et One Piece : 15 chacun visés au total.
4. Liste « vu » de l'ami à remplir dans `pipeline/seen.yaml` quand Alexandre la fournit, puis régénérer la vague 1 (elle n'est pas encore jouée, donc pas encore figée).
5. Étape 5 (pipeline v2) : moment fort automatique, vagues suivantes.

## Reprendre sur un autre PC

1. Installer Git, Node 20 ou 22, et GitHub CLI (`gh`). Se connecter avec `gh auth login` sur le compte **alexandre-roura** (jamais `alexandre-roura-Vtr`).
2. `gh repo clone alexandre-roura/opening-tierlist` puis, dans le dossier, `git config user.name alexandre-roura` et `git config user.email 78018839+alexandre-roura@users.noreply.github.com` (config locale du dépôt seulement).
3. `cd app && npm ci && npx playwright install chromium`, puis `cd ../pipeline && npm ci`.
4. App en local : `cd app && npx vite --port 5182`, puis ouvrir http://localhost:5182/opening-tierlist/.
5. Pipeline : outils externes `yt-dlp` (`uv tool install "yt-dlp[default]"` ou `winget install yt-dlp`), `ffmpeg`, `cwebp`. Le cache `pipeline/.cache` n'est pas versionné : la première reconstruction refait les appels (quelques minutes).
6. Ce qui n'est pas dans le dépôt : la progression de partie (IndexedDB du navigateur), le cache du pipeline, `.claude/`.

## Points ouverts

- Jikan (membres MAL) ne répondait pas le 2026-12-13 : le score se rabat sur les membres donnés par la liste MAL.
- Pousser : seulement en HTTPS avec le jeton `gh` d'`alexandre-roura` (les clés SSH du Mac mènent au compte -Vtr).
