# Étape 2 : pipeline v1 et vague 1

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec :** `docs/superpowers/specs/2026-12-03-opening-tierlist-design.md` (5.2 modèle du catalogue, 5.7 pipeline, 6 étape 2, 8 décisions). Règles : `CLAUDE.md`.

**But :** `pipeline/` construit la vague 1 (environ 200 openings) dans `catalog/catalog.json`, avec une vignette par opening dans `catalog/thumbs/`, un moment fort par défaut corrigeable dans `pipeline/curation.yaml`, les données « vu » dans `pipeline/seen.yaml`, et un rapport `catalog/reports/wave-1.md`. L'app lit ce catalogue sans autre changement que la résolution des vignettes locales.

**Sélection voulue par Alexandre (2026-12-13) :** combiner la popularité YouTube de chaque opening, AnimeThemes.moe (catalogue des vidéos), MyAnimeList (membres) et sa propre liste MAL (`yokhinta`).

**Architecture :** des fonctions pures testées (score, franchises, plafonds, sélection, fusion avec le catalogue publié, moment fort) et des adaptateurs réseau minces (AniList, AnimeThemes, MAL, YouTube) derrière un client HTTP avec cache disque (`pipeline/.cache/`, ignoré par git), limite de débit et reprises. Un point d'entrée `src/cli.ts` enchaîne : récupération → score → sélection → fusion → vignettes → écriture → rapport.

**Tech Stack :** Node 20.19, TypeScript strict, `tsx`, `yaml`, Vitest, Biome (mêmes réglages que `app/`). Outils externes : `ffmpeg` (vignettes), `yt-dlp` (vues YouTube, facultatif).

## Contraintes globales

- Aucune dépendance de l'app n'est modifiée. Le pipeline a son propre `package.json`.
- Le client HTTP s'identifie honnêtement (`opening-tierlist-pipeline/0.1`), ne contourne aucune protection (pas de faux user-agent de navigateur) et respecte les limites : AnimeThemes 60 req/min, AniList 25 req/min, Jikan 1 req/s, MAL 1 req/2 s.
- Tout appel réseau passe par le cache disque. Relancer la commande ne refait pas les appels déjà faits (sauf `--refresh`).
- Une source indisponible ne bloque pas la vague : elle est notée dans le rapport, et le score se rabat sur les sources présentes. Seul AnimeThemes est obligatoire (c'est lui qui fournit les vidéos).
- Ids stables : `id` = nom du fichier vidéo AnimeThemes sans extension, sans tags (ex. `TokyoGhoul-OP1`). Un id déjà publié qui disparaît sans `retire` ni `alias` dans `curation.yaml` fait échouer la commande.
- Une vague publiée est figée : construire la vague N recopie à l'identique les thèmes des vagues < N.
- Reconstruire la vague courante (ici la 1, qui contient aujourd'hui 6 openings écrits à la main) garde ses ids : ils sont forcés dans la sélection, leurs données sont rafraîchies, sauf `highlight.source: "manual"` qui est conservé.
- Vignettes : seul média stocké dans le dépôt, webp 200×200 (recadrage carré centré), environ 10 ko. Si `ffmpeg` ne peut pas lire la vidéo, la vignette retombe sur la couverture AniList (URL distante) et le rapport le dit.
- Aucun texte d'interface ajouté.
- Git : commits locaux, ne jamais pousser, jamais le compte `alexandre-roura-Vtr`.

## Score et sélection (paramètres de la vague 1, réglables dans `curation.yaml`)

Pour chaque opening candidat, chaque signal est passé en `log10`, puis normalisé entre 0 et 1 sur l'ensemble des candidats :
- `yt` : vues YouTube de la vidéo la plus vue pour « <anime> opening <n> <titre> <artiste> » ;
- `al` : popularité AniList de l'anime (nombre d'utilisateurs l'ayant en liste) ;
- `mal` : membres MAL de l'anime (Jikan si disponible, sinon les membres donnés par la liste MAL quand l'anime y est, sinon absent) ;
- `at` : signal AnimeThemes, rang de l'opening dans son anime (`1 / (1 + 0,25 × (rang − 1))`, rang = séquence), plus un bonus si la vidéo existe en sans crédits (NC) et en 1080.

`score = Σ poids × signal / Σ poids des signaux présents`, poids par défaut `yt 0.45, al 0.2, mal 0.2, at 0.15`.

Sélection :
1. Candidats : les 600 animes AniList les plus populaires (TV, TV_SHORT, ONA, OVA) + tous les animes vus de la liste MAL, qui ont au moins un OP sur AnimeThemes.
2. Franchise : composantes connexes des relations AniList `PREQUEL`, `SEQUEL`, `PARENT`, `SIDE_STORY` entre candidats. Slug = titre anglais (sinon romaji) de l'anime le plus populaire de la composante, en kebab-case.
3. Plafond par franchise : `max(1, round(1.2 × √(nombre d'OP de la franchise)))`, on garde les meilleurs scores. `curation.yaml` peut fixer un autre plafond par franchise.
4. Mélange : environ 50 % d'openings d'animes vus par au moins un joueur, 50 % d'animes non vus, chaque moitié prise par score décroissant. Si une moitié manque de candidats, l'autre complète.
5. `curation.yaml` : `force` (ids toujours pris, hors plafond), `exclude` (ids ou franchises jamais pris), `highlight` (moment fort manuel), `retire` et `aliases`.

Moment fort par défaut : `start = 45` s, ramené dans `[0, durée − 30]` quand la durée est connue (`source: "default"`). Une valeur de `curation.yaml` donne `source: "manual"`.

## Review Focus

1. **AnimeThemes en panne au lancement** : la commande s'arrête avec un message clair, sans écrire de catalogue partiel. Test : `cli › aborts without AnimeThemes`.
2. **Id publié qui disparaît** : la fusion échoue et liste les ids manquants. Test : `merge › refuses to drop published ids`.
3. **Vague figée** : construire la vague 2 ne modifie aucun octet des thèmes de la vague 1. Test : `merge › keeps earlier waves verbatim`.
4. **Franchise énorme (One Piece, Naruto)** : le plafond s'applique, `force` passe outre. Test : `select › caps franchises, force bypasses cap`.
5. **Pas de vues YouTube** : le score se rabat sur les autres signaux, sans `NaN`. Test : `score › missing signals`.
6. **Vidéo illisible pour ffmpeg** : la vignette retombe sur la couverture, la commande continue. Test : `thumbs › falls back to cover`.

## Tâche 1 : socle du pipeline

**Fichiers :** `pipeline/package.json`, `tsconfig.json`, `biome.json`, `vitest.config.ts`, `README.md`, `src/http.ts`, `src/http.test.ts`, `.gitignore` racine (déjà `pipeline/.cache/`).

- [ ] `package.json` (type module) : scripts `build-catalog` (`tsx src/cli.ts`), `test`, `lint`, `typecheck`. Dépendances : `yaml` ; dev : `tsx`, `typescript`, `vitest`, `@biomejs/biome`, `@types/node`.
- [ ] `http.ts` : `cachedFetch(key, url, init, { limiter, ttl })` qui lit/écrit `.cache/<source>/<sha1>.json`, et `RateLimiter(perMinute)`. Reprises avec attente exponentielle sur 429, 5xx et erreurs réseau (3 essais), en respectant `Retry-After`.
- [ ] Tests : cache touché une seule fois, reprise après 503, limiteur espace les appels (horloge injectée).

## Tâche 2 : sources

**Fichiers :** `src/sources/anilist.ts`, `animethemes.ts`, `mal.ts`, `youtube.ts`, tests avec fixtures dans `test/fixtures/`.

- [ ] AniList : `popularAnime(n)` paginé (50 par page) avec `id, idMal, title{romaji english}, popularity, seasonYear, format, coverImage{large}, relations{edges{relationType node{id}}}` ; `animeByMalIds(ids)` pour compléter avec les animes vus absents du top.
- [ ] AnimeThemes : `themesByAnilistIds(ids)` par paquets de 25 (`filter[has]=resources`, `filter[site]=AniList`, `filter[external_id]=…`, `include=animethemes.animethemeentries.videos,animethemes.song.artists,resources`), pagination suivie. Mapping vers `RawTheme` : OP seulement, pas d'entrée NSFW, entrée de version 1, vidéo de base = sans tags (sinon la plus courte), id = basename sans `.webm`, URL `https://v.animethemes.moe/<basename>`, `hasNc`, `maxResolution`.
- [ ] MAL : `userList(pseudo)` via `load.json` (pagination 300), statut → `seen` ; repli Jikan si `load.json` échoue. `membersByMalId` via Jikan (`/anime/{id}` seulement pour les candidats, avec cache) si Jikan répond, sinon les membres connus par la liste.
- [ ] YouTube : `views(query)` via `YOUTUBE_API_KEY` si présent, sinon `yt-dlp --flat-playlist -J "ytsearch5:<query>"` si présent (max des `view_count`), sinon `undefined`. Cache disque. Désactivable avec `--no-youtube`.

## Tâche 3 : logique pure

**Fichiers :** `src/score.ts`, `src/franchise.ts`, `src/select.ts`, `src/highlight.ts`, `src/merge.ts`, `src/curation.ts`, leurs tests.

- [ ] `score.ts` : normalisation log, poids, signaux manquants.
- [ ] `franchise.ts` : union-find, slug.
- [ ] `select.ts` : plafond, mélange vu/non vu, `force`, `exclude`, cible de taille.
- [ ] `highlight.ts` : défaut et clamp ; manuel depuis la curation.
- [ ] `merge.ts` : vagues antérieures recopiées, ids publiés de la vague courante forcés, garde des ids disparus, `aliases`, `manual` conservé.
- [ ] `curation.ts` : lecture et validation de `curation.yaml` et `seen.yaml` (erreur claire si une clé est inconnue).

## Tâche 4 : vignettes, sortie, rapport, CLI

**Fichiers :** `src/thumbs.ts`, `src/report.ts`, `src/cli.ts`, `pipeline/curation.yaml`, `pipeline/seen.yaml`.

- [ ] `thumbs.ts` : `ffmpeg -ss <start+2> -i <url> -frames:v 1 -vf "crop=min(iw\,ih):min(iw\,ih),scale=200:200" -c:v libwebp -quality 72 catalog/thumbs/<id>.webp`, 4 en parallèle, saute si le fichier existe. Échec → couverture AniList.
- [ ] Catalogue : `thumb` = `thumbs/<id>.webp` (relatif) ou URL distante en repli. Thèmes triés par vague puis id. JSON indenté à 2 espaces.
- [ ] Rapport `catalog/reports/wave-<n>.md` : sources disponibles, ajoutés, retirés, modifiés, part vu/non vu, top franchises, vignettes en repli.
- [ ] CLI : `--wave <n>` (obligatoire), `--size 200`, `--pool 600`, `--no-youtube`, `--no-thumbs`, `--refresh`, `--dry-run` (rapport seul).
- [ ] `seen.yaml` : `players: [{ name: Alex, mal: yokhinta }, { name: Ami, anime: [] }]`. `curation.yaml` : poids, plafonds, `force`, `exclude`, `highlight`, `retire`, `aliases` (vides ou commentés).

## Tâche 5 : l'app lit les vignettes locales

**Fichiers :** `app/src/catalog/catalog.ts`, `app/src/catalog/catalog.test.ts`.

- [ ] `loadCatalog` résout `thumb` relatif (`thumbs/…`) via `import.meta.glob("../../../catalog/thumbs/*.webp", { eager: true, query: "?url", import: "default" })`, sinon garde l'URL. Une vignette manquante retombe sur `anime.cover`.
- [ ] Le test ne fige plus 6 thèmes : ids uniques, vagues connues, chaque `thumb` résolu non vide, `TokyoGhoul-OP1` présent.
- [ ] Biome, tsc, vitest, playwright et `npm run build` passent dans `app/`.

## Tâche 6 (contrôleur) : générer la vague 1

- [ ] `npm run build-catalog -- --wave 1` ; relire `catalog/reports/wave-1.md` (taille, part vu, plafonds, franchises absurdes) ; ajuster `curation.yaml` si besoin.
- [ ] Vérifier dans l'app (dev, port 5180) que la partie joue des openings de la vague et que les vignettes s'affichent.
- [ ] Mettre à jour `memory.md` et `passation.md`. Commit local.
