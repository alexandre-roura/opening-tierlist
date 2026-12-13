# Passation

Mis à jour le 2026-12-13.

## État

- Étapes 1 (écran de partie), 3 (pages) et 4 (PWA, workflow Pages) codées et commitées. Rien n'est poussé : le dépôt GitHub `alexandre-roura/opening-tierlist` n'existe pas encore côté distant (tâche 3 du plan d'étape 4 pas faite).
- Étape 2 (pipeline) : code fait et testé dans `pipeline/` (plan `docs/superpowers/plans/2026-12-13-phase-2-pipeline.md`). L'app résout les vignettes locales `thumbs/<id>.webp`.
- **Vague 1 pas encore générée** : `api.animethemes.moe` renvoyait 503 (panne de leur côté) le 2026-12-13 à partir de 14 h 40 UTC. `catalog/catalog.json` contient toujours les 6 openings écrits à la main.

## Prochaines étapes

1. Quand AnimeThemes répond : `cd pipeline && npm run build-catalog -- --wave 1`, relire `catalog/reports/wave-1.md`, ajuster `curation.yaml`, relancer (le cache rend ça rapide).
2. Vérifier dans l'app (`cd app && npm run dev`, ou e2e sur 5180) : openings variés, vignettes visibles. Relancer biome, tsc, vitest, playwright dans `app/`.
3. Commit local du catalogue, des vignettes et du rapport.
4. Liste « vu » de l'ami à remplir dans `pipeline/seen.yaml` quand Alexandre la fournit, puis régénérer la vague 1 (elle n'est pas encore jouée, donc pas encore figée).
5. Étape 5 (pipeline v2) : moment fort automatique, vagues suivantes.

## Points ouverts

- Jikan (membres MAL) ne répondait pas le 2026-12-13 : le score se rabat sur les membres donnés par la liste MAL.
- Pousser et créer le dépôt distant : attendre l'accord explicite d'Alexandre.
