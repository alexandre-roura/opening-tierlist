# Opening Tierlist : règles de travail

Tier list d'openings d'anime pour deux amis : chaque opening se joue (extrait, intro ou complet) au moment de le classer.

## À lire en arrivant

1. Ce fichier (règles).
2. `memory.md` (faits durables du projet).
3. `passation.md` (où on en est, prochaines étapes).
4. Selon la tâche : la spec `docs/superpowers/specs/2026-12-03-opening-tierlist-design.md`, le plan de l'étape en cours dans `docs/superpowers/plans/`, `PRODUCT.md`, `DESIGN.md`.

## Mise à jour obligatoire

Chaque agent (ou Claude lui-même) met à jour ces trois fichiers quand c'est nécessaire, dans le même commit que le travail concerné :
- `CLAUDE.md` quand une règle de travail, une commande ou une convention change ;
- `memory.md` quand on apprend un fait durable (décision de l'utilisateur, contrainte d'une API, piège rencontré) ;
- `passation.md` à la fin de chaque session de travail ou étape : état réel, ce qui reste, les blocages.

Ne rien y mettre qui se lit déjà dans le code ou l'historique git.

## Langue et textes

- Répondre à Alexandre en français. Commits et code : messages et commentaires courts, en français ou en anglais comme le reste du fichier.
- Interface : seulement les textes fixés par la spec (5.6) et les maquettes approuvées. Pas de slogan, pas de texte gris d'aide ou de sous-titre, jamais une phrase de chat recopiée telle quelle.

## Git et GitHub

- **Ne JAMAIS utiliser le compte GitHub `alexandre-roura-Vtr`** (ni `alexandre-roura-vtr`). Uniquement `alexandre-roura`. Dépôt visé : `alexandre-roura/opening-tierlist` (public, GitHub Pages).
- Pour `gh` : `GH_TOKEN=$(gh auth token --user alexandre-roura) gh …`.
- L'identité git locale du dépôt est déjà réglée (`alexandre-roura`). Ne jamais toucher à la config git globale.
- Pousser sur `main` déploie GitHub Pages : seulement avec l'accord d'Alexandre (donné le 2026-12-13 pour déployer), et toujours après lint, types, tests et e2e au vert en local.

## Stack

- `app/` : Vite 8, React 19, TypeScript strict, React Router 7, @dnd-kit, Dexie 4, Zustand 5, CSS Modules, vite-plugin-pwa. Base `/opening-tierlist/`.
- `pipeline/` : Node + TypeScript lancé avec `tsx`, Vitest, Biome. Construit `catalog/`.
- `catalog/` : `catalog.json` (lu par l'app au build), `thumbs/` (vignettes webp), `reports/` (rapport de construction).
- Node local : 24 sur le PC Windows (20.19.3 sur le Mac). Node 22 en CI. Ne pas monter les dépendances existantes sans raison.

## Commandes

App (depuis `app/`) :
- Lint : `node_modules/.bin/biome check .`
- Types : `npx tsc --noEmit`
- Tests : `npx vitest run`
- E2E : `npx playwright test` (port 5180). **Ne jamais toucher au port 5173.**
- Build : `npm run build`

Pipeline (depuis `pipeline/`) :
- Lint : `node_modules/.bin/biome check .`
- Types : `npx tsc --noEmit`
- Tests : `npx vitest run`
- Construire le catalogue : `npm run build-catalog -- --wave 1 --size 511` (marche à suivre et options dans `pipeline/README.md`). La construction s'arrête si la liste MAL ou les recherches YouTube tombent (`--allow-degraded` pour passer outre). `--reset-wave` refait toute la sélection : relire ensuite les entrants, et `youtube-full` est à relancer. Dès qu'une partie a commencé, mettre la vague dans `frozenWaves` de `curation.yaml`.
- Les vagues n'existent que dans le pipeline : rien dans l'app (texte, filtre, compteur, file de lecture) ne les montre ni ne les distingue.

## Serveur vidéo (PC Windows)

- Scripts dans `server/` (Node, sans dépendance) : `plan.mjs` (choix du fichier 1080p par opening), `download.mjs`, `youtube.mjs` (1080p YouTube de même durée pour les récents sous 1080p), `verify.mjs` (manque, doublon, résolution, durée TV ; rapport `D:/OpeningTierlist/media/verify-report.md`), `serve.mjs` (port 8787, Range, ETag, CORS limité à Pages, Tailscale et localhost, app sous /opening-tierlist/), `supervise.mjs` (relance avec délai croissant), `release.mjs` (build propre de `main` dans `D:/OpeningTierlist/app`, servi à la place de `app/dist`), `start.ps1` (lancé par la tâche planifiée « OpeningTierlist » au démarrage du PC, session ouverte ou non ; `install-task.ps1` la réinstalle, en administrateur). Fonctions pures dans `lib.mjs`, tests : `node --test server/*.test.mjs`.
- Après un changement de catalogue : `npm run youtube-full` dans `pipeline/` (chanson complète pour YouTube Music), `node server/plan.mjs`, `node server/download.mjs`, `node server/youtube.mjs` (essai `--dry` relu, refus en `--skip=`, voir memory.md), `node server/verify.mjs`, les vignettes (`npm run build-catalog -- --wave 1 --size 511 --thumbs-from D:/OpeningTierlist/media` dans `pipeline/`), puis, après chaque commit de l'app sur `main` : `node server/release.mjs` (l'app servie ne vient jamais de l'arbre de travail).
- yt-dlp et Tailscale viennent de winget ; Funnel : `tailscale funnel --bg 8787`.

## Conventions

- YouTube Music (page Musique, signets, popup playlists) : `app/src/youtubeMusic/`, tout est décrit dans `docs/youtube-music.md`. Touches réservées (jamais un tier) : F, I, J, L, M, N, P, R, V. Aussi : Maj+M (signet), ↑ ↓ (volume), / (recherche), Ctrl+Z, Ctrl+Maj+Z ou Ctrl+Y (rétablir).

- Racine CSS à 15 px (`1rem` = 15 px, calculs JS compris). Couleurs et mesures : seulement les tokens de `DESIGN.md` / `app/src/styles/tokens.css`. La couleur est réservée aux tiers.
- Aucun prochain opening n'apparaît dans le DOM.
- Aucune vidéo ni image d'anime n'est téléchargée dans le dépôt. Exceptions : les vignettes produites par le pipeline (`catalog/thumbs/`, webp 200 px) et les médias des critères (`app/src/content/assets/`, accord d'Alexandre du 2026-12-20). Les voix de `app/src/board/voices/` sont de la synthèse VOICEVOX, conditions dans `docs/voix.md`.
- Les identifiants d'opening (`id`, ex. `TokyoGhoul-OP1`) sont stables. Une vague jouée est figée. Un id publié ne disparaît jamais sans alias ou retrait explicite dans `pipeline/curation.yaml`.
- Les tests e2e ne jouent jamais de son. **Aucun test ou aperçu lancé par un agent ne doit sortir du son sur les machines d'Alexandre** : navigateur en mode muet ou headless, URL avec `?mute`, onglet fermé dès la vérification finie.
- TDD pour la logique pure (sélection, score, fusion du catalogue, file, lecteur).
