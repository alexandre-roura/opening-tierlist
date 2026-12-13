# Passation

Mis à jour le 2026-12-13.

## État

- Étapes 1 (écran de partie), 3 (pages) et 4 (PWA, workflow Pages) codées et commitées. Rien n'est poussé : le dépôt GitHub `alexandre-roura/opening-tierlist` n'existe pas encore côté distant (tâche 3 du plan d'étape 4 pas faite).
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

## Points ouverts

- Jikan (membres MAL) ne répondait pas le 2026-12-13 : le score se rabat sur les membres donnés par la liste MAL.
- Pousser et créer le dépôt distant : attendre l'accord explicite d'Alexandre.
