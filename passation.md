# Passation

Mis à jour le 2026-12-21.

## État

- **511 openings** (2026-12-20, `catalogue-500` fusionnée dans `main` avec l'accord d'Alexandre) : un seul catalogue, plus aucune vague dans l'app, liste MAL de l'ami, classiques ajoutés, 11 openings remis par Alexandre. Rapport `catalog/reports/wave-1.md`. Détail pour lui dans `opening-tierlist-changements-500.md` et `opening-tierlist-liste-500.md` (à côté du dépôt).
- 39 ids de l'ancienne app sont retirés (`retire` dans `curation.yaml`). Les vidéos sorties du catalogue vont dans `D:/OpeningTierlist/hors-catalogue/`, jamais supprimées.
- `video.url` est devenu facultatif dans le catalogue : `Pokemon-OP1-FR` n'a qu'une vidéo YouTube (`manual` dans `curation.yaml`).
- App en ligne sur GitHub Pages (dépôt public `alexandre-roura/opening-tierlist`) et sur le PC Windows d'Alexandre via Tailscale Funnel (`https://desktop-knv16qc.tailb4162d.ts.net/opening-tierlist/`). Les vidéos viennent d'abord du miroir du PC (`/media/<id>.webm`), puis d'AnimeThemes, puis de YouTube.
- **Vague 1 refaite** le 2026-12-13 : toutes les saisons d'une franchise comparées, places données aux OP les plus vus, vu par franchise, 5 Gintama forcés. 200 OP, rapport `catalog/reports/wave-1.md`. Pas encore jouée.
- Miroir (2026-12-20) : 511/511 vidéos, 376 en 1080p, 135 en dessous (liste dans `media/verify-report.md`), aucun doublon.
- Miroir : 200/200 fichiers dans `D:/OpeningTierlist/media`, 1080p quand AnimeThemes l'a ; pour les récents sans 1080p, version YouTube 1080p de même durée (`server/youtube.mjs`, choix relus à la main, `--skip=` pour refuser un choix).
- Vignettes : tirées des vidéos du miroir (image la plus représentative des 8 s du moment fort), `catalog/thumbs/`, par le pipeline (`--thumbs-from D:/OpeningTierlist/media`).
- **Vague 2** le 2026-12-14 : 150 OP (350 au total), vague 1 figée (`frozenWaves: [1]`, octets inchangés, vignettes et vidéos comprises). Plafonds de franchise cumulés sur les vagues, une même chanson jamais reprise dans sa franchise. 75 % de franchises vues. Rapport `catalog/reports/wave-2.md`. Miroir 350/350. Pas encore jouée.
- Ajouté ce jour : écran Liste, notation par critères (touche N), fondu entre openings, préchargement du suivant, menu partout, corrections des audits (`docs/audits/`).
- 2026-12-14 : gestes tactiles du lecteur (`app/src/game/useScreenTaps.ts`), en ligne. À essayer sur un vrai téléphone (iPhone : le plein écran natif de la vidéo garde les gestes d'iOS).

- 2026-12-20 : mis en ligne avec l'accord d'Alexandre, depuis la branche `idees/tout` : les 16 idées validées par Alexandre, la lecture dans la Liste, le menu au clic droit (cases et carte du lecteur). À essayer sur un vrai téléphone.
- 2026-12-20 : mis en ligne avec l'accord d'Alexandre, depuis la branche `idees/ui-audit` : propositions 1 à 12 de l'audit UI (la 8 en pastille blanche qui glisse), composant Select, battement du signet, barre de lecture refaite, correction du serveur vidéo (503 à tort). La 13 (thème sombre) est faite à part. À essayer sur un vrai téléphone et avec un vrai compte Google.
- 2026-12-20, deuxième mise en ligne depuis `idees/ui-audit`, avec l'accord d'Alexandre : fenêtre des playlists (clics qui n'atteignent plus la vidéo, 36rem au plus, titres d'une playlist, deuxième ajout confirmé), « Version au lancement » suivie partout (réécoute et duels aussi), fenêtre de notation déplaçable sur ordinateur. Playlists testées avec un faux compte Google seulement.
- 2026-12-20 : mis en ligne avec l'accord d'Alexandre, depuis la branche `idees/animations` : thème sombre, animations (glisser, duel, fin de la tier list avec feux d'artifice, personnages et voix, stats, lecture), accueil en constellation avec « Reprendre », ciel étoilé, tris de A à Z dans la Liste. À essayer sur un vrai téléphone.
- 2026-12-21 : réglage « Séries non vues » (Paramètres, « Toutes » / « Classiques seulement », par défaut « Classiques seulement »), branche `option-series-vues`, mise en ligne le 2026-12-21 avec l'accord d'Alexandre. Catalogue annoté sans reconstruction (`franchiseSeenBy`, `classic`, `npm run annotate`) : 416 openings gardés, 95 sortent (liste pour Alexandre : `opening-tierlist-option-series-vues.md` à côté du dépôt). Liste des classiques choisie en partie par moi : son avis attendu.

## Prochaines étapes

- Alexandre écoute les génériques français de Pokémon (`9TYUqgwelPU`) et de Yu-Gi-Oh! (`v6xGaFY52Sw`), jamais vérifiés à l'oreille.

0. YouTube Music v2 (2026-12-14, maquettes 1, 2, 3, 6A, 7, 8 validées par Alexandre ; 4 et 5 sans avis, faites) : page Musique, aperçu, signets, popup playlists depuis le lecteur, versions 1 min 30 / complète (183 openings sur 350 ont leur chanson complète, les autres gardent 1 min 30). À tester par Alexandre ; maquettes : https://claude.ai/artifact/E4KyDaXQsQCRM9ebeQ9kt9.

1. Notation « radar » : validée par Alexandre et mise en ligne le 2026-12-20 (remplace la pop-up de notes). À essayer sur un vrai téléphone (balayage, fluidité). Réglages qu'il n'a pas commentés : « Tout effacer » garde les notes ; « Sans note » retire une note déjà donnée ; les notes se ferment en entrant ou en sortant du plein écran. Dans le dossier principal, `main` local est en retard et `passation.md` y a une modification non commitée (ancienne étape 1, remplacée par cette ligne) : `node server/release.mjs origin/main` évite d'y toucher.
3. Idées de `docs/audits/2026-12-13-idees.md` : 16 validées par Alexandre le 2026-12-19 et faites (3, 4, 5, 8, 9, 10, 11, 12, 14, 18, 19, 20, 25, 26, 27, 28, branche `idees/tout`) ; ne rien implémenter des autres sans son accord.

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

- Durées dans le catalogue : `ffprobe` du pipeline échoue presque toujours sur `v.animethemes.moe` depuis le PC (7/150 en vague 2, 8/200 en vague 1) ; le moment fort reste à 45 s par défaut. Piste : lire la durée dans le miroir quand `--thumbs-from` est donné.
- One Piece OP13 à 21 et Chainsaw Man Reze : 150 s, signalés par `verify.mjs`, gardés (versions TV de l'époque).

- Jikan (membres MAL) ne répondait pas le 2026-12-13 : le score se rabat sur les membres donnés par la liste MAL.
- Pousser : seulement en HTTPS avec le jeton `gh` d'`alexandre-roura`.
