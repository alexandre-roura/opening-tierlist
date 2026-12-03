# Étape 3 — Pages : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** l'accueil de la maquette L (menu, pop-up « Avez-vous déjà joué avant ? », intro en 7 diapositives), la page Critères et la page Paramètres de la maquette O (durée de l'extrait, version au lancement, revoir l'intro, modifier les tiers, export/import JSON, tout effacer), branchées sur l'écran de partie de l'étape 1.

**Architecture :** trois briques sans interface d'abord, testées seules : les réglages (`settings/settings.ts`, table Dexie `settings` déjà créée), la sauvegarde (`db/backup.ts` : export, validation, restauration, effacement) et le contenu (`content/media.ts` : les 5 critères, les 2 médias du pop-up et leurs URL distantes, en un seul module). Les pages viennent ensuite : l'accueil et l'intro vivent hors de l'en-tête de l'app, Partie, Paramètres et Critères dedans. Le lecteur lit les réglages au lieu de ses valeurs codées en dur.

**Tech Stack :** l'existant de `app/package.json`, sans nouvelle dépendance : Vite 8, React 19.3, TypeScript 7 (strict), React Router 7.18 (mode librairie), Dexie 4.4 + dexie-react-hooks, Zustand 5, CSS Modules, Biome 2.6, Vitest 4.1 + Testing Library + jsdom + fake-indexeddb, Playwright 1.65. Node 20.19.3.

**Spec :** `docs/superpowers/specs/2026-12-03-opening-tierlist-design.md`, section 5.6 (révisée pour cette étape). Système visuel : `DESIGN.md`. Maquettes approuvées : `mockups/l-diapo.html` (accueil, pop-up, intro) et `mockups/o-pages.html` (Paramètres, Critères), plus `mockups/media/README.md`. Lire les cinq avant de commencer. Le plan de l'étape 1 (`2026-12-03-phase-1-ecran-de-partie.md`) décrit le code existant.

## Amendements de l'utilisateur (2026-12-03, après rédaction — prévalent sur tout le reste du plan)

Référence visuelle à jour : `mockups/l-diapo.html` et `mockups/o-pages.html` au commit 8a74ca1.

1. **Aucun petit texte gris, nulle part.** Pas de sous-titre, d'aide, de description sous un réglage, de phrase d'introduction, de compteur ou de note. Seuls restent des libellés et des commandes, en encre (`--color-ink`), jamais en `--color-mute`. Le texte réservé aux lecteurs d'écran (classe visuellement masquée) reste permis. Conséquences :
   - **Accueil :** pas de « N classés » du tout (la décision 3 devient sans objet ; `HomePage › ranked count` vérifie qu'aucun texte « classé » n'apparaît, même avec des placements). `rankedLabel` reste pour l'en-tête de la partie.
   - **Pop-up :** pas de barre de titre « Question » (la barre garde seulement le bouton « Fermer »). Les deux choix affichent leur texte **au même endroit et dans le même style** : en haut, centré, majuscules, blanc avec contour `--color-meme-stroke` (classe `meme` de la maquette pour les deux), sans sous-titre.
   - **Diaporama :** pas de libellé « Intro » en haut ; « Diapositive N sur 7 » est seulement pour les lecteurs d'écran (région `aria-live` visuellement masquée) ; la dernière diapositive n'affiche que « C'est parti !! 🥳🥳🤪 » ; « Passer l'intro » et les numéros des critères sont en encre.
   - **Paramètres :** pas de description sous les libellés, pas de bloc « Classés / Dernière partie ». Libellés de la maquette : « Durée de l'extrait », « Version au lancement », « L'intro » (bouton « Revoir l'intro »), section Tiers avec le libellé des tiers et « Modifier les tiers », « Export / import », « Tout recommencer » (bouton « Tout effacer », en encre). Le menu de l'en-tête et les segments non choisis sont en encre.
   - **Critères :** pas de phrase d'introduction (supprimer « Quelques critères de notation. Facultatifs. » et adapter `CriteriaPage › lead and five criteria` en `five criteria`), numéros en encre, pas de note de bas de page.
   - **`MediaFrame` :** pas de légende visible. Le cadre vide (`--color-row`) suffit comme repli ; le libellé du média sert seulement de `title`/`aria-label`. Les tests « error leaves the label » vérifient à la place que le cadre reste et que le média est retiré.
2. **Médias à jour :**
   - **3. Le trigger** et **5. La cohérence** : pas de média pour l'instant (`media: null`), cadre vide. L'utilisateur les fournira.
   - **1. La musicalité** : YouTube `XM6aRpeXh-M`, muet, **boucle 20 s → 50 s** (le groupe qui joue, puis les persos qui headbanguent). Une simple URL `loop=1&playlist=` repart à 0 : utiliser l'API IFrame YouTube (`https://www.youtube.com/iframe_api`, hôte `youtube-nocookie`), `start: 20, end: 50`, et sur `ENDED` → `seekTo(20)` + lecture, comme le script de la maquette. Le chargement du script se fait une seule fois, à la demande.
   - **4. Le visuel** : `https://v.animethemes.moe/KusuriyaNoHitorigoto-OP1-NCBD1080.webm` (version sans générique), muet, **boucle 58 s → 72,5 s** (Maomao maquillée dans le noir). Pas de fragment `#t=` dans l'URL (il met la vidéo en pause à la fin et bloque la boucle) : sur `loadedmetadata` aller à 58, sur `timeupdate` si `currentTime >= 72.5` revenir à 58 et relancer `play()`. Le diaporama appelle `play()` sur la vidéo de la diapositive qui devient visible. Test : boucle sans pause (temps simulé).
   - Le tableau des médias et les tests `media › …` (trois `img` attendues, etc.) s'adaptent à ces deux points.

## Décisions à confirmer

Choix par défaut de Claude, appliqués dans ce plan. Chacun se change sans toucher au reste.

1. **Le pop-up s'ouvre à chaque clic** sur « Commencer la Tierlist », même avec une partie en cours : le choix « J'ai déjà joué à ce jeu avant » est justement le chemin des habitués (un clic de plus). Alternative : aller directement à la partie dès qu'au moins un opening est classé.
2. **Pas de bouton « Reprendre »** : le libellé reste « Commencer la Tierlist » dans tous les cas (aucun texte ajouté). La partie reprend de toute façon exactement où elle était.
3. **« N classés » est masqué à 0** sur l'accueil (« 0 classé » n'apprend rien). Au singulier pour 1 (« 1 classé »), comme dans l'en-tête de la partie.
4. **Retour à l'accueil depuis la partie** : le nom « Openings » en haut à gauche de l'en-tête (déjà un lien vers `/`). L'en-tête de la partie ne change pas (nom + compteur). Paramètres et Critères ont l'en-tête de la maquette O : « Openings » à gauche, menu « Partie · Critères · Paramètres » à droite.
5. **`Échap` dans l'intro mène à la partie**, comme « Passer l'intro » et comme dans la maquette L (pas de retour à l'accueil). La fin du diaporama aussi.
6. **Durée de l'extrait : 15, 20, 25 ou 30 s, 25 par défaut.** La maquette O montrait 15 / 20 / 30 avec 20 choisi ; 25 garde le comportement actuel de la partie.
7. **« Version au lancement » s'applique à chaque nouvel opening** (Extrait par défaut). Aujourd'hui la version choisie se garde d'un opening au suivant ; avec ce réglage, chaque opening repart sur la version choisie. La réécoute d'un opening classé reste en Extrait.
8. **« Tout effacer » vide la tier list et la progression** (placements, historique, openings passés, file), **mais garde les tiers et les réglages**. Pas de modale : toast « Tier list effacée » avec « Annuler » (règle de DESIGN.md), affiché 8 s au lieu de 3,5 s parce que l'action est lourde. Après le toast, l'effacement est définitif.
9. **L'import remplace tout** (tiers et réglages compris), sans question préalable : toast « Sauvegarde importée » avec « Annuler » (8 s). Un fichier refusé ne change rien : toast « Fichier non reconnu », sans « Annuler ».
10. **Pas d'export PNG dans cette étape** (il faudrait soit une dépendance comme `html-to-image`, soit redessiner le tableau dans un `<canvas>` avec des images d'un autre domaine). Reporté ; quand il viendra, il ira dans Paramètres, section Sauvegarde.
11. **Textes retirés des maquettes** parce qu'ils n'ont pas été demandés : la barre de titre « Question » du pop-up, les sous-titres « Voir l'intro (7 diapos) » et « Aller directement à la partie », le libellé « Intro » en haut du diaporama, la phrase « Clic ou → pour lancer la partie », la ligne « Dernière partie », « Classés N sur M » et la note « Le texte de chaque critère sera fourni plus tard. ». Restent les libellés de commande indispensables : « Fermer », « Précédent », « Suivant », « Lancer la partie », « Diapositive N sur 7 », « Passer l'intro ».
12. **« Tout effacer » en encre, pas en rouge** : la maquette O le colorait (`oklch(0.45 0.12 25)`), ce qui enfreint la règle de la couleur aux tiers.

## Global Constraints

- Node 20.19.3 ; React Router 7.x et Vitest 4.x tels qu'épinglés dans `app/package.json`. **Aucune nouvelle dépendance.**
- `base` Vite `/opening-tierlist/`, router avec `basename: import.meta.env.BASE_URL`. Liens internes via `<Link>` / `navigate`, jamais d'URL absolue codée.
- Tout texte visible est en français fonctionnel, sans slogan ni accroche, et **aucun petit texte gris** (voir Amendements). Seuls les textes de la spec 5.6, de ce plan et des maquettes approuvées (moins la liste de la décision 11) apparaissent. Aucune tournure familière du chat dans l'interface.
- Règle de la couleur aux tiers : aucune couleur hors des cases de tier (et de la pastille de rang). Toute couleur passe par une variable de `app/src/styles/tokens.css` ; les nouvelles y sont ajoutées et reportées dans le front matter de `DESIGN.md` (Task 10).
- Racine 15 px, Hanken Grotesk seule, courbe `var(--ease)`, cibles d'au moins 2.5rem, mobile à 860 px.
- `prefers-reduced-motion: reduce` : toute transition de diapositive devient un fondu de 0.25s ; le pop-up et le diaporama apparaissent en fondu de 0.2s.
- Médias du contenu : distants (Tenor, YouTube nocookie, AnimeThemes), jamais téléchargés dans le dépôt, tous déclarés dans `app/src/content/media.ts`.
- Suspense : aucune page n'affiche un opening à venir (ni titre, ni vignette). L'accueil n'affiche que le compteur.
- Ne pas modifier `mockups/`.
- Tests unitaires à côté du fichier testé. e2e sur le port 5180 (`playwright.config.ts` existant), toujours avec `?mute` pour la partie, et toutes les requêtes média interceptées (aucun réseau réel).
- Git : identité locale du dépôt, jamais la config globale.

## Review Focus

1. **Un média ne charge pas** (Tenor en 404, bloqueur de pub sur YouTube, AnimeThemes hors ligne) : le cadre neutre et sa légende restent visibles, le diaporama et le pop-up marchent toujours. Test : Task 4, `MediaFrame › image error leaves the label`, puis Task 7, e2e `desktop › intro still works when media fail`.
2. **Fichier d'import invalide** (pas du JSON, autre app, `schemaVersion: 2`, placement dans un tier inconnu, fichier vide) : rien ne change en base, toast « Fichier non reconnu ». Test : Task 3, `parseBackup › rejects …` (5 cas), puis Task 9, `SettingsPage › bad file changes nothing`.
3. **« Annuler » après « Tout effacer » ou un import** : tout revient à l'identique, y compris l'opening en cours et la pile d'annulation. Test : Task 3, `wipeProgress › restore brings back placements, queue and history`.
4. **Adresse saisie à la main ou rechargée** (`/intro`, `/parametres`, `/criteres`, chemin inconnu) : la page s'affiche, un chemin inconnu ramène à l'accueil. Test : Task 5, `routes › unknown path goes home`, `routes › /intro renders without the app header`.
5. **Clavier dans le diaporama** : `→` répété au-delà de la dernière diapositive mène une seule fois à la partie, `←` sur la première ne fait rien, une touche avec `Ctrl`/`Cmd`/`Alt` est ignorée. Test : Task 7, `slideNav › …` et `IntroPage › modified keys are ignored`.

---

## Structure des fichiers

```
app/src/
  routes.tsx                     accueil et intro hors en-tête ; partie, paramètres, critères dans App ; * → /
  App.tsx (+ .module.css)        en-tête : menu O hors de /partie, compteur sur /partie
  ui/buttons.module.css          .tool, .primary (boutons partagés des pages)
  ui/rankedLabel.ts              « N classé(s) »
  ui/usePageTitle.ts             document.title
  settings/settings.ts           Settings, défauts, readSettings(), saveSetting()
  settings/useSettings.ts        hook live
  settings/Segmented.tsx (+ css) groupe de boutons aria-pressed
  settings/SettingsPage.tsx (+ css)
  db/backup.ts                   exportBackup, parseBackup, restoreBackup, wipeProgress, backupFileName
  content/media.ts               Media, Criterion, CRITERIA, POPUP_MEDIA (toutes les URL)
  content/MediaFrame.tsx (+ css) cadre + légende + média, repli en cas d'erreur
  home/HomePage.tsx (+ css)
  home/StartDialog.tsx (+ css)
  intro/slides.ts                INTRO_SLIDES (7)
  intro/slideNav.ts              navigation pure
  intro/IntroPage.tsx (+ css)    diaporama, keyframes rebond
  criteria/CriteriaPage.tsx (+ css)
  state/ui.ts                    toast : action d'annulation et durée sur mesure
  game/UndoToast.tsx             utilise l'action et la durée du toast
  game/usePlayer.ts, PlayerCard.tsx, GamePage.tsx   réglages + entrée en édition des tiers
app/test/setup.ts                polyfill <dialog> pour jsdom
app/e2e/pages.spec.ts
DESIGN.md, .impeccable/design.json
```

---

### Task 1 : Réglages (données)

**Files :**
- Create : `app/src/settings/settings.ts`, `app/src/settings/settings.test.ts`, `app/src/settings/useSettings.ts`

**Interfaces :**
- Consumes : `db.settings` (`SettingRow = { key: string; value: unknown }`, table existante), `Mode` de `player/clip.ts`.
- Produces :
  - `CLIP_LENS = [15, 20, 25, 30] as const`, `type ClipLen = (typeof CLIP_LENS)[number]`.
  - `START_MODES = ["intro", "clip", "full"] as const satisfies readonly Mode[]`.
  - `type Settings = { clipLen: ClipLen; startMode: Mode }`, `DEFAULT_SETTINGS: Settings = { clipLen: 25, startMode: "clip" }`.
  - `readSettings(rows: SettingRow[]): Settings` : pure ; une valeur absente ou hors liste donne le défaut de sa clé ; les clés inconnues sont ignorées.
  - `saveSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void>` : `db.settings.put({ key, value })`.
  - `useSettings(): Settings | undefined` : `useLiveQuery(async () => readSettings(await db.settings.toArray()))`.

- [ ] **Step 1 : Tests qui échouent** (`db.delete()` puis `db.open()` en `beforeEach`).
  - `readSettings › defaults when empty` : `readSettings([])` égale `{ clipLen: 25, startMode: "clip" }`.
  - `readSettings › keeps valid values` : `[{key:"clipLen",value:15},{key:"startMode",value:"intro"}]` → `{ clipLen: 15, startMode: "intro" }`.
  - `readSettings › invalid values fall back` : `[{key:"clipLen",value:17},{key:"startMode",value:"loud"},{key:"other",value:1}]` → les défauts.
  - `saveSetting › persists` : `saveSetting("clipLen", 30)` puis `readSettings(await db.settings.toArray()).clipLen === 30`.
- [ ] **Step 2 :** `npm test -- settings` → FAIL.
- [ ] **Step 3 : Implémenter** les deux fichiers.
- [ ] **Step 4 :** `npm test -- settings` → PASS.
- [ ] **Step 5 : Commit** `feat(settings): clip length and start version settings`.

---

### Task 2 : Le lecteur suit les réglages

**Files :**
- Modify : `app/src/game/usePlayer.ts` (+ `usePlayer.test.tsx`), `app/src/game/PlayerCard.tsx`, `app/src/game/GamePage.tsx` (+ `GamePage.test.tsx`)

**Interfaces :**
- Consumes : `useSettings`, `Settings` (Task 1).
- Produces :
  - `usePlayer(video, theme, clipLen = 25, startMode: Mode = "clip")`. Au chargement d'un opening qui n'est ni une reprise (`returning`) ni l'opening en réécoute (`useUi.getState().replay?.themeId === theme.id`), il pose `useUi.mode = startMode` puis part de `highlight.start` si `startMode === "clip"`, sinon de 0. La réécoute part toujours en `"clip"` (inchangé).
  - `PlayerCard` reçoit `startMode?: Mode` et le passe à `usePlayer`.
  - `GamePage` lit `useSettings()`, passe `clipLen` et `startMode` à la carte (via `DndBoard`, qui les transmet), et ajoute `settings !== undefined` à sa condition `live` : rien ne s'affiche avant que les réglages soient lus, pour qu'un opening ne démarre pas dans la mauvaise version.

- [ ] **Step 1 : Tests qui échouent.**
  - `usePlayer › new opening starts in startMode` : avec `startMode: "full"`, après `loadedmetadata`, `useUi.getState().mode === "full"` et `currentTime === 0`.
  - `usePlayer › next opening resets to startMode` : `startMode: "clip"`, on passe en `"full"`, on change de thème → `mode === "clip"` et `currentTime === highlight.start`.
  - `usePlayer › replayed opening still starts in clip` : `startMode: "intro"`, `useUi.replay` pointe le thème chargé → `mode === "clip"`.
  - `usePlayer › clipLen sets the window` : `clipLen: 15`, `highlight.start: 36`, durée 90 → `range` vaut `[36, 51]`.
  - `GamePage › uses saved settings` : `saveSetting("clipLen", 15)` et `saveSetting("startMode", "intro")` avant le rendu → le bouton « Intro » a `aria-pressed="true"`.
- [ ] **Step 2 :** `npm test -- usePlayer GamePage` → FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** `npm test && npm run typecheck` → PASS (les tests existants de la partie aussi).
- [ ] **Step 5 : Commit** `feat(game): player follows clip length and start version settings`.

---

### Task 3 : Sauvegarde (export, import, effacement) et toast à action

**Files :**
- Create : `app/src/db/backup.ts`, `app/src/db/backup.test.ts`
- Modify : `app/src/state/ui.ts`, `app/src/game/UndoToast.tsx` (+ `UndoToast.test.tsx`)

**Interfaces :**
- Consumes : `db` et ses types (`Placement`, `HistoryEntry`, `SettingRow`, `HighlightOverride`), `TierDef`, `isTierColor`, `MAX_TIERS`, `QueueState`, `SkipEntry`.
- Produces :
  - `BACKUP_SCHEMA = 1`.
  - `type Backup = { app: "opening-tierlist"; schemaVersion: 1; exportedAt: string; tiers: TierDef[]; placements: Placement[]; history: HistoryEntry[]; skipped: SkipEntry[]; queue: QueueState | null; settings: SettingRow[]; highlightOverrides: HighlightOverride[] }`.
  - `exportBackup(now = new Date()): Promise<Backup>` : lecture de toutes les tables dans une transaction `"r"`.
  - `backupFileName(d: Date): string` → `opening-tierlist-AAAA-MM-JJ.json` (date locale).
  - `parseBackup(text: string): Backup | null`. Rend `null` si : JSON invalide ; `app` différent ; `schemaVersion !== 1` ; un des tableaux manque ; `tiers` vide ou de plus de `MAX_TIERS` ; un tier sans `id`/`label`/`order` chaîne ou avec une couleur hors palette ; un placement sans `themeId`/`tier`/`order` chaîne ou sans `snapshot` (`song`, `anime`, `thumb` chaînes) ; un placement dont le `tier` n'est pas un id de `tiers`. `history`, `skipped`, `settings` et `highlightOverrides` sont seulement vérifiés comme tableaux (`readSettings` filtre déjà les réglages).
  - `restoreBackup(b: Backup): Promise<void>` : une seule transaction `"rw"` sur les 7 tables ; vide chacune puis `bulkPut` ; `meta` reçoit `{ key: "queue", value: b.queue }` seulement si `b.queue` n'est pas `null`.
  - `wipeProgress(): Promise<Backup>` : prend `exportBackup()`, puis vide `placements`, `history`, `skipped` et `meta` dans une transaction ; garde `tiers`, `settings`, `highlightOverrides`. Rend l'instantané pris avant, pour « Annuler ».
  - `useUi` : le toast devient `{ id; text; undoable; onUndo?: () => Promise<void>; ms?: number }`. Nouvelle méthode `showActionToast(text: string, onUndo: () => Promise<void>, ms: number): void`. `showToast` ne change pas.
  - `UndoToast` : « Annuler » appelle `toast.onUndo` s'il existe, sinon `undoLast()` ; la durée vaut `toast.ms ?? TOAST_MS`. Constante `LONG_TOAST_MS = 8000` exportée par `UndoToast.tsx`.

- [ ] **Step 1 : Tests qui échouent.**
  - `exportBackup › round trip` : avec un placement, un tier renommé et `clipLen` à 15, `parseBackup(JSON.stringify(await exportBackup()))` n'est pas `null`, puis `db.delete()`, `db.open()`, `restoreBackup(...)` → placements, tiers et réglages égaux (comparaison profonde).
  - `backupFileName` : `backupFileName(new Date(2026, 11, 3))` → `"opening-tierlist-2026-12-03.json"`.
  - `parseBackup › rejects` : `""`, `"{"`, une copie valide avec `app: "autre"`, avec `schemaVersion: 2`, avec un placement `tier: "Z"` absent de `tiers` → chacun rend `null`.
  - `parseBackup › rejects a bad tier colour` : `color: "gold"` → `null`.
  - `wipeProgress › keeps tiers and settings` : après l'appel, `placements`, `history`, `skipped`, `meta` sont vides ; `tiers` et `settings` ne changent pas.
  - `wipeProgress › restore brings back placements, queue and history` : `ensureCurrent()`, `rank(cur, "S")`, puis `const snap = await wipeProgress()`, puis `restoreBackup(snap)` → `placements`, `meta.queue` et `history` égaux à leur état d'avant l'effacement.
  - `UndoToast › custom action` : `showActionToast("Tier list effacée", onUndo, 8000)` ; un clic sur « Annuler » appelle `onUndo` et pas `undoLast`.
  - `UndoToast › custom duration` (faux timers) : le toast est encore là à 3,5 s et a disparu à 8 s.
- [ ] **Step 2 :** `npm test -- backup UndoToast` → FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** `npm test -- backup UndoToast` → PASS.
- [ ] **Step 5 : Commit** `feat(db): JSON backup export/import, wipe with undo`.

---

### Task 4 : Contenu (critères et médias)

**Files :**
- Create : `app/src/content/media.ts`, `app/src/content/MediaFrame.tsx`, `app/src/content/MediaFrame.module.css`, `app/src/content/MediaFrame.test.tsx`

**Interfaces :**
- Produces :
  - `type Media = { kind: "image"; src: string; label: string } | { kind: "youtube"; videoId: string; end: number; label: string } | { kind: "video"; src: string; label: string }`. `label` est la légende du cadre de repli (et le nom du `<iframe>`).
  - `youtubeEmbedUrl(m: { videoId: string; end: number }): string` → `https://www.youtube-nocookie.com/embed/{id}?autoplay=1&mute=1&loop=1&playlist={id}&controls=0&end={end}&playsinline=1&rel=0`.
  - `type Criterion = { n: 1 | 2 | 3 | 4 | 5; title: string; media: Media; description?: string }` (`description` vide pour l'instant ; rendue quand elle existe).
  - `CRITERIA: readonly Criterion[]` et `POPUP_MEDIA: { never: Media; already: Media }`, valeurs exactes (reprises de `mockups/l-diapo.html`) :

| Clé | Titre | Média | Légende |
|---|---|---|---|
| `never` | — | image `https://media.tenor.com/dGx7QjIRZ7wAAAAd/me-and-bro-celebrating.gif` | Squid Game, joueurs qui célèbrent |
| `already` | — | image `https://media.tenor.com/RjDeK3TpvXIAAAAd/squid-game-i%27ve-played-these-games-before.gif` | Squid Game, Gi-hun dans la foule |
| 1 | La musicalité | youtube `XM6aRpeXh-M`, `end: 105` | Dandadan, le concert |
| 2 | Les émotions | image `https://media.tenor.com/cdkTE6EwKFAAAAAd/zidane-c%27est-les-%C3%A9motions.gif` | Zidane, « c'est les émotions » |
| 3 | Le trigger, l'intro | image `https://media.tenor.com/WBxYk7FAy_MAAAAd/unravel.gif` | Tokyo Ghoul, début de Unravel |
| 4 | Le visuel | video `https://v.animethemes.moe/KusuriyaNoHitorigoto-OP1.webm` | Les Carnets de l'apothicaire, opening |
| 5 | La cohérence avec son anime | image `https://media.tenor.com/IToy-Y410oUAAAAd/chainsaw-man-denji.gif` | Chainsaw Man, opening |

  - `<MediaFrame media active={true} className? />` : un cadre `--color-row`, rayon `--radius-screen`, contenu centré. La légende (`<span>`, 0.8rem, 600, `--color-mute`) est toujours dans le DOM, sous le média (même `grid-area`). Par-dessus : `<img alt="" loading="lazy">`, `<video muted autoPlay loop playsInline aria-hidden>` ou `<iframe title={label} loading="lazy" allow="autoplay; encrypted-media" tabIndex={-1}>`, en `object-fit: cover`, `pointer-events: none`. Sur `error` (img, video), le média est retiré et la légende reste. `active={false}` ne rend pas le média (seulement la légende) : le diaporama ne charge que la diapositive visible.

- [ ] **Step 1 : Tests qui échouent.**
  - `media › five criteria in order` : `CRITERIA.map(c => c.title)` égale `["La musicalité", "Les émotions", "Le trigger, l'intro", "Le visuel", "La cohérence avec son anime"]`.
  - `media › every url is https and remote` : chaque `src` commence par `https://` ; aucun ne commence par `/` ou `.`.
  - `youtubeEmbedUrl` : `({ videoId: "XM6aRpeXh-M", end: 105 })` → exactement l'URL de la maquette (`…embed/XM6aRpeXh-M?autoplay=1&mute=1&loop=1&playlist=XM6aRpeXh-M&controls=0&end=105&playsinline=1&rel=0`).
  - `MediaFrame › image error leaves the label` : `fireEvent.error` sur l'`img` → plus d'`img`, le texte « Zidane, « c'est les émotions » » est visible.
  - `MediaFrame › video error leaves the label` : même chose pour `video`.
  - `MediaFrame › inactive renders no media` : `active={false}` → ni `img`, ni `video`, ni `iframe`.
- [ ] **Step 2 :** `npm test -- content` → FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** `npm test -- content` → PASS.
- [ ] **Step 5 : Commit** `feat(content): criteria and remote media in one module, with fallback frame`.

---

### Task 5 : Accueil, routes et en-tête

**Files :**
- Create : `app/src/home/HomePage.tsx`, `app/src/home/HomePage.module.css`, `app/src/home/HomePage.test.tsx`, `app/src/ui/buttons.module.css`, `app/src/ui/rankedLabel.ts`, `app/src/ui/usePageTitle.ts`
- Modify : `app/src/routes.tsx`, `app/src/App.tsx`, `app/src/App.module.css`, `app/src/App.test.tsx`, `app/src/styles/tokens.css`

**Interfaces :**
- Produces :
  - Routes (dans `routes.tsx`, toujours exportées sous `routes`) :
    - `/` → `HomePage`, hors de `App` (pas d'en-tête) ;
    - `/intro` → `IntroPage` (placeholder `<h1>Intro</h1>` remplacé en Task 7), hors de `App` ;
    - `App` (en-tête + `<Outlet/>`) avec `partie` → `GamePage`, `parametres` → `SettingsPage` (placeholder `<h1>Paramètres</h1>`, Task 9), `criteres` → `CriteriaPage` (placeholder `<h1>Critères</h1>`, Task 8) ;
    - `*` → `<Navigate to="/" replace />`.
  - `rankedLabel(n: number): string` → `"1 classé"`, `"2 classés"`, `"0 classé"` (règle actuelle de `App.tsx`, qui l'utilise désormais).
  - `usePageTitle(title: string | null)` : `document.title = title ? \`${title} · Openings\` : "Openings"`. Titres : accueil `null`, « Intro », « Partie », « Paramètres », « Critères ».
  - `buttons.module.css` : `.tool` (bouton d'outils de DESIGN.md : transparent, filet, 6px, Label, 2.5rem) et `.primary` (inversion encre : fond `--color-ink`, texte `--color-paper`, 10px, 700, 1rem, hauteur 3rem, survol `--color-ink-hover`, `:active` à 98 %). Utilisables sur `<button>` et `<a>`.
  - Nouveaux tokens : `--color-ink-hover: oklch(0.3 0.005 90)`, `--color-backdrop: oklch(0.2 0.005 90 / 0.45)`, `--color-meme-stroke: oklch(0.12 0 0)`.
  - `App` : sur `/partie`, en-tête inchangé (« Openings » → `/`, compteur). Ailleurs, à droite, `<nav aria-label="Menu principal">` avec trois `NavLink` : « Partie », « Critères », « Paramètres » (`aria-current="page"` posé par `NavLink`), style de `.menu` de la maquette O (gris discret, filet au survol, contour encre pour la page courante). Sous 560 px : nom et menu empilés.
  - `HomePage` (maquette L, `.home` et `.titleslide`) : `<main>` centré ; une carte (`--color-card`, filet, `--radius-card`, 16:9, largeur `min(100%, 52rem)` ; sous 860 px hauteur auto et `min-height: 26rem`) qui contient `<h1>Tier list Openings</h1>` (700, `clamp(2.5rem, 6vw, 4.25rem)`, -0.03em), puis `<nav aria-label="Menu principal">` (grille, écart 0.5rem, `min(100%, 18rem)`) : `<button class=primary>Commencer la Tierlist</button>` (sans action jusqu'à la Task 6), `<Link class=tool to="/criteres">Critères</Link>`, `<Link class=tool to="/parametres">Paramètres</Link>` ; puis `<p>` `rankedLabel(n)` en body-small gris tabulaire, absent quand `n === 0`.

- [ ] **Step 1 : Tests qui échouent.**
  - `App.test` : remplacer « redirige / vers /partie » par `routes › / renders the home without the app header` : titre de niveau 1 « Tier list Openings », aucun `banner`, `router.state.location.pathname === "/"`.
  - `routes › unknown path goes home` : `/nimporte` → pathname `/`.
  - `routes › /intro renders without the app header` : aucun `banner`.
  - `App › menu on settings pages` : sur `/parametres`, le lien « Paramètres » du `banner` a `aria-current="page"` ; sur `/partie`, pas de `navigation` dans le `banner` et le compteur « 0 classé » est là.
  - `HomePage › menu` : bouton « Commencer la Tierlist », liens « Critères » (`href` `/criteres`) et « Paramètres » (`href` `/parametres`).
  - `HomePage › ranked count` : aucun texte « classé » à 0 ; après `db.placements.put(...)` de deux placements, « 2 classés ».
  - `rankedLabel` : 0, 1, 2.
- [ ] **Step 2 :** `npm test -- App HomePage rankedLabel` → FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** `npm test && npm run typecheck && npm run lint` → PASS. `npm run test:e2e` passe toujours (les parcours de la partie vont sur `partie?mute`).
- [ ] **Step 5 : Commit** `feat(home): home page with centred menu, page routes and header menu`.

---

### Task 6 : Pop-up « Avez-vous déjà joué avant ? »

**Files :**
- Create : `app/src/home/StartDialog.tsx`, `app/src/home/StartDialog.module.css`, `app/src/home/StartDialog.test.tsx`
- Modify : `app/src/home/HomePage.tsx`, `app/test/setup.ts`

**Interfaces :**
- Consumes : `POPUP_MEDIA`, `MediaFrame` (Task 4), `buttons.module.css` (Task 5).
- Produces :
  - `<StartDialog open onClose />` : un `<dialog>` natif ouvert par `showModal()` quand `open` passe à vrai, fermé par `close()` sinon ; `aria-labelledby` vers `<h2>Avez-vous déjà joué avant ?</h2>`. Fermeture : bouton icône (croix SVG de la maquette) `aria-label="Fermer"` en haut à droite, `Échap` (événement `cancel` natif → `onClose`), clic sur le fond (`e.target === dialog`). Le focus revient au bouton « Commencer la Tierlist » (comportement natif).
  - Deux `<button>` côte à côte (une colonne sous 860 px, ratio 16:8.5 ; sinon 4:3.4) :
    - « Je n'ai jamais joué » : `MediaFrame` de `POPUP_MEDIA.never` en fond, légende en bas sur le voile `--color-veil`, texte `--color-on-media`, 1.35rem 700 → `navigate("/intro")`.
    - « J'ai déjà joué à ce jeu avant » : `MediaFrame` de `POPUP_MEDIA.already`, le texte par-dessus en haut, centré, capitales, 1.5rem 700, contour `-webkit-text-stroke: 4px var(--color-meme-stroke)` avec `paint-order: stroke fill` (style mème) → `navigate("/partie")`.
    - Le nom accessible de chaque bouton est son texte. Zoom du média à 104 % au survol (0.4s, `--ease`), coupé en mouvement réduit.
  - Boîte : `--color-card`, filet, `--radius-card`, `--shadow-float`, largeur `min(46rem, calc(100% - 1.5rem))`, marge interne 1.25rem, `::backdrop` `--color-backdrop`, entrée `translateY(.75rem) scale(.98)` → repos en 0.3s (fondu 0.2s en mouvement réduit).
  - `HomePage` : « Commencer la Tierlist » ouvre le pop-up à chaque clic (décision 1).
  - `test/setup.ts` : si `HTMLDialogElement.prototype.showModal` n'est pas une fonction, polyfill minimal : `showModal()` pose `open`, `close()` retire `open` et émet `close`.

- [ ] **Step 1 : Tests qui échouent** (router en mémoire sur `/`).
  - `StartDialog › opens from home` : clic sur « Commencer la Tierlist » → `getByRole("dialog", { name: "Avez-vous déjà joué avant ?" })`.
  - `StartDialog › never played goes to intro` : clic sur « Je n'ai jamais joué » → pathname `/intro`.
  - `StartDialog › already played goes to game` : clic sur « J'ai déjà joué à ce jeu avant » → pathname `/partie`.
  - `StartDialog › Fermer closes` : clic sur « Fermer » → plus de dialogue ouvert, pathname `/`.
  - `StartDialog › no extra copy` : le texte du dialogue ne contient ni « Question », ni « Voir l'intro », ni « directement ».
- [ ] **Step 2 :** `npm test -- StartDialog` → FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** `npm test -- StartDialog HomePage` → PASS.
- [ ] **Step 5 : Commit** `feat(home): "Avez-vous déjà joué avant ?" dialog with two image choices`.

---

### Task 7 : Intro en diaporama

**Files :**
- Create : `app/src/intro/slides.ts`, `app/src/intro/slideNav.ts`, `app/src/intro/slideNav.test.ts`, `app/src/intro/IntroPage.tsx`, `app/src/intro/IntroPage.module.css`, `app/src/intro/IntroPage.test.tsx`
- Modify : `app/src/routes.tsx` (le placeholder `/intro` pointe vers `IntroPage`)

**Interfaces :**
- Consumes : `CRITERIA`, `MediaFrame` (Task 4), `buttons.module.css` (Task 5).
- Produces :
  - `type Slide = { kind: "bullets"; title: string; bullets: readonly string[] } | { kind: "criterion"; criterion: Criterion } | { kind: "end"; title: string }`.
  - `INTRO_SLIDES: readonly Slide[]`, 7 entrées, textes exacts :
    1. `bullets`, titre « Tier list Openings », puces : « 5 tiers : S, A, B, C, D, réglables. », « Les openings arrivent de manière aléatoire. », « Il peut y avoir plusieurs openings d'un même anime. », « Environ 500 openings prévus. », « Quelques critères de notation existent, mais peuvent être omis si nécessaire. »
    2. à 6. `criterion`, `CRITERIA[0]` à `CRITERIA[4]` ; titre affiché « {n}. {title} », rendu `<span>{n}.</span> {title}` (un vrai espace, pour que le nom accessible soit « 1. La musicalité »), le numéro en gris discret 600 (`.n` de la maquette).
    7. `end`, « C'est parti !! 🥳🥳🤪 ».
  - `type NavAction = "next" | "prev" | { to: number }`.
  - `slideNav(index: number, action: NavAction, count: number): number | "done"` : `next` sur la dernière → `"done"` ; `prev` sur la première → 0 ; `{ to }` borné à `[0, count − 1]`.
  - `IntroPage` (maquette L, `.show`) : page plein écran fond `--color-paper`, trois rangées :
    - en haut à droite, lien-bouton « Passer l'intro » (souligné, gris discret, encre au survol) → `navigate("/partie")` ;
    - la scène : un `deck` de largeur `min(100%, 60rem, calc((100dvh − 10rem) × 16 / 9))` ; chaque diapositive est un `<article>` carte 16:9 (filet, `--radius-card`), titre `<h2>` `clamp(1.5rem, 3.4vw, 2.4rem)` 700 souligné d'un filet encre, puces carrées encre `.42em` ; critère : `MediaFrame` 16:9 centré ; fin : titre centré `clamp(2.5rem, 7vw, 5rem)` sans filet. Sous 860 px, hauteur auto. Un clic sur la scène = `next`.
    - en bas : à gauche « Diapositive N sur 7 » (`aria-live="polite"`, Meta, masqué sous 860 px), au centre 7 points (`role="group"`, `aria-label="Diapositives"`, boutons `aria-label="Diapositive N"`, `aria-current` sur l'actif, 8px → 18px encre), à droite « Précédent » (désactivé sur la 1ʳᵉ, masqué sous 860 px) et « Suivant », qui devient « Lancer la partie » en `.primary` sur la dernière.
  - Diapositives empilées dans la même cellule de grille. Seules l'active (`aria-hidden="false"`) et celle qui part sont visibles. L'active est remontée avec `key={index}` pour rejouer l'animation `rebond .85s linear both` (keyframes **copiées telles quelles** de `l-diapo.html`, mêmes pourcentages et mêmes `animation-timing-function`) ; celle qui part reste visible dessous pendant 0.7s (`hold`). Chaque diapositive utilise cette même transition. En mouvement réduit : `fadein .25s linear` et aucune transformation.
  - Seule la diapositive active rend son média (`MediaFrame active`), plus celle qui part pendant sa sortie.
  - Clavier sur `window` : `→` et `PageDown` → `next`, `←` et `PageUp` → `prev`, `Échap` → `/partie`. Une touche avec `ctrlKey`, `metaKey` ou `altKey` est ignorée. `"done"` → `navigate("/partie")`, une seule fois (garde par ref). Au montage, le focus va sur « Suivant ».

- [ ] **Step 1 : Tests qui échouent.**
  - `slideNav` : `(0,"next",7)` → 1 ; `(6,"next",7)` → `"done"` ; `(0,"prev",7)` → 0 ; `(3,{to:9},7)` → 6 ; `(3,{to:-1},7)` → 0.
  - `slides › seven slides with exact copy` : longueur 7 ; les puces de la 1ʳᵉ égalent la liste ci-dessus (égalité stricte) ; le titre de la 7ᵉ est « C'est parti !! 🥳🥳🤪 ».
  - `IntroPage › arrows walk the deck` : « Diapositive 1 sur 7 », `→` → « Diapositive 2 sur 7 » et un titre de niveau 2 « 1. La musicalité » visible ; `←` → retour à 1.
  - `IntroPage › last slide then next goes to game` : un clic sur le point « Diapositive 7 », puis le bouton s'appelle « Lancer la partie » ; un clic → pathname `/partie`.
  - `IntroPage › Escape and skip go to game` : `Échap` → `/partie` ; dans un autre rendu, « Passer l'intro » → `/partie`.
  - `IntroPage › modified keys are ignored` : `keydown` `→` avec `ctrlKey` → toujours « Diapositive 1 sur 7 ».
  - `IntroPage › only the active slide loads media` : sur la diapositive 3 (`Les émotions`), le DOM contient une seule `img` et aucune `iframe`.
- [ ] **Step 2 :** `npm test -- intro` → FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** `npm test -- intro` → PASS.
- [ ] **Step 5 : Commit** `feat(intro): seven-slide intro with the falling bounce transition`.

---

### Task 8 : Page Critères

**Files :**
- Create : `app/src/criteria/CriteriaPage.tsx`, `app/src/criteria/CriteriaPage.module.css`, `app/src/criteria/CriteriaPage.test.tsx`
- Modify : `app/src/routes.tsx`

**Interfaces :**
- Consumes : `CRITERIA`, `MediaFrame`, `usePageTitle`.
- Produces : `CriteriaPage` (maquette O, `#criteres`), dans une colonne de 52rem max : `<h1>Critères</h1>` (Headline), `<p>Quelques critères de notation. Facultatifs.</p>` en gris discret, puis un `<article>` par critère : grille `minmax(0,1fr) minmax(0,15rem)`, écart 1.5rem, séparés par un filet (pas au-dessus du premier) ; à gauche `<h2>` 1.35rem 700 avec le numéro en gris discret tabulaire puis le titre, et `description` en dessous si elle existe ; à droite `MediaFrame active`. Sous 860 px : une colonne, média de 22rem max. Pas de note « texte à venir » (décision 11).

- [ ] **Step 1 : Tests qui échouent.**
  - `CriteriaPage › lead and five criteria` : texte « Quelques critères de notation. Facultatifs. » ; cinq titres de niveau 2 dont les noms se terminent par les titres de `CRITERIA`, dans l'ordre.
  - `CriteriaPage › media per criterion` : une `iframe` de titre « Dandadan, le concert », une `video`, trois `img`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 : Commit** `feat(criteria): criteria page with the five criteria and their media`.

---

### Task 9 : Page Paramètres

**Files :**
- Create : `app/src/settings/Segmented.tsx`, `app/src/settings/Segmented.module.css`, `app/src/settings/SettingsPage.tsx`, `app/src/settings/SettingsPage.module.css`, `app/src/settings/SettingsPage.test.tsx`
- Modify : `app/src/routes.tsx`, `app/src/game/GamePage.tsx` (+ `GamePage.test.tsx`)

**Interfaces :**
- Consumes : `useSettings`, `saveSetting`, `CLIP_LENS`, `START_MODES` (Task 1) ; `exportBackup`, `backupFileName`, `parseBackup`, `restoreBackup`, `wipeProgress`, `showActionToast`, `LONG_TOAST_MS` (Task 3) ; `useTiers` ; `UndoToast` ; `buttons.module.css`.
- Produces :
  - `<Segmented<T extends string | number> label options={{ value: T; label: string }[]} value onChange />` : `role="group"`, `aria-label={label}`, un bouton `aria-pressed` par option, style `.seg` de la maquette O (le pressé en fond encre, texte papier, chiffres tabulaires).
  - `SettingsPage` (maquette O, `#parametres`), colonne de 52rem max, `<h1>Paramètres</h1>`, trois sections (titre en Title, contenu dans une carte filet 12px, lignes `.set` : intitulé 600, aide en body-small gris, commande à droite ; sous 560 px commande dessous) :
    - **Partie**
      - « Durée de l'extrait » / « Le moment fort joué avant de classer. » / `Segmented` « 15 s », « 20 s », « 25 s », « 30 s » → `saveSetting("clipLen", …)`.
      - « Version au lancement » / « Ce qui joue en premier. » / `Segmented` « Intro », « Extrait », « Complet » → `saveSetting("startMode", …)`.
      - « L'intro » / « Les 7 diapos du début. » / `<Link class=tool to="/intro">Revoir l'intro</Link>`.
    - **Tiers** : intitulé = libellés des tiers courants joints par « , » (ex. « S, A, B, C, D »), aide « Renommer, recolorer, réordonner, jusqu'à 10 tiers. », `<Link class=tool to="/partie" state={{ editTiers: true }}>Modifier les tiers</Link>`.
    - **Sauvegarde**
      - « Export / import » / « Fichier JSON : tier list et progression. » / « Exporter » (Blob `application/json` de `JSON.stringify(backup, null, 2)`, `URL.createObjectURL`, `<a download={backupFileName(new Date())}>` cliqué puis URL révoquée) et « Importer » (clique un `<input type="file" accept="application/json,.json" hidden>` ; au `change`, `file.text()` → `parseBackup` ; `null` → `showToast("Fichier non reconnu", false)` ; sinon `const before = await exportBackup()`, `restoreBackup(b)`, `showActionToast("Sauvegarde importée", () => restoreBackup(before), LONG_TOAST_MS)` ; l'input est vidé pour pouvoir réimporter le même fichier).
      - « Tout recommencer » / « Vide la tier list. » / « Tout effacer » en `.tool`, texte encre (décision 12) → `const snap = await wipeProgress()`, `showActionToast("Tier list effacée", () => restoreBackup(snap), LONG_TOAST_MS)`.
    - `<UndoToast />` rendu par la page.
  - `GamePage` : si `useLocation().state?.editTiers` est vrai au montage, `setEditingTiers(true)`, défilement du titre « Tier list » dans la vue (`scrollIntoView({ block: "start" })`), puis `navigate(".", { replace: true, state: null })` pour qu'un rechargement ne rouvre pas l'édition.

- [ ] **Step 1 : Tests qui échouent** (router en mémoire ; `URL.createObjectURL`/`revokeObjectURL` stubés ; `HTMLAnchorElement.prototype.click` espionné).
  - `Segmented › one pressed` : trois options, un seul `aria-pressed="true"` ; clic sur une autre → `onChange` reçoit sa valeur.
  - `SettingsPage › clip length saves` : clic sur « 15 s » → `readSettings(await db.settings.toArray()).clipLen === 15` et « 15 s » pressé.
  - `SettingsPage › start version saves` : « Complet » → `startMode === "full"`.
  - `SettingsPage › tier names` : après `renameTier("S", "GOAT")`, l'intitulé « GOAT, A, B, C, D » est affiché.
  - `SettingsPage › export downloads a dated file` : clic sur « Exporter » → l'ancre cliquée a `download` qui correspond à `/^opening-tierlist-\d{4}-\d{2}-\d{2}\.json$/`.
  - `SettingsPage › import replaces then Annuler restores` : un placement A en base ; import d'un fichier valide avec un placement S → toast « Sauvegarde importée », la base a le placement S seul ; « Annuler » → le placement A revient.
  - `SettingsPage › bad file changes nothing` : import de `"pas du json"` → toast « Fichier non reconnu » sans bouton « Annuler », placements inchangés.
  - `SettingsPage › wipe then Annuler` : deux placements ; « Tout effacer » → toast « Tier list effacée », `db.placements.count() === 0`, tiers inchangés ; « Annuler » → deux placements.
  - `SettingsPage › links` : « Revoir l'intro » a `href` `/intro` ; « Modifier les tiers » a `href` `/partie`.
  - `GamePage › opens in tier edit mode from settings` : router en mémoire sur `{ pathname: "/partie", state: { editTiers: true } }` → bouton « Terminé » visible.
- [ ] **Step 2 :** `npm test -- Segmented SettingsPage GamePage` → FAIL.
- [ ] **Step 3 : Implémenter.**
- [ ] **Step 4 :** `npm test && npm run typecheck && npm run lint` → PASS.
- [ ] **Step 5 : Commit** `feat(settings): settings page with clip length, start version, tiers link, backup and wipe`.

---

### Task 10 : Parcours e2e et DESIGN.md

**Files :**
- Create : `app/e2e/pages.spec.ts`
- Modify : `DESIGN.md`, `.impeccable/design.json`

**Interfaces :**
- Consumes : l'app complète, `playwright.config.ts` existant (port 5180, projets `@desktop` et `@mobile`).
- Interception, dans un `setup(page)` propre à ce fichier (reprend celui de `game.spec.ts`) : `https://v.animethemes.moe/**` → `fixtures/clip.webm` ; `https://s4.anilist.co/**` et `https://media.tenor.com/**` → PNG 1×1 ; `https://www.youtube-nocookie.com/**` → `200`, `text/html`, `<!doctype html><title>yt</title>`. Option `{ media: "fail" }` : Tenor, YouTube et AnimeThemes répondent `404`.

- [ ] **Step 1 : Écrire les parcours.**
  - `desktop › never played: dialog then intro then game` : `goto("")`, clic « Commencer la Tierlist », dialogue visible, clic « Je n'ai jamais joué » → URL `/intro`, « Diapositive 1 sur 7 » ; six fois `→` → titre « C'est parti !! 🥳🥳🤪 » ; `→` → URL `/partie`.
  - `desktop › already played goes straight to game`.
  - `desktop › skip and Escape leave the intro` : `goto("intro")`, « Passer l'intro » → `/partie` ; de nouveau `goto("intro")`, `Escape` → `/partie`.
  - `desktop › intro still works when media fail` (`media: "fail"`) : sur la diapositive 3, la légende « Zidane, « c'est les émotions » » est visible ; `→` avance toujours.
  - `desktop › reduced motion uses a fade` : `page.emulateMedia({ reducedMotion: "reduce" })`, sur `/intro` après `→`, l'`animation-name` calculée de la diapositive active contient `fadein` et pas `rebond`.
  - `desktop › clip length and start version apply in game` : sur `/parametres`, « 15 s » et « Intro » ; puis `goto("partie?mute")` : « Intro » a `aria-pressed="true"` ; clic « Extrait » → la durée affichée à droite de la barre vaut « 0:15 ».
  - `desktop › export, wipe, import round trip` : classer un opening en A (`goto("partie?mute")`, touche `2`) ; `/parametres`, « Exporter » (`page.waitForEvent("download")`, `download.path()`) ; « Tout effacer » → toast « Tier list effacée » ; l'accueil n'affiche plus « classé » ; retour à `/parametres`, `setInputFiles` avec le fichier exporté → « Sauvegarde importée » ; l'accueil affiche « 1 classé ».
  - `desktop › Modifier les tiers opens the editor` : depuis `/parametres` → URL `/partie`, bouton « Terminé » visible ; un rechargement montre « Modifier les tiers » (l'édition ne se rouvre pas).
  - `desktop › brand goes home` : sur `/partie`, clic sur « Openings » → titre « Tier list Openings ».
  - `mobile › home, dialog and intro fit the screen` : les deux choix du pop-up sont empilés (le second sous le premier) ; sur `/intro`, la boîte de la diapositive tient dans la largeur de l'écran ; un `tap` sur « Suivant » → « 1. La musicalité ».
- [ ] **Step 2 :** `npm run test:e2e` → les nouveaux parcours passent, les anciens aussi.
- [ ] **Step 3 : Vérification manuelle** sur `npm run dev` (navigateur intégré) : accueil, pop-up, intro et pages comparés à `mockups/l-diapo.html` et `mockups/o-pages.html`, en 1280×800 et en 390×844, avec et sans mouvement réduit.
- [ ] **Step 4 : DESIGN.md.** Front matter : ajouter `ink-hover`, `backdrop`, `meme-stroke` (couleurs) et les composants `button-primary`, `dialog`, `slide`. Section « Extension aux autres pages » remplacée par ce qui est livré : accueil (carte-titre centrée, menu centré), bouton principal (inversion encre, désormais décidé, réservé à « Commencer la Tierlist » et à « Lancer la partie »), pop-up (`<dialog>`, deux choix illustrés), diaporama (cartes 16:9, filet sous le titre, puces carrées, transition `rebond` unique, fondu en mouvement réduit), en-tête des pages (menu O, absent de l'accueil), liste de réglages et groupe segmenté, cadre de média avec légende de repli. Retirer de « Non décidé » : bouton principal plein, navigation entre pages, mise en page de l'accueil. Reporter les mêmes valeurs dans `.impeccable/design.json`.
- [ ] **Step 5 : Commit** `test(e2e): home, dialog, intro, settings and backup flows; document pages in DESIGN.md`.

---

## Reporté (pas dans cette étape)

Retirés de l'ancienne section 5.6 parce que l'utilisateur ne les a pas demandés et qu'il manque les données :

| Élément | Pourquoi | Quand |
|---|---|---|
| Vagues actives | une seule vague tant que le pipeline v1 n'a pas tourné | après l'étape 2 |
| Joueurs, « vu par », import MAL | dépend de `seen.yaml` et du pipeline | après l'étape 2 |
| Son au démarrage | pas demandé ; le repli muet actuel suffit | à décider |
| Page « Tier list » complète (recherche, filtre) | abandonnée : la partie montre déjà le tableau | — |
| Export PNG | dépendance ou rendu canvas à choisir (décision 10) | à décider, dans Paramètres |
| « Moment fort ici » (`highlightOverrides`) | pas demandé pour cette étape ; la table existe et est déjà exportée | étape 5 (pipeline v2) |
| Date de la dernière partie, « N sur M » | non demandés | à décider |
| Texte de chaque critère | fourni plus tard par l'utilisateur ; `Criterion.description` est prêt | à la livraison du texte |

## Après cette étape

| Plan | Contenu | Point d'entrée |
|---|---|---|
| Étape 2 — Pipeline v1 | inchangé (voir le plan de l'étape 1) | `catalog/catalog.json` |
| Étape 4 — Déploiement | inchangé ; le repli `404.html` doit couvrir `/intro`, `/parametres`, `/criteres` | `routes.tsx` de la Task 5 |
