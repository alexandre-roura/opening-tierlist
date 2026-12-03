# Étape 1 — Écran de partie : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** l'écran de partie de la maquette K en vrai, dans une app Vite + React, sur un mini catalogue de 6 openings, avec persistance locale, annulation sur 30 niveaux et reprise exacte après rechargement.

**Architecture :** une app statique dans `app/`, qui lit `catalog/catalog.json` au build. La logique est faite de fonctions pures testées (ordre fractionnaire, file d'attente, fenêtre d'extrait, index d'insertion) plus une couche Dexie (`actions.ts`) qui écrit placements, historique et état de la file dans une seule transaction. L'UI React lit Dexie via `useLiveQuery` et garde l'éphémère (lecteur, toast, glisser) dans Zustand.

**Tech Stack :**
- Vite 8, React 19.3, TypeScript 7 (strict), React Router 8 (mode librairie).
- @dnd-kit/core 6.3 + @dnd-kit/sortable 10, Dexie 4.4 + dexie-react-hooks 4.4, Zustand 5, fractional-indexing 4.
- @fontsource/hanken-grotesk 5, CSS Modules.
- Biome 2.6, Vitest 5 + Testing Library 16 + jsdom + fake-indexeddb 6, Playwright 1.65.
- Node ≥ 20.19 (installé : 20.19.3).

**Spec :** `docs/superpowers/specs/2026-12-03-opening-tierlist-design.md`. Système visuel : `DESIGN.md`. Référence d'interaction : `mockups/k-tiermaker.html` + `mockups/core.js`. Lire les trois avant de commencer.

## Global Constraints

- Racine CSS `font-size: 15px` : `1rem` = 15 px partout, calculs JS compris.
- Couleurs, rayons, espacements, ombres, courbe `cubic-bezier(.2,.8,.2,1)` : valeurs exactes du front matter de `DESIGN.md`, exposées en variables CSS dans `app/src/styles/tokens.css`. Aucune couleur hors de ce fichier.
- La couleur de tier n'apparaît que sur les cases de tier.
- Aucun prochain opening n'est jamais rendu dans le DOM : ni titre, ni vignette, ni compteur « restants ».
- Tout le texte visible est en français.
- Plancher typographique 0.75rem, contraste AA (corrige les légendes à 0.66rem et le compteur à 60 % d'opacité de K).
- Glisser : souris dès 6 px de mouvement ; doigt après 250 ms d'appui (tolérance 5 px), un glissement rapide fait défiler la page.
- Raccourcis : `1`–`5` et `S A B C D` pour classer, Espace pour pause, `F` pour extrait/complet, `→` pour passer, `Ctrl/Cmd+Z` pour annuler. Ils sont ignorés dans `input, textarea, [role=slider]`.
- Durée d'extrait par défaut : 25 s. Pas de la barre au clavier : 5 s.
- Historique : 30 entrées maximum, conservé après rechargement.
- `prefers-reduced-motion: reduce` coupe toutes les transitions et animations.
- Les tests e2e ne jouent jamais de son : la vidéo est interceptée et l'URL porte `?mute`.
- Git : identité locale du dépôt (`alexandre-roura`), déjà configurée. Ne jamais toucher à la config globale.

## Review Focus

1. **Vidéo introuvable ou réseau coupé** : la carte affiche « Vidéo indisponible » à la place de l'image, « Passer » et le classement marchent toujours, et rien ne boucle. Test : Task 6, `PlayerCard › video error`.
2. **Tout est classé ou passé** : la file rend `null`, l'écran affiche « Tout est classé pour l'instant » sans carte, et le tableau reste utilisable. Test : Task 3, `pickNext › returns null when nothing left`, puis Task 9, `GamePage › empty queue`.
3. **Moment fort trop près de la fin** (`start + 25 > duration`) : la fenêtre est ramenée à `[max(0, duration − 25), duration]` et la boucle ne repart jamais au-delà de la vidéo. Test : Task 4, `clipRange › clamps to duration`.
4. **Opening classé mais absent du catalogue** (vague retirée ou id disparu) : la case s'affiche depuis l'instantané, avec `aria-label` suffixé « (retiré du catalogue) », et reste déplaçable. Test : Task 7, `Board › renders snapshot for unknown theme`.
5. **Annuler sans historique, ou `Ctrl+Z` dans la barre de lecture** : aucun effet et aucune erreur. Test : Task 5, `undo › no-op on empty history`, puis Task 8, `shortcuts › ignored on slider`.

---

## Structure des fichiers

```
opening-tierlist/
  catalog/catalog.json              mini catalogue (6 OP) — remplacé par le pipeline à l'étape 2
  app/
    package.json, vite.config.ts, tsconfig.json, biome.json, playwright.config.ts, index.html
    src/
      main.tsx                      router + montage
      App.tsx                       layout racine (en-tête, <Outlet/>)
      styles/tokens.css             variables DESIGN.md
      styles/base.css               @layer reset, base, racine 15px
      catalog/types.ts              Theme, Catalog
      catalog/catalog.ts            loadCatalog(), resolveId()
      domain/tiers.ts               TIERS, Tier
      domain/order.ts               keyAt()
      domain/queue.ts               mulberry32(), pickNext()
      domain/insertion.ts           insertionIndex()
      player/clip.ts                clipRange(), shouldLoop(), toFrac(), fromFrac()
      db/db.ts                      Dexie, tables, types persistés
      db/actions.ts                 rank(), move(), skip(), undo(), ensureCurrent()
      db/hooks.ts                   usePlacements(), useCurrentTheme(), useRankedCount()
      state/ui.ts                   store Zustand (mode, toast, drag, playing)
      game/GamePage.tsx (+ .module.css)
      game/PlayerCard.tsx (+ .module.css)   carte + mode flottant
      game/SeekBar.tsx (+ .module.css)
      game/usePlayer.ts             branchement <video> ↔ clip.ts ↔ store
      game/useShortcuts.ts
      game/DndBoard.tsx             DndContext, capteurs, DragOverlay, onDragEnd
      game/DragGhost.tsx (+ .module.css)
      game/UndoToast.tsx (+ .module.css)
      board/Board.tsx (+ .module.css)       réutilisé par la page Tier list (étape 3)
      board/TierRow.tsx
      board/Tile.tsx
    test/setup.ts                   jest-dom + fake-indexeddb/auto
    e2e/fixtures/clip.webm          vidéo muette 90 s générée par ffmpeg
    e2e/game.spec.ts
```

Les tests unitaires sont posés à côté du fichier testé (`order.test.ts` à côté de `order.ts`).

---

### Task 1 : Socle de l'app

**Files :**
- Create : `app/package.json`, `app/vite.config.ts`, `app/tsconfig.json`, `app/biome.json`, `app/index.html`, `app/src/main.tsx`, `app/src/App.tsx`, `app/src/App.module.css`, `app/src/styles/tokens.css`, `app/src/styles/base.css`, `app/test/setup.ts`, `app/src/App.test.tsx`
- Modify : `.gitignore` (ajouter `app/test-results/`, `app/playwright-report/`)

**Interfaces :**
- Produces : routes `/` (redirige vers `/partie`) et `/partie` (placeholder `<h1>Partie</h1>` remplacé en Task 9). `base` Vite = `/opening-tierlist/`, et le router utilise `basename: import.meta.env.BASE_URL`. Les scripts npm `dev`, `build`, `test`, `test:e2e`, `lint`, `typecheck`.

- [ ] **Step 1 : Initialiser `app/`.** `npm create vite@latest app -- --template react-ts`, puis installer les dépendances aux versions de la Tech Stack. `vite.config.ts` contient `base: "/opening-tierlist/"`, `server.fs.allow: [".."]` (pour lire `../catalog`), `css.modules.localsConvention: "camelCaseOnly"` et un bloc `test` : `environment: "jsdom"`, `setupFiles: ["./test/setup.ts"]`, `exclude: ["e2e/**", "node_modules/**"]`. `tsconfig` : `strict`, `noUncheckedIndexedAccess`, `resolveJsonModule`. Biome : formatter à 2 espaces, `lineWidth` 110.
- [ ] **Step 2 : Tokens.** `tokens.css` déclare sous `:root` chaque couleur, rayon, espacement et ombre de `DESIGN.md` en `--color-*`, `--radius-*`, `--space-*`, `--shadow-float`, `--shadow-lift`, plus `--ease: cubic-bezier(.2,.8,.2,1)`, `--tile: 5.5rem` et `--tier-col: 5.5rem` (4rem et 3.5rem sous `@media (max-width: 860px)`). `base.css` déclare `@layer reset, base, components;`, `html { font-size: 15px }`, la police Hanken Grotesk (import `@fontsource/hanken-grotesk/400.css`, `600.css`, `700.css` dans `main.tsx`), le fond `--color-paper`, le focus encre 2px et le bloc reduced-motion global.
- [ ] **Step 3 : Test qui échoue.** `App.test.tsx` rend le router en mémoire (`createMemoryRouter` avec les routes exportées par `main.tsx` sous le nom `routes`) sur `/`, puis vérifie `screen.getByRole("heading", { name: "Partie" })` et la présence du lien « Openings » dans l'en-tête.
- [ ] **Step 4 :** `npm test -- App` → FAIL.
- [ ] **Step 5 : Implémenter.** `export const routes: RouteObject[]` dans `main.tsx`. `App.tsx` contient un en-tête d'une ligne (nom « Openings » à gauche, emplacement compteur à droite) puis `<Outlet/>`, dans un conteneur de 1320 px max avec des marges `clamp(1rem, 3vw, 2rem)`, 1rem en haut et 6rem en bas.
- [ ] **Step 6 :** `npm test && npm run typecheck && npm run lint && npm run build` → tout passe.
- [ ] **Step 7 : Commit** `chore(app): scaffold Vite + React app with design tokens`.

---

### Task 2 : Catalogue

**Files :**
- Create : `catalog/catalog.json`, `app/src/catalog/types.ts`, `app/src/catalog/catalog.ts`, `app/src/catalog/catalog.test.ts`

**Interfaces :**
- Produces :
  - `type Theme` exactement comme la spec 5.2, avec en plus `seenBy?: string[]`.
  - `type Catalog = { schemaVersion: 1; generatedAt: string; waves: number[]; aliases: Record<string, string>; themes: Theme[] }`.
  - `loadCatalog(raw?: Catalog): { themes: Theme[]; byId: Map<string, Theme>; aliases: Record<string, string> }`. Sans argument, il lit le JSON importé.
  - `resolveId(id: string, aliases: Record<string,string>): string`, qui suit la chaîne d'alias et s'arrête sur un cycle.

- [ ] **Step 1 : Écrire `catalog.json`.**
  - Les 6 OP de `mockups/core.js` (`QUEUE`) : id = slug AnimeThemes (`TokyoGhoul-OP1`, `ShingekiNoKyojin-OP1`, `ChainsawMan-OP1`, `JujutsuKaisen-OP1`, `KimetsuNoYaiba-OP1`, `NarutoShippuuden-OP3`).
  - `highlight.start` = le `hi` de la maquette, avec `source: "manual"` pour Unravel et `"default"` sinon.
  - `thumb` et `anime.cover` = l'URL `COVERS` de la maquette.
  - anilistId : 20605, 16498, 127230, 113415, 101922, 1735.
  - franchises : `tokyo-ghoul`, `attack-on-titan`, `chainsaw-man`, `jujutsu-kaisen`, `demon-slayer`, `naruto`.
  - `wave: 1`, `waves: [1]`, `aliases: {}`.
- [ ] **Step 2 : Tests qui échouent.**
  - `loadCatalog › indexes themes by id` : `byId.get("TokyoGhoul-OP1")?.song.title === "unravel"`.
  - `resolveId › follows alias chain` : `resolveId("a", { a: "b", b: "c" }) === "c"`.
  - `resolveId › stops on cycle` : `resolveId("a", { a: "b", b: "a" })` ne boucle pas et rend `"b"` ou `"a"`.
  - `loadCatalog › every theme has unique id and wave in waves`.
- [ ] **Step 3 :** `npm test -- catalog` → FAIL.
- [ ] **Step 4 : Implémenter** `types.ts` et `catalog.ts`.
- [ ] **Step 5 :** `npm test -- catalog` → PASS.
- [ ] **Step 6 : Commit** `feat(catalog): mini catalog of 6 openings and loader`.

---

### Task 3 : Domaine pur (tiers, ordre, file d'attente)

**Files :**
- Create : `app/src/domain/tiers.ts`, `order.ts`, `order.test.ts`, `queue.ts`, `queue.test.ts`

**Interfaces :**
- Produces :
  - `TIERS = ["S","A","B","C","D"] as const`, `type Tier = (typeof TIERS)[number]`, `tierFromKey(key: string): Tier | null` (accepte `1`–`5` et `s`/`S`…).
  - `keyAt(sortedKeys: string[], index: number): string`, qui rend une clé fractionnaire (lib `fractional-indexing`, `generateKeyBetween`) à placer à la position `index` (0 ≤ index ≤ longueur).
  - `type QueueState = { seed: number; draws: number; current: string | null; lastFranchise: string | null }`.
  - `type SkipEntry = { themeId: string; atRanked: number }`.
  - `SKIP_COOLDOWN = 5`.
  - `mulberry32(seed: number): () => number`.
  - `pickNext(i: { themes: Theme[]; placedIds: Set<string>; skipped: SkipEntry[]; rankedCount: number; state: QueueState }): string | null`.

**Algorithme de `pickNext` (fixé ici, les tests en dépendent) :**
1. Pool = les thèmes de `kind === "OP"` non placés, triés par `id`.
2. Un thème passé est « au repos » si `rankedCount − atRanked < SKIP_COOLDOWN`.
3. Éligibles = le pool moins les thèmes au repos. Si c'est vide, on prend les thèmes au repos, triés par `atRanked` croissant, et on rend le premier.
4. Parmi les éligibles, on préfère ceux dont la franchise ≠ `lastFranchise`. Si aucun, on prend tous les éligibles.
5. Index = `floor(mulberry32(seed + draws)() × n)`.
6. Pool vide → `null`.

- [ ] **Step 1 : Tests qui échouent.**
  - `keyAt › inserts between neighbours` : avec `k=[keyAt([],0)]`, `keyAt(k,0) < k[0]` et `keyAt(k,1) > k[0]`. Un insert au milieu de trois clés reste trié.
  - `pickNext › deterministic for same state` : deux appels identiques rendent le même id.
  - `pickNext › never same franchise twice when avoidable` : sur 200 graines différentes, avec `lastFranchise: "naruto"` et au moins un autre éligible, le résultat n'est jamais un thème naruto.
  - `pickNext › resting skipped comes back only after cooldown` : un thème passé à `atRanked: 3` n'est pas rendu quand `rankedCount: 4` et qu'un autre est disponible, mais peut l'être à `rankedCount: 8`.
  - `pickNext › falls back to resting skipped when nothing else` : rend le plus ancien passé.
  - `pickNext › returns null when nothing left`.
  - `tierFromKey` : `"3"→"B"`, `"a"→"A"`, `"x"→null`.
- [ ] **Step 2 :** `npm test -- domain` → FAIL.
- [ ] **Step 3 : Implémenter** les trois fichiers.
- [ ] **Step 4 :** `npm test -- domain` → PASS.
- [ ] **Step 5 : Commit** `feat(domain): tiers, fractional order keys, seeded queue`.

---

### Task 4 : Fenêtre d'extrait

**Files :**
- Create : `app/src/player/clip.ts`, `app/src/player/clip.test.ts`

**Interfaces :**
- Produces :
  - `type Mode = "clip" | "full"`.
  - `clipRange(mode: Mode, start: number, clipLen: number, duration: number | undefined): [number, number]`. En `full`, rend `[0, duration ?? 0]`. En `clip`, rend `[s, s + clipLen]` avec `s = start`, ramené à `[max(0, d − clipLen), d]` si `start + clipLen > d`. Sans durée connue, rend `[start, start + clipLen]`.
  - `shouldLoop(prev: number, t: number, range: [number, number]): boolean`, vrai seulement si `prev ∈ [a, b]`, `t > b` et `t − prev < 2` (règle de `core.js`).
  - `toFrac(t, range): number` (borné entre 0 et 1) et `fromFrac(f, range): number`.
  - `resumeClipAt(t: number, savedClipPos: number | null, range: [number, number]): number`, qui rend `t` si `t ∈ range`, sinon `savedClipPos ?? range[0]`.

- [ ] **Step 1 : Tests qui échouent.**
  - `clipRange › clip window` : `clipRange("clip", 36, 25, 90)` → `[36, 61]`.
  - `clipRange › clamps to duration` : `clipRange("clip", 80, 25, 90)` → `[65, 90]`, et `clipRange("clip", 10, 25, 20)` → `[0, 20]`.
  - `clipRange › full` : `[0, 90]`.
  - `shouldLoop` : `(60, 61.3, [36,61])` → true ; `(20, 61.3, [36,61])` → false (on vient d'ailleurs) ; `(55, 70, [36,61])` → false (saut volontaire).
  - `resumeClipAt` : `(65, 14, [0,25])` → 14 ; `(65, null, [8,33])` → 8 ; `(15, 14, [0,25])` → 15.
  - `toFrac/fromFrac` sont réciproques et bornés.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 : Commit** `feat(player): clip window math`.

---

### Task 5 : Persistance et actions annulables

**Files :**
- Create : `app/src/db/db.ts`, `app/src/db/actions.ts`, `app/src/db/actions.test.ts`, `app/src/db/hooks.ts`

**Interfaces :**
- Consumes : `Tier`, `keyAt`, `pickNext`, `QueueState`, `SkipEntry`, `loadCatalog`, `resolveId`.
- Produces :
  - `type Snapshot = { song: string; anime: string; thumb: string }`.
  - `type Placement = { themeId: string; tier: Tier; order: string; snapshot: Snapshot }`.
  - `type HistoryEntry = { id?: number; at: number; kind: "rank" | "move" | "skip"; themeId: string; before: Placement | null; after: Placement | null; queueBefore: QueueState; skippedBefore: SkipEntry | null }`.
  - Dexie `db`, version 1. Tables : `placements: "themeId, tier"`, `history: "++id"`, `skipped: "themeId"`, `meta: "key"` (clé `"queue"` → `QueueState`), `settings: "key"`, `highlightOverrides: "themeId"`. Les deux dernières sont créées vides ici et servent aux étapes suivantes.
  - `HISTORY_LIMIT = 30`.
  - `ensureCurrent(): Promise<string | null>` : au premier lancement, crée l'état de la file (graine `crypto.getRandomValues`), applique les alias aux placements existants, puis tire `current` s'il est `null` et rend `current`.
  - `rank(themeId: string, tier: Tier, index?: number): Promise<void>` : `index` absent = fin du tier. Tire le suivant.
  - `move(themeId: string, tier: Tier, index: number): Promise<void>` : ne change pas la file.
  - `skip(themeId: string): Promise<void>` : écrit `SkipEntry { atRanked: nb de placements }`, puis tire le suivant.
  - `undo(): Promise<HistoryEntry | null>` : restaure `before` (ou supprime), `queueBefore` et `skippedBefore` (ou supprime l'entrée skip), retire l'entrée d'historique et la rend. Rend `null` si l'historique est vide.
  - Hooks : `usePlacements(): Placement[] | undefined` (triés par tier puis `order`), `useQueueState()`, `useRankedCount()`.
  - Chaque action s'exécute dans une seule `db.transaction("rw", …)`, ajoute son entrée d'historique, puis supprime les entrées au-delà de `HISTORY_LIMIT` (les plus anciennes).

- [ ] **Step 1 : Tests qui échouent** (`fake-indexeddb/auto` dans `test/setup.ts`, `db.delete()` puis `db.open()` en `beforeEach`).
  - `rank › appends at end of tier and advances queue` : après `ensureCurrent()` puis `rank(cur,"S")`, le placement existe en S, `meta.queue.current ≠ cur`, `draws` vaut 1 et l'historique a une entrée `rank`.
  - `rank › index inserts between existing tiles`.
  - `move › keeps queue untouched`.
  - `skip › stores atRanked and advances`.
  - `undo › reverts rank, move and skip exactly` : après chaque action puis `undo()`, `placements`, `skipped` et `meta.queue` valent leur état d'avant (comparaison profonde).
  - `undo › multi-level` : trois actions puis trois `undo()` ramènent à l'état initial.
  - `undo › no-op on empty history` : rend `null` et ne lève rien.
  - `history › capped at 30` : 35 `move` donnent 30 entrées, et les 5 plus anciennes ont disparu.
  - `ensureCurrent › survives reopen` : fermer puis rouvrir `db` rend le même `current`.
  - `ensureCurrent › migrates aliased placement` : un placement `old-id` avec l'alias `old-id → TokyoGhoul-OP1` est réécrit sous le nouvel id.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter** `db.ts`, `actions.ts` et `hooks.ts`. Le catalogue est injecté par un paramètre de module `setCatalog()` pour les tests, et vaut `loadCatalog()` par défaut.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 : Commit** `feat(db): persisted placements, queue and 30-step undo`.

---

### Task 6 : Lecteur (carte, barre de lecture)

**Files :**
- Create : `app/src/state/ui.ts`, `app/src/game/usePlayer.ts`, `app/src/game/SeekBar.tsx` (+ css), `app/src/game/PlayerCard.tsx` (+ css), `app/src/game/SeekBar.test.tsx`, `app/src/game/PlayerCard.test.tsx`

**Interfaces :**
- Consumes : `clip.ts`, `Theme`.
- Produces :
  - `useUi` (Zustand) avec `{ mode: Mode; clipPos: number | null; playing: boolean; videoError: boolean; toast: { id: number; text: string } | null; drag: DragInfo | null; setMode(m: Mode): void; showToast(text: string): void; clearToast(): void; setDrag(d: DragInfo | null): void }`, où `type DragInfo = { kind: "current" | "tile"; themeId: string; overTier: Tier | null; index: number | null }`.
  - `usePlayer(video: RefObject<HTMLVideoElement>, theme: Theme | null, clipLen = 25)`, qui rend `{ time: number; range: [number, number]; toggle(): void; seekFrac(f: number): void; setMode(m: Mode): void }` et applique :
    - au chargement (`loadedmetadata`), le départ à `highlight.start` (mode clip) ou 0 ;
    - la boucle via `shouldLoop` ;
    - la mémoire de position par mode via `resumeClipAt` ;
    - le repli muet si `play()` est refusé, puis le son au premier `pointerdown`/`keydown` ;
    - `?mute`, qui force `muted` ;
    - le passage de `videoError` à vrai sur l'événement `error`.
  - `<SeekBar range time onSeek(frac) />` : `role="slider"`, `aria-valuemin/max/now` en secondes, `aria-valuetext` « 0:14 sur 0:25 », les flèches ±5 s, `pointerdown` + capture du pointeur, et les temps de part et d'autre (Meta, tabular-nums).
  - `<PlayerCard theme onSkip />`, qui contient : l'écran vidéo 16:9 (clic = lecture/pause), la SeekBar, le titre (Headline), l'artiste, les métadonnées (Anime, Année, Séquence), et trois boutons d'outils (Lecture/Pause, Extrait/Complet, Passer). La racine porte `data-drag-handle` pour la Task 8.

- [ ] **Step 1 : Tests qui échouent.**
  - `SeekBar › arrow keys move by 5s` : `ArrowRight` sur le slider appelle `onSeek` avec la fraction de `time + 5`.
  - `SeekBar › click seeks to fraction` : `pointerdown` à 50 % de la largeur (mock de `getBoundingClientRect`) → `onSeek(0.5)`.
  - `SeekBar › shows elapsed and total` : « 0:14 » et « 0:25 ».
  - `PlayerCard › video error` : un `fireEvent.error` sur la `<video>` affiche « Vidéo indisponible », et le bouton « Passer » reste actif et appelle `onSkip`.
  - `PlayerCard › toggle label` : « Extrait » / « Complet » en `aria-pressed`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter.** Le style suit `DESIGN.md` (« Carte du lecteur », « Barre de lecture », « Boutons d'outils ») et la grille desktop `minmax(0,34rem) minmax(16rem,22rem)`, sur une colonne sous 860 px.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 : Commit** `feat(game): player card with seek bar and per-mode position`.

---

### Task 7 : Tableau de tiers (rendu et clic sur une lettre)

**Files :**
- Create : `app/src/board/Board.tsx` (+ css), `TierRow.tsx`, `Tile.tsx`, `app/src/board/Board.test.tsx`

**Interfaces :**
- Consumes : `Placement`, `TIERS`, `loadCatalog().byId`.
- Produces :
  - `<Board placements onLabel?(tier) hole?: { tier: Tier; index: number } | null hiddenId?: string />`. Il rend 5 `TierRow`. `hole` insère une case pointillée à l'index donné. `hiddenId` masque la case en cours de glisser.
  - `<TierRow>` : la case de tier est un `<button aria-label="Classer en S">` (si `onLabel` est fourni), avec la lettre et le compteur (0.75rem, 600, encre de tier, sans opacité réduite). La rangée a `data-tier="S"` pour la Task 8.
  - `<Tile placement theme? />` : carré `var(--tile)`, image `theme?.thumb ?? snapshot.thumb`, voile bas, titre de la chanson (2 lignes max, 0.75rem minimum). `aria-label` = « {song} — {anime} », suffixé « (retiré du catalogue) » si `theme` est absent. Elle a `data-theme-id` et une animation d'arrivée de 125 % vers 100 % en 0.5 s quand elle vient d'être posée (prop `fresh`).

- [ ] **Step 1 : Tests qui échouent.**
  - `Board › renders tiles in order` : trois placements en A avec des clés `a0 < a1 < a2` sont dans cet ordre dans le DOM.
  - `Board › counter per tier` : la case S affiche « 2 ».
  - `Board › label click ranks` : un clic sur « Classer en B » appelle `onLabel("B")`.
  - `Board › renders snapshot for unknown theme` : un placement avec `themeId: "Gone-OP1"` absent du catalogue a l'`aria-label` « Song — Anime (retiré du catalogue) » et l'image du snapshot.
  - `Board › hole at index` : `hole={{tier:"A",index:1}}` place l'élément `[data-hole]` en deuxième position de la rangée A.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter.** Une rangée est une grille `var(--tier-col) 1fr`. Les cases s'enchaînent bord à bord et passent à la ligne. Les rangées sont séparées par une bande `paper` de 2 px. Le tableau a des coins de 10 px et un débordement coupé.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 : Commit** `feat(board): TierMaker-style board with tiles and hole`.

---

### Task 8 : Glisser-déposer, toast, raccourcis

**Files :**
- Create : `app/src/domain/insertion.ts` (+ test), `app/src/game/DndBoard.tsx`, `app/src/game/DragGhost.tsx` (+ css), `app/src/game/UndoToast.tsx` (+ css), `app/src/game/useShortcuts.ts`, `app/src/game/useShortcuts.test.tsx`, `app/src/game/UndoToast.test.tsx`

**Interfaces :**
- Consumes : `rank`, `move`, `skip`, `undo`, `useUi`, `Board`, `PlayerCard`, `tierFromKey`.
- Produces :
  - `insertionIndex(p: { x: number; y: number }, row: { left: number; top: number; width: number }, tile: number, count: number): number`. Avec `perLine = max(1, floor(width / tile))`, `line = floor((y − top) / tile)` et `col = round((x − left) / tile)` borné à `[0, perLine]`, il rend `min(count, line × perLine + col)`. Les coordonnées sont celles de la zone des cases, colonne de tier exclue.
  - `tilePx(): number`, qui lit la taille réelle d'une case avec `getComputedStyle(document.documentElement).getPropertyValue("--tile")` multiplié par la taille de police racine calculée. Il corrige le bug 16 px de K.
  - `<DndBoard>`, qui enveloppe `PlayerCard` et `Board` dans un seul `DndContext`. Capteurs : `MouseSensor({ activationConstraint: { distance: 6 } })`, `TouchSensor({ activationConstraint: { delay: 250, tolerance: 5 } })`, `KeyboardSensor`. Draggables : la carte (`id: "current"`) et chaque case (`id: themeId`). Droppables : chaque rangée (`id: tier`). Pendant `onDragMove`, il calcule `index` avec `insertionIndex` et met à jour `useUi.drag`. `onDragEnd` appelle `rank(current, tier, index)` ou `move(id, tier, index)`, puis `showToast`.
  - `<DragGhost>` dans `DragOverlay` : pour la carte, une frame de la vidéo dessinée dans un `<canvas>` (`drawImage`, autorisé même en cross-origin, jamais exporté) d'au plus 360 px de large, coins de 10 px. Il rétrécit à `tilePx()` (coins de 4 px) dès que `drag.overTier` n'est pas `null` (transition 0.28 s). Ombre `--shadow-lift`. Le `dropAnimation` cible le trou (0.2 s). Pendant le glisser, la carte reste en place à 35 % d'opacité.
  - `<UndoToast>` : `role="status"`, le texte et un bouton « Annuler » qui appelle `undo()`. Il disparaît après 3,5 s. Libellés : rang → `« {song} » en {tier}`, déplacement → `« {song} » déplacé en {tier}`, passer → `« {song} » passé`, annulation → `Annulé`.
  - `useShortcuts({ onRank(tier), onToggle(), onMode(), onSkip(), onUndo() })` : il écoute `keydown` sur `window`, ignore `e.target.closest("input,textarea,[role=slider]")`, et appelle `onUndo` sur `(e.metaKey||e.ctrlKey) && e.key === "z"`. Classer au clavier ou cliquer une lettre passe par le même `rank(current, tier)` que le dépôt (fin du tier) : le toast et l'annulation sont identiques.
  - Défilement automatique : pendant un glisser, si le pointeur est à moins de 60 px du haut ou du bas de la fenêtre, `scrollBy` de ±12 px par frame.

- [ ] **Step 1 : Tests qui échouent.**
  - `insertionIndex` : avec une rangée de 550 px et des cases de 82,5 px (5.5rem × 15), `perLine` vaut 6 ; un point au milieu de la 3ᵉ case de la 1ʳᵉ ligne rend 2 ou 3 selon le demi-côté ; un point sur la 2ᵉ ligne, colonne 0, rend 6 ; le résultat est borné à `count`.
  - `shortcuts › "3" ranks in B`.
  - `shortcuts › Ctrl+Z undoes`.
  - `shortcuts › ignored on slider` : un `keydown` « 1 » ou « Ctrl+Z » dont la cible est `[role=slider]` n'appelle rien.
  - `UndoToast › click Annuler calls undo and hides`.
  - `UndoToast › auto hides after 3.5s` (faux timers).
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter.** La vérification visuelle du glisser se fait en Task 10, en e2e.
- [ ] **Step 4 :** PASS, et `npm run typecheck`.
- [ ] **Step 5 : Commit** `feat(game): drag to rank with shrinking ghost, undo toast, shortcuts`.

---

### Task 9 : Page de partie (assemblage, lecteur flottant, mobile)

**Files :**
- Create : `app/src/game/GamePage.tsx` (+ css), `app/src/game/GamePage.test.tsx`
- Modify : `app/src/main.tsx` (la route `/partie` pointe vers `GamePage`), `app/src/App.tsx` (le compteur « N classés » de l'en-tête lit `useRankedCount`)

**Interfaces :**
- Consumes : tout ce qui précède.
- Produces : `GamePage`, qui appelle `ensureCurrent()` au montage. Ordre : carte du lecteur, titre de section « Tier list » 2.25rem plus bas, puis `DndBoard`. File vide → message « Tout est classé pour l'instant » à la place de la carte, et le tableau reste glissable.
- Lecteur flottant : un `IntersectionObserver` observe l'emplacement de la carte. Quand elle sort par le haut au-delà de 40 % de la fenêtre, la carte passe en fixe, 21rem, en bas à droite (1rem du bord), avec seulement la vidéo, le titre, Lecture et Passer. L'emplacement garde sa hauteur (`--slot-h`) et l'entrée se fait par une montée de 1rem et un fondu en 0.35s. Mobile (≤ 860 px) : pleine largeur à 0.5rem des bords, vidéo de 7.5rem à gauche, titre à droite. La même `<video>` reste montée (pas de rechargement).

- [ ] **Step 1 : Tests qui échouent** (catalogue injecté, `HTMLMediaElement.prototype.play` mocké pour rendre une `Promise` résolue).
  - `GamePage › shows current opening title` : le titre de la chanson courante est affiché, et aucun autre titre du catalogue n'est présent dans le DOM (suspense).
  - `GamePage › keyboard rank then undo` : « 1 », puis le toast contient « en S », puis un clic sur « Annuler » vide le tier S et ramène le même titre courant.
  - `GamePage › empty queue` : avec tous les thèmes placés, « Tout est classé pour l'instant » s'affiche et aucune `<video>` n'est rendue.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 : Commit** `feat(game): game page with floating player and mobile layout`.

---

### Task 10 : Parcours e2e (Playwright)

**Files :**
- Create : `app/playwright.config.ts`, `app/e2e/fixtures/clip.webm`, `app/e2e/game.spec.ts`

**Interfaces :**
- Consumes : l'app complète.
- Config : `webServer: npm run dev -- --port 5180`, `baseURL: http://localhost:5180/opening-tierlist/`. Deux projets : `desktop` (Chromium 1280×800) et `mobile` (`devices["Pixel 7"]`, tactile). Dans chaque test, `page.route("https://v.animethemes.moe/**")` répond avec `clip.webm` (`content-type: video/webm`), et on navigue vers `partie?mute`.

- [ ] **Step 1 : Générer la vidéo de test.** `ffmpeg -f lavfi -i color=c=gray:s=320x180:d=90 -f lavfi -i anullsrc -shortest -c:v libvpx-vp9 -b:v 50k -c:a libopus app/e2e/fixtures/clip.webm`. Le fichier doit faire moins de 200 ko.
- [ ] **Step 2 : Écrire les parcours.**
  - `desktop › drag card into B then undo` : `mouse.down` sur la carte, déplacement de 10 px, puis déplacement vers la rangée B. Pendant le survol, la boîte du fantôme fait `tilePx` ± 1 px et `[data-hole]` est visible. Après `mouse.up`, une case est dans B et le toast contient « en B ». Un clic sur « Annuler » rend B vide.
  - `desktop › reload keeps current opening and ranks` : on note le titre, on classe un opening en A, on recharge. La case A est toujours là et le titre courant est le même qu'avant le rechargement.
  - `desktop › move tile between tiers` : une case A glissée en S donne « déplacé en S ».
  - `desktop › seek and mode keep position` : on clique la barre à 50 %, on passe en Complet puis de nouveau en Extrait. Le temps affiché reste dans la fenêtre de l'extrait et n'est pas « 0:00 ».
  - `mobile › long press drags, quick swipe scrolls` : un `touchscreen` appuyé 300 ms puis déplacé vers C classe en C. Un balayage rapide sur la carte fait défiler la page (`scrollY` augmente) sans rien classer.
  - `mobile › floating player` : après défilement jusqu'au tableau, la carte flottante est visible et pleine largeur.
- [ ] **Step 3 :** `npx playwright install chromium && npm run test:e2e` → les deux projets passent.
- [ ] **Step 4 : Vérification manuelle** sur `npm run dev` (Claude via le navigateur intégré, toujours avec `?mute`). Comparer à `mockups/k-tiermaker.html` sur desktop et en 390×844 : espacements, tailles, toast, fantôme.
- [ ] **Step 5 : Commit** `test(e2e): drag, undo, reload, seek and mobile flows`.

---

### Task 11 : Version « Intro » (10 premières secondes)

Ajout demandé par l'utilisateur après la tâche 9. Les trois versions du lecteur deviennent Intro (le démarrage, façon blind test), Extrait et Complet.

**Files :**
- Modify : `app/src/player/clip.ts` (+ test), `app/src/state/ui.ts`, `app/src/game/usePlayer.ts` (+ test), `app/src/game/PlayerCard.tsx` (+ css, + test), `app/src/game/useShortcuts.ts` (+ test), `app/src/game/GamePage.tsx`, `app/e2e/game.spec.ts`

**Interfaces :**
- `type Mode = "intro" | "clip" | "full"`, `INTRO_LEN = 10`.
- `clipRange("intro", start, clipLen, d)` → `[0, min(10, d)]` (`[0, 10]` si la durée est inconnue). L'intro boucle comme l'extrait (`shouldLoop`).
- La mémoire de position se généralise : `useUi.positions: Partial<Record<Mode, number>>` remplace `clipPos`. Revenir à une version reprend à sa position si elle est encore dans sa fenêtre, sinon au début de la fenêtre (`resumeAt(t, saved, range)` remplace `resumeClipAt`). Les positions sont remises à zéro à chaque changement d'opening.
- Le bouton Extrait/Complet devient un groupe de trois boutons (`role="group"`, `aria-label="Version"`), chacun avec `aria-pressed`. Les libellés sont « Intro », « Extrait » et « Complet ». La version par défaut au chargement d'un opening reste l'extrait.
- Raccourcis : `I` → Intro, `F` → bascule entre Extrait et Complet (depuis Intro, `F` passe à Extrait).
- Le lecteur flottant ne montre pas ce groupe (pas de changement).

- [ ] **Step 1 : Tests qui échouent.**
  - `clipRange › intro` : `clipRange("intro", 36, 25, 90)` → `[0, 10]`, et `clipRange("intro", 0, 25, 6)` → `[0, 6]`.
  - `usePlayer › intro loops at 10s`.
  - `usePlayer › each mode keeps its position` : intro 0:04, puis extrait, puis complet 1:05, puis retour à l'intro → 0:04.
  - `PlayerCard › version group` : trois boutons, un seul a `aria-pressed="true"`.
  - `shortcuts › "i" selects intro`.
  - e2e `desktop › intro button plays 0:00–0:10`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** PASS (unit + e2e).
- [ ] **Step 5 : Commit** `feat(player): intro version (first 10 seconds)`.

---

### Task 12 : Réécouter un opening déjà classé

Ajout demandé par l'utilisateur. Cliquer une case du tableau charge cet opening dans le lecteur principal. L'opening en cours est mis de côté et reprend exactement où il était quand on revient à la partie.

**Files :**
- Modify : `app/src/state/ui.ts`, `app/src/game/GamePage.tsx`, `app/src/game/DndBoard.tsx`, `app/src/game/PlayerCard.tsx` (+ css), `app/src/game/usePlayer.ts`, `app/src/game/useShortcuts.ts`, `app/src/game/commands.ts`, `app/src/board/Tile.tsx` (+ css) ; tests à côté ; `app/e2e/game.spec.ts`

**Interfaces et comportement :**
- `useUi.replay: { themeId: string; resume: { mode: Mode; time: number } } | null`, avec `startReplay(themeId, resume)` et `endReplay()`.
- Entrée en réécoute :
  - un clic sur une case (le seuil de 6 px sépare clic et glisser) ;
  - au clavier, `R` sur une case qui a le focus.
  - On ne peut pas réécouter une case retirée du catalogue : pas de vidéo, rien ne se passe, et le curseur reste normal.
- Pendant la réécoute :
  - La carte affiche le thème réécouté, en extrait par défaut, avec Intro, Extrait et Complet disponibles.
  - Au-dessus du titre, un bandeau d'une ligne : « Réécoute · classé en {tier} » et un bouton « Retour à la partie ». Le bandeau est sobre : texte gris discret et bouton d'outils, sans couleur de tier hormis une pastille de la lettre du tier, autorisée par la règle de la couleur aux tiers.
  - La case réécoutée est entourée d'un anneau encre de 2 px dans le tableau.
  - Glisser la carte dans un tier, toucher une lettre ou appuyer sur `1`–`5` **déplace** l'opening réécouté (`moveTile`, toast « déplacé en X »). On reste en réécoute, et le bandeau suit le nouveau tier.
  - « Passer » est remplacé par « Retour à la partie ». `→`, `Échap` et ce bouton terminent la réécoute.
  - Si la case réécoutée disparaît (Annuler), la réécoute se termine.
- Retour à la partie : l'opening en cours revient dans la même `<video>`, dans sa version et à son temps d'avant (`resume`). Rien n'est classé ni passé.
- Le suspense reste intact : seuls les openings déjà classés sont réécoutables.

- [ ] **Step 1 : Tests qui échouent.**
  - `GamePage › click tile starts replay` : le titre de la case s'affiche, le bandeau contient « classé en A », et le titre de l'opening en cours n'est plus dans le DOM.
  - `GamePage › key 2 during replay moves the replayed tile to A, current untouched` : le placement de l'opening en cours n'existe pas, et le compteur ne bouge pas.
  - `GamePage › Retour restores current with its mode and time` (`currentTime` mocké).
  - `GamePage › Escape ends replay`, puis `GamePage › undo removing replayed tile ends replay`.
  - `Tile › removed-from-catalog tile is not replayable`.
  - e2e `desktop › replay a ranked opening then return` : classer A, cliquer sa case, vérifier le bandeau, la déplacer en S avec `1`, faire Retour, et retrouver l'opening en cours.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** PASS (unit + e2e).
- [ ] **Step 5 : Commit** `feat(game): replay an already ranked opening`.

---

### Task 13 : Bouton de réinitialisation en développement

Demandé par l'utilisateur, pour tester. Ce bouton n'existe qu'en dev (`import.meta.env.DEV`) et n'apparaît jamais dans le build. La réinitialisation pour de vrai, avec confirmation, viendra dans la page Paramètres à l'étape 3.

**Files :**
- Create : `app/src/dev/DevReset.tsx` (+ test)
- Modify : `app/src/App.tsx` (rendu seulement si `import.meta.env.DEV` ; corriger aussi le nom « Openings » de l'en-tête à 1rem/700 selon DESIGN.md « Title », relevé à la tâche 10)

**Interfaces et comportement :**
- `resetLocalData(): Promise<void>` : `db.delete()`, puis `db.open()`, puis `useUi` remis à son état initial.
- Bouton d'outils « Réinitialiser (dev) » dans l'en-tête, à gauche du compteur. Un clic demande `window.confirm("Effacer toute la progression locale ?")`, puis appelle `resetLocalData()` et recharge la page (`location.reload()`).
- Il n'est pas importé statiquement hors dev : `App.tsx` le charge sous `import.meta.env.DEV && <DevReset/>`, pour que Vite l'élimine du build.

- [ ] **Step 1 : Tests qui échouent.**
  - `resetLocalData › clears placements, history, skipped and queue`.
  - `DevReset › cancel keeps data` (`confirm` mocké à `false`).
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** PASS. `npm run build` ne doit pas contenir la chaîne « Réinitialiser (dev) » (`grep -r` sur `dist/`).
- [ ] **Step 5 : Commit** `feat(dev): reset local data button in dev builds`.

---

### Task 14 : Tiers dynamiques (données, palette, compteur retiré)

Demandé par l'utilisateur : pouvoir renommer, ajouter, réordonner et supprimer des tiers, et retirer le compteur sous les lettres. Cette tâche couvre le modèle de données et le rendu. L'interface d'édition est la tâche 15.

**Files :**
- Modify : `app/src/domain/tiers.ts` (+ test), `app/src/db/db.ts`, `app/src/db/actions.ts` (+ test), `app/src/db/hooks.ts`, `app/src/board/*`, `app/src/game/commands.ts`, `app/src/game/useShortcuts.ts`, `app/src/game/DndBoard.tsx`, `app/src/game/GamePage.tsx`, `app/src/styles/tokens.css`, `DESIGN.md`, `.impeccable/design.json` ; tests et e2e touchés en conséquence

**Interfaces :**
- `type TierColor = "red" | "orange" | "yellow" | "green" | "blue" | "violet" | "pink" | "teal" | "lime" | "grey"`. Les tokens `--tier-red` à `--tier-grey` reprennent les cinq pastels de DESIGN.md (red = S, orange = A, yellow = B, green = C, blue = D) plus cinq nouveaux pastels de même luminosité et de même chroma : violet `oklch(0.78 0.10 300)`, pink `oklch(0.82 0.10 350)`, teal `oklch(0.84 0.09 190)`, lime `oklch(0.88 0.12 120)`, grey `oklch(0.86 0.01 90)`. Contraste AA avec `--tier-ink` vérifié pour chacun. DESIGN.md est mis à jour (front matter + section Colors).
- `type TierDef = { id: string; label: string; color: TierColor; order: string }`. `Tier` devient `string`, c'est-à-dire l'id d'un tier.
- Dexie `version(2)` : table `tiers: "id"`, avec un `upgrade` qui crée S, A, B, C et D (id = label = la lettre, couleurs dans l'ordre, clés `keyAt`). Les placements existants restent valides, puisque leur `tier` est l'id de la lettre.
- Hooks et actions :
  - `useTiers(): TierDef[]` (trié par `order`).
  - `addTier(label, color): Promise<string>` (refusé au-delà de 10 tiers).
  - `renameTier(id, label)` (1 à 12 caractères, espaces retirés aux bords).
  - `recolorTier(id, color)`.
  - `moveTier(id, index)`.
  - `deleteTier(id): Promise<void>` : les cases passent à la fin du tier suivant, ou du précédent si c'était le dernier. Refusé s'il ne reste qu'un tier. Une entrée d'historique `kind: "tier-delete"` garde le tier et les placements d'avant, et `undo` restaure les deux.
- `tierFromKey(key, tiers)` : les chiffres de `1` à `9` donnent le tier à cette position. Une lettre ne classe que si un seul tier a exactement ce libellé (casse ignorée).
- Board : les rangées viennent de `tiers` (prop), la couleur de chaque case de tier vient de `--tier-{color}`, et **le compteur est retiré**. Les libellés longs passent à 1rem (au-delà de 2 caractères) et vont à la ligne dans la colonne de tier. `aria-label` : « Classer en {label} ».
- Toasts : `« {song} » en {label}`, `« {song} » déplacé en {label}`, `Tier « {label} » supprimé`.

- [ ] **Step 1 : Tests qui échouent.**
  - migration v1 → v2 : un placement en A survit et `tiers` contient S, A, B, C, D ;
  - `deleteTier` déplace les cases vers le tier suivant, et vers le précédent pour le dernier ;
  - `deleteTier` puis `undo` restaure le tier et les placements ;
  - le dernier tier ne peut pas être supprimé ;
  - 10 tiers au maximum ;
  - `renameTier` refuse un libellé vide ;
  - `tierFromKey` avec des libellés renommés ;
  - le Board n'a plus de compteur et un tier ajouté s'affiche avec sa couleur.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** PASS (unit + e2e existants adaptés).
- [ ] **Step 5 : Commit** `feat(tiers): dynamic tiers with palette, drop tier counter`.

---

### Task 15 : Mode « Modifier les tiers »

**Files :**
- Create : `app/src/board/TierEditor.tsx` (+ css, + test)
- Modify : `app/src/game/GamePage.tsx`, `app/src/game/DndBoard.tsx`, `app/src/game/useShortcuts.ts`, `app/e2e/game.spec.ts`

**Comportement :**
- Un bouton d'outils « Modifier les tiers » à droite du titre « Tier list ». Il devient « Terminé » en mode édition (et `Échap` sort aussi du mode).
- En édition, chaque case de tier devient :
  - un champ texte (le libellé) ;
  - une pastille de couleur qui ouvre une petite palette des 10 pastels (`role="radiogroup"`) ;
  - les boutons « Monter » et « Descendre » ;
  - le bouton « Supprimer ».
  - Un bouton « + Ajouter un tier » apparaît sous le tableau : libellé « Nouveau », première couleur non utilisée, focus sur son champ.
- En édition :
  - le glisser est désactivé ;
  - cliquer une lettre ne classe pas ;
  - les raccourcis de classement sont coupés ;
  - les cases d'opening restent visibles.
- Un libellé vide reprend l'ancien quand on quitte le champ.
- Supprimer affiche le toast « Tier « X » supprimé » avec Annuler.
- Respect de DESIGN.md : boutons d'outils, champs à filet de 1px et coins de 6px, focus encre. Les champs et la palette sont des éléments « non décidés » de DESIGN.md : on les garde au plus sobre, puis on documente le choix dans DESIGN.md.

- [ ] **Step 1 : Tests qui échouent.**
  - entrer en édition, puis renommer « S » en « GOAT » : la rangée affiche « GOAT » et `aria-label` vaut « Classer en GOAT » hors édition ;
  - ajouter un tier : la nouvelle rangée apparaît en bas ;
  - Monter / Descendre change l'ordre ;
  - changer la couleur ;
  - supprimer un tier qui a des cases, puis Annuler ;
  - « 1 » ne classe pas en mode édition ;
  - e2e `desktop › rename and add a tier then rank into it`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 : Commit** `feat(tiers): edit mode to rename, add, reorder, recolor and delete tiers`.

---

## Après cette étape

Chaque étape suivante a son propre plan, écrit au moment de la commencer (elle dépend de ce que la précédente aura appris) :

| Plan | Contenu | Point d'entrée |
|---|---|---|
| Étape 2 — Pipeline v1 | `pipeline/` (tsx) : AniList, AnimeThemes avec cache, Jikan pour `seen.yaml`, sélection (plafond `max(1, round(1.2 × √n))`, environ 50 % vus), `curation.yaml`, vignettes ffmpeg, `catalog.json` vague 1 (environ 200), rapport de différences, refus de publier si un id disparaît sans alias | remplace `catalog/catalog.json` de la Task 2 |
| Étape 3 — Pages | Accueil (reprise floutée, progression, aperçu), Tier list complète (réutilise `Board` + `DndBoard`, recherche, export PNG), Paramètres (durée d'extrait, vagues actives, joueurs, son, export/import JSON `schemaVersion`, réinitialisation), Critères (Markdown vide), « Moment fort ici » (`highlightOverrides`), navigation entre pages (à valider en maquette, non décidée dans `DESIGN.md`) | tables `settings` et `highlightOverrides` de la Task 5 |
| Étape 4 — Déploiement | Dépôt public `alexandre-roura/opening-tierlist`, GitHub Actions vers Pages, repli `404.html` pour le router, vite-plugin-pwa | `base` de la Task 1 |
| Étape 5 — Pipeline v2 | Heatmap « Les plus revus » via yt-dlp, recalage audio, vues YouTube, vagues suivantes | étape 2 |
