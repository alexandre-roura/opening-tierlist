# Opening Tierlist : audit technique

Audit en lecture seule du 2026-12-13. Rien n'a été modifié, aucun serveur ni navigateur lancé.

- Périmètre : app (`app/`), serveur vidéo (`server/`) et sa tâche planifiée, pipeline (`pipeline/`), CI et déploiement (`.github/`), tests.
- État de base : `tsc --noEmit` et `biome check .` passent dans `app/` et `pipeline/`, fichiers non commités de l'autre fil compris (notation par critères, `rating.ts`, `ratings.ts`, `RatingPopover`). Les numéros de ligne correspondent à l'arbre de travail relu en fin d'audit ; `GamePage.tsx` et `PlayerCard.tsx` bougeaient pendant l'audit.
- Les points marqués « à vérifier » sont des hypothèses non confirmées sur appareil ou en réseau.

## Résumé : les 10 points à traiter d'abord

| # | Point | Gravité | Effort |
|---|---|---|---|
| 1 | Le serveur vidéo peut planter et fuit des descripteurs (flux de lecture sans gestion d'erreur) | Critique | S |
| 2 | Données du navigateur non persistantes : la tier list peut être effacée (Safari, 7 jours) | Critique | S |
| 3 | Vidéo bloquée (PC éteint, Funnel qui pend) : jamais de bascule vers les secours | Critique | S |
| 4 | File de passage : bloqué sur le même opening quand tous les restants sont passés | Important | S |
| 5 | Plein écran : contrôles invisibles mais cliquables, classements accidentels au doigt | Important | S |
| 6 | Plein écran : pas de toast « Annuler » (aucune annulation possible au téléphone) | Important | S |
| 7 | Serveur : `inside()` sans séparateur, CORS `*`, aucune limite ni journal d'accès, cache 7 j sans ETag | Important | M |
| 8 | Serveur en ligne = arbre de travail non commité ; tâche planifiée seulement à l'ouverture de session | Important | M |
| 9 | Pipeline : réponses GraphQL en erreur mises en cache, dégradation silencieuse, `--reset-wave` sans garde-fou | Important | M |
| 10 | CI : pipeline et serveur jamais vérifiés, permissions Pages trop larges | Important | S |

---

## Critique

### C1. Serveur : flux de lecture sans gestion d'erreur ni fermeture
- **Où :** `server/serve.mjs:55` et `:60` — `createReadStream(path).pipe(res)`.
- **Problème :** aucune écoute `error` sur le flux de lecture : un fichier verrouillé, supprimé ou illisible entre le `stat` et l'ouverture lève un événement non écouté, qui fait planter le process (le `try/catch` de `:90` ne l'attrape pas). Quand le client coupe (à chaque saut dans la vidéo), `pipe` ne détruit pas le flux de lecture : le descripteur reste ouvert.
- **Impact :** descripteurs qui s'accumulent, fichiers verrouillés sous Windows (gêne les `rename` de `download.mjs` / `youtube.mjs`), puis EMFILE ou plantage qui coupe toutes les lectures. Le superviseur relance, mais la soirée est coupée.
- **Correctif :** `stream.pipeline(createReadStream(...), res, (err) => { if (err) res.destroy(); })`, et `process.on("uncaughtException")` qui journalise.

### C2. App : aucune persistance demandée pour IndexedDB
- **Où :** aucun appel à `navigator.storage.persist()` dans `app/src` ; `app/src/db/db.ts:74` ouvre la base en « best-effort ».
- **Impact :** Safari iOS efface les données d'un site non installé après 7 jours sans visite ; Chrome peut évincer en cas de manque de place. Deux soirées espacées d'une semaine sur iPhone peuvent faire perdre toute la tier list. Seul filet : l'export manuel.
- **Correctif :** `navigator.storage.persist()` au premier classement ; rappel d'export discret si refusé ou si le dernier export date de plus de N jours ; installer la PWA sur l'écran d'accueil côté iPhone.

### C3. App : un chargement vidéo qui pend ne bascule jamais vers les secours
- **Où :** `app/src/game/usePlayer.ts:110-117` n'écoute que `error` ; aucun délai sur `loadedmetadata`, rien sur `stalled` / `waiting`. `sourcesFor` (`:30-39`) essaie d'abord le miroir du PC, y compris sur GitHub Pages.
- **Impact :** PC éteint ou en veille, ou Funnel qui laisse la connexion ouverte : écran noir, sans passage à AnimeThemes ni YouTube. Il faut « Passer », et l'opening est compté comme passé. (Que Funnel réponde vite en 502 est à vérifier ; le trou dans le code est vérifié.)
- **Correctif :** minuteur de 6 à 8 s à chaque nouvelle `src`, annulé par `loadedmetadata`, qui appelle `onError()`. Mémoriser « miroir indisponible » pour la session.

---

## Important — app

### I1. File de passage bloquée sur le même opening en fin de partie
- **Où :** `app/src/domain/queue.ts:42-44` trie les openings au repos par `atRanked` seul ; `app/src/db/actions.ts:171` réécrit `atRanked = placements.count()` au passage.
- **Scénario :** il reste A, B, C, on les passe tous sans classer. Même `atRanked`, donc A (premier par id) revient ; on le repasse, il revient encore. B et C sont inatteignables sans classer A. Aucun test ne couvre l'égalité (`queue.test.ts:61-68`).
- **Correctif :** stocker aussi un compteur de passage (`draws` au moment du passage) et trier sur `(atRanked, seq)`. Test d'abord (TDD).

### I2. Plein écran : contrôles invisibles mais cliquables
- **Où :** `app/src/game/FullscreenControls.module.css:17-24` — `.overlay[data-idle]` passe à `opacity: 0`, mais `.top` et `.bottom` gardent `pointer-events: auto`.
- **Impact :** au téléphone, toucher l'écran pour réveiller les contrôles déclenche le bouton invisible dessous : un tier (classement), « Passer » ou « Quitter ».
- **Correctif :** `pointer-events: none` sur `.top` / `.bottom` en état inactif, ou ignorer le premier toucher qui réveille.

### I3. Plein écran : pas de toast « Annuler »
- **Où :** `app/src/Root.tsx:12` monte `<UndoToast/>` hors de l'élément mis en plein écran (`.screen`, `PlayerCard.tsx:102`).
- **Impact :** un classement fait en plein écran n'a ni confirmation ni « Annuler » ; au téléphone (pas de Ctrl+Z), aucune annulation sans sortir du plein écran.
- **Correctif :** portail du toast dans `document.fullscreenElement` quand il existe.

### I4. Secours YouTube muet après un refus d'autoplay
- **Où :** `app/src/game/usePlayer.ts:192-196` : le premier geste ne rétablit le son que sur le `<video>`, pas sur `media.current` ; le clip YouTube hérite de `muted` (`:128`, `:142`).
- **Impact :** vidéo démarrée muette puis bascule YouTube : YouTube reste muet, sans réglage de volume hors plein écran.
- **Correctif :** dans `unmute`, agir sur `media.current`.

### I5. Extrait en fin de fichier : pas de boucle
- **Où :** `app/src/player/clip.ts:10` renvoie `[d - clipLen, d]` ; `shouldLoop` (`:15`) exige `t > b`, impossible quand `b` = durée. Pas d'écouteur `ended` (`usePlayer.ts:110-117`) ; `player/youtube.ts:143` traite `ENDED` comme une pause.
- **Impact :** la lecture s'arrête au lieu de boucler (miroir ou alternate plus court que prévu, Intro d'un fichier très court).
- **Correctif :** sur `ended` hors Complet, revenir à `range[0]` et relancer.

### I6. Le curseur de volume peut lancer un glisser (à vérifier)
- **Où :** `app/src/game/DndBoard.tsx:63` — `NO_DRAG = "[role=slider], [data-no-drag]"` ne correspond pas à `<input type="range">` (rôle implicite) ; l'overlay est dans le wrapper déplaçable.
- **Impact :** bouger le volume de plus de 6 px lance un glisser invisible ; les raccourcis sont coupés pendant ce temps.
- **Correctif :** ajouter `input` à `NO_DRAG` ou `data-no-drag` sur `.bottom`.

### I7. Aucune gestion d'erreur de route ; page de jeu vide si l'initialisation échoue
- **Où :** `app/src/routes.tsx:13-25` sans `errorElement` ; `GamePage.tsx:47` fait `ensureCurrent().catch(console.error)`, puis renvoie `null` indéfiniment (`:170`).
- **Impact :** IndexedDB bloquée ou en erreur : page d'erreur anglaise de React Router ou écran vide.
- **Correctif :** `errorElement` sur `<Root>` avec un texte court et « Recharger » ; état d'erreur dans `GamePage`.

### I8. Glisser lent avec des centaines de tuiles
- **Où :** `DndBoard.tsx:239` s'abonne à `drag` et chaque `setDrag` (`:386`) re-rend tout `Board` ; `Board.tsx:52` refiltre par tier à chaque rendu ; `Tile.tsx:18` non mémoïsé.
- **Impact :** saccades à l'appui long et au glisser à 300-500 tuiles sur téléphone.
- **Correctif :** `React.memo(Tile)` avec callbacks stables, placements groupés par tier en `useMemo`, chaque `TierRow` ne reçoit que son `holeIndex` / `hiddenId`.

### I9. iOS : secours YouTube impossible à lancer (à vérifier sur appareil)
- **Où :** iframe en `pointer-events: none` (`PlayerCard.module.css`, `.youtube iframe`) ; `autoplay: 1` avec son (`player/youtube.ts:104+`).
- **Impact :** iOS refuse souvent l'autoplay avec son en iframe ; le clip peut rester figé sans moyen de le toucher.
- **Correctif :** démarrer muet sur iOS puis rétablir le son au geste, ou laisser passer les touchers tant que le clip n'a pas démarré.

### I10. Notes par critères (travail en cours) : pertes possibles
- `ratings` n'est pas migrée par les alias d'id (`actions.ts:18`, boucle `:80-102`) : un id renommé perd ses notes.
- `restoreBackup` vide toutes les tables (`backup.ts:148`) puis `bulkPut(b.ratings ?? [])` : importer une sauvegarde antérieure aux notes efface les notes.
- `wipeProgress` (`:182`) garde les notes : choix à confirmer avec Alexandre.

### I11. Cibles tactiles sous 44 px
- Boutons de carte `PlayerCard.module.css:208` (37,5 px), bouton plein écran `:84` (30 px), barre de lecture `SeekBar.module.css:19` (18,75 px), boutons de l'overlay `FullscreenControls.module.css:65` (~33 px).
- **Correctif :** `min-height: 2.75rem` sous `(pointer: coarse)` et zone de toucher agrandie sur la barre (pseudo-élément).

## Important — serveur vidéo et PC

### I12. `inside()` sans séparateur final
- **Où :** `server/serve.mjs:33-36` — `p.startsWith(normalize(root))`. Avec `%5c` (antislash encodé), `/opening-tierlist/..%5cdist-old%5cx` passe si un dossier frère commence par « dist ».
- **Impact :** faille latente (aucun dossier de ce type aujourd'hui). `/media/` est protégé par la regex de `:76`.
- **Correctif :** `p === root || p.startsWith(root + sep)`, refuser tout `\` décodé, `realpath` si des liens sont possibles.

### I13. Aucune limite pour un service exposé à Internet
- **Où :** `server/serve.mjs:25-30`, `:77`, `:97`.
- **Problème :** pas de plafond de connexions, pas de journal d'accès, CORS `*`, cache public 7 jours (hotlink facile ; un `<video src>` n'a pas besoin de CORS).
- **Impact :** quelques boucles de téléchargement sur ~9 Go de médias saturent l'upload, sans trace.
- **Correctif :** plafond de connexions et de flux, journal minimal (chemin, statut, octets, `x-forwarded-for` si Funnel le transmet — à vérifier), CORS limité à `https://alexandre-roura.github.io` et à l'origine du Funnel.

### I14. Cache média 7 jours sans validation alors que les fichiers changent
- **Où :** `server/serve.mjs:42` et `:77` ; pas d'ETag, `If-Range` et `If-None-Match` ignorés.
- **Impact :** après un remplacement par `youtube.mjs` / `download.mjs`, le navigateur peut mélanger des 206 de l'ancien et du nouveau fichier (lecture corrompue) ou garder l'ancien 7 jours.
- **Correctif :** ETag taille + mtime, honorer `If-Range` (200 complet si différent) et `If-None-Match`, ou `max-age` court avec revalidation.

### I15. Superviseur sans backoff, enfants orphelins
- **Où :** `server/supervise.mjs:18-21` ; pas de gestion `error` sur `server.listen` (`serve.mjs:97`) ; `supervise.mjs:15` sans `p.on("error")`, `shell: true` avec un chemin à espaces non cité (tunnel latent).
- **Impact :** un `serve.mjs` orphelin garde le port 8787, le nouveau superviseur boucle sur EADDRINUSE toutes les 5 s, `serveur.log` grossit sans rotation (un arrêt en `4294967295` y figure déjà).
- **Correctif :** backoff exponentiel plafonné, abandon après N échecs rapprochés, écoute de `listen` en erreur, rotation du journal, `cmd.exe /c "<chemin>"`.

### I16. Ce qui est servi publiquement = l'arbre de travail ; démarrage seulement à l'ouverture de session
- **Où :** `server/start.ps1:3-4` et la tâche « OpeningTierlist » (vérifiée par `schtasks` : « Interactive uniquement », utilisateur Alexandre, `-ExecutionPolicy Bypass`).
- **Impact :** après un redémarrage (mise à jour Windows), plus de serveur tant que personne n'ouvre de session. Le code exécuté et l'`app/dist` servi viennent de l'arbre de travail que les agents modifient sans commit : la version en ligne peut diverger de `main` et de Pages.
- **Correctif :** déclencheur « au démarrage, session ouverte ou non » ; servir depuis un `git worktree` sur `main` ou un dossier de release.

### I17. `plan.mjs` peut choisir une autre version de l'opening
- **Où :** `server/plan.mjs:59-67` avec `:35-42` ; les alternates de `pipeline/src/sources/animethemes.ts:61-73` peuvent venir d'une autre entrée (v2), et le tri met la résolution avant « fichier du catalogue ».
- **Impact :** le miroir peut servir une autre version (autre montage) parce qu'elle existe en 1080p ; `verify.mjs` ne le voit pas.
- **Correctif :** ne garder que les vidéos de l'entrée qui contient `t.video.url`, les autres en repli seulement.

### I18. `youtube.mjs` : un échec arrête tout et laisse des fichiers servis publiquement
- **Où :** `server/youtube.mjs:111-118` : pas de `try/catch`, échange non atomique (`rename(local, keep)` puis `rename(tmp, local)`).
- **Impact :** fichiers `<id>.yt.f*.webm` laissés dans `MEDIA_DIR` (servis par la regex `.webm`) ; si le second `rename` échoue, l'opening n'a plus de fichier.
- **Correctif :** `try/catch` par opening, nettoyage de `${tmp}.*`, téléchargement hors de `MEDIA_DIR`.

## Important — pipeline

### I19. Réponses GraphQL en erreur mises en cache
- **Où :** `pipeline/src/http.ts:67-77` met en cache toute réponse 2xx ; `sources/animethemes.ts:179-188` lève ensuite sur `errors`.
- **Impact :** échec à chaque relance tant qu'on ne passe pas `--refresh` (qui refait tout). Même risque pour AniList avec `data: null` (à vérifier).
- **Correctif :** paramètre `validate(data)` dans `json()` qui refuse de mettre en cache une réponse avec `errors` ou sans `data`.

### I20. Cache sans durée de vie, `--refresh` global
- **Où :** `pipeline/src/http.ts:70-73`, `cli.ts:41-43`.
- **Impact :** prendre en compte une nouvelle entrée MAL oblige à tout rafraîchir, vues YouTube comprises (des centaines d'appels yt-dlp).
- **Correctif :** durée de vie par source (MAL ~1 h, AniList / AnimeThemes ~1 jour) et `--refresh=<source>`.

### I21. Dégradation silencieuse
- **Où :** `pipeline/src/build.ts:114-123`, `:162-165`, `:253-258`.
- **Impact :** liste MAL indisponible = « vu » vide (ratio 75/25 faussé) ; vues YouTube perdues (0,45 du score) ; `catalog.json` écrit quand même. Une vague peut être publiée puis figée sur des données partielles.
- **Correctif :** mode strict par défaut (arrêt si une source principale tombe ou si moins de X % des vues sont trouvées), option `--allow-degraded`.

### I22. `--reset-wave` contourne la protection des ids publiés
- **Où :** `pipeline/src/cli.ts:83-85` retire les ids de la vague du catalogue précédent, contournant `mergeCatalog` (`merge.ts:42-57`).
- **Impact :** des ids d'une vague figée peuvent disparaître, contre la règle de CLAUDE.md.
- **Correctif :** champ `frozen` par vague dans le catalogue, refus sans `--force`.

## Important — CI, déploiement, tests

### I23. Le pipeline et le serveur ne sont jamais vérifiés en CI
- **Où :** `.github/workflows/deploy.yml:17-42` : un seul job en `working-directory: app`, déclenché seulement par un push sur `main`.
- **Correctif :** job `pipeline` (`npm ci`, biome, tsc, vitest) dont dépend `build`, `node --check server/*.mjs`, déclencheur `pull_request` sans déploiement.

### I24. Permissions Pages données au job de build
- **Où :** `.github/workflows/deploy.yml:8-11` : `pages: write` et `id-token: write` au niveau du workflow, donc pour `npm ci` et Playwright.
- **Impact :** une dépendance compromise pourrait obtenir un jeton OIDC de déploiement.
- **Correctif :** `contents: read` global, `pages` / `id-token` seulement sur le job `deploy`.

### I25. Trous de tests
- `server/` n'a aucun test, et `plan.mjs:35` / `:49-55` (réseau au chargement du module) empêche de l'importer. Extraire `inside`, `parseRange`, `rank` dans un module pur ; tests `node:test` sur `..`, `%2e%2e`, `%5c`, `bytes=-`, `bytes=5-2`, multi-range ; intégration sur un port libre (jamais 8787).
- Pipeline : rien ne teste `sources/anilist.ts`, `sources/mal.ts` (pagination, repli Jikan, API officielle), `YoutubeSearch`, `isEmbeddable`, `cli.ts`, `youtube-ids.ts`, `report.ts`, ni `build` avec MAL ou YouTube indisponible. Utiliser un `fetch` et un exécuteur simulés comme `http.test.ts`.
- App : pas de test de la file avec égalité (I1), pas de projet Playwright WebKit (autoplay et plein écran iOS jamais testés).

---

## Mineur

### App
- **M1.** `PlayerCard.tsx:102` : `onClick={toggle}` + `onDoubleClick={full.toggle}` : un double-clic fait pause / lecture avant le plein écran (sursaut audio). Ignorer le clic quand `e.detail > 1`.
- **M2.** `PlayerCard.tsx:120` lit le volume de `videoRef`, pas du média actif : curseur faux sur YouTube.
- **M3.** `usePlayer.ts:220-225` : `volume` est en lecture seule sur iOS ; le curseur ne fait rien. Le masquer sur iOS.
- **M4.** `usePlayer.ts:157-161`, `:186` : `playing` jamais remis à faux au démontage ni au changement de `src` ; le bouton peut afficher « Pause » alors que rien ne joue.
- **M5.** `player/youtube.ts:44` et `content/youtube.ts:35` chargent chacun l'API YouTube et écrasent `onYouTubeIframeAPIReady` ; pas de délai si l'API ne répond jamais. Un seul module avec délai.
- **M6.** `PlayerCard.tsx:249` : `webkitEnterFullscreen` sur un `<video>` vide en mode YouTube (iPhone) : plein écran noir. Désactiver le bouton dans ce cas.
- **M7.** `usePlayer.ts:153` : affiche du secours audio en couverture AniList « medium » (~100 px) étirée. Prendre `large` ou `object-fit: contain`.
- **M8.** `SettingsPage.tsx:50` révoque l'URL d'export avec `setTimeout(..., 0)` ; Safari peut annuler le téléchargement (à vérifier). Attendre ~1 s.
- **M9.** `vite.config.ts:29` : `autoUpdate` + skipWaiting sans rechargement ; un onglet ouvert garde l'ancien JS (son import ne viderait pas `ratings`). `onNeedRefresh` ou rechargement sur `controllerchange`.
- **M10.** `vite.config.ts:52` : pas de `runtimeCaching` ; les couvertures AniList ne sont jamais en cache et `catalog/thumbs` est vide, donc toutes les tuiles dépendent d'AniList. CacheFirst limité pour `s4.anilist.co`. (Vidéos hors service worker : bien.)
- **M11.** Pas de CSP ; `snapshot.thumb` d'un fichier importé non restreint (`backup.ts:74-79`, pistage possible). Les URL de média sont encodées et la regex audio est stricte : correct.
- **M12.** `env(safe-area-inset-bottom)` (`IntroPage.module.css:7`) sans effet sans `viewport-fit=cover` (`index.html:5`).
- **M13.** `ListPage.tsx:35` : `fieldset` sans `<legend>` ; barre de lecture sans Home / End / PageUp ; au clavier, Entrée sur une tuile lance un glisser (la réécoute est sur R).
- **M14.** `@dnd-kit/sortable` (`package.json:17`) n'est importé nulle part.
- **M15.** `clip.ts:6` : en Complet avant les métadonnées, plage `[0,0]` ; `usePlayer.ts:162` : changer `clipLen` depuis un autre onglet détruit le clip YouTube en cours.

### Tests de l'app
- **M16.** `test/pwa-dist.test.ts:19` lance un `vite build` complet dans la suite unitaire (jusqu'à 60 s) sans vérifier `navigateFallback` ni le précache.
- **M17.** `playwright.config.ts:11` sans `launchOptions.args: ["--mute-audio"]`, filet de plus pour la règle « aucun son ».
- **M18.** `game.spec.ts` ne bloque pas les hôtes inconnus (contrairement à `pages.spec.ts:36`) : avec `VITE_MEDIA_BASE` défini, les vraies vidéos du PC seraient téléchargées.
- **M19.** `pages.spec.ts:236` attend réellement les 8 s du toast (horloge simulable).
- Points positifs : pas de `waitForTimeout`, des `expect.poll`, sélecteurs `data-*` stables.

### Serveur
- **M20.** `serve.mjs:34`, `:76` : `decodeURIComponent` lève sur un `%E0` isolé, d'où 500 + pile dans le journal. Renvoyer 400.
- **M21.** `serve.mjs:41`, `:68` : pas de `x-content-type-options: nosniff`, pas d'en-tête `Allow` sur le 405.
- **M22.** `serve.mjs:76` : tout `*.webm` de `MEDIA_DIR` est servi (fichiers intermédiaires compris). N'autoriser que les ids du catalogue, regex `^[A-Za-z0-9][A-Za-z0-9_-]*\.webm$`.
- **M23.** `serve.mjs:43-50` : `bytes=-` répond 416 au lieu d'être ignoré ; `If-Range` ignoré (voir I14). Les bornes sont sinon correctes.
- **M24.** `youtube.mjs:99` : `Math.abs(null - ref) > TOLERANCE` vaut faux (NaN), une vidéo sans durée passe le filtre. Écrire `!(Math.abs(...) <= TOLERANCE)`.
- **M25.** `youtube.mjs:69` lit `sources.json` sans `.catch` ; `download.mjs:49`, `youtube.mjs:120`, `:126` réécrivent les JSON de façon non atomique ; `download.mjs:12-14` et `verify.mjs:13-15` ne protègent pas `JSON.parse`.
- **M26.** `download.mjs:22` : si un fichier `youtube:` a disparu, retéléchargement AnimeThemes sous 1080p, puis `youtube.mjs:75` le saute (`done` vrai). Remettre `choices[id].done` à faux.
- **M27.** `plan.mjs:79` : `best.link` non vérifié, alors que le pipeline impose `https://v.animethemes.moe/` (`animethemes.ts:88`).
- Injection d'arguments : rien trouvé. Tous les appels yt-dlp / ffmpeg / ffprobe passent par `execFile` sans shell, ids YouTube filtrés par `^[\w-]{11}$`.

### Pipeline
- **M28.** `http.ts:72`, `:76`, `sources/youtube.ts:148`, `:171` : écritures de cache non atomiques, `JSON.parse` non protégé ; un Ctrl+C pendant l'écriture casse toutes les relances. Écrire dans `.tmp` puis renommer.
- **M29.** `http.ts:85-95` : `Retry-After` non plafonné, pas de timeout `fetch`. `Math.min(retryAfter, 120)` et `AbortSignal.timeout(30_000)`.
- **M30.** `sources/youtube.ts:152-159` avec `build.ts:241` : yt-dlp sans limiteur, 3 en parallèle. Risque de blocage YouTube. Ajouter un `RateLimiter`.
- **M31.** `thumbs.ts:92-97` : vignette jamais régénérée, et écrite avant la validation de `mergeCatalog` (`build.ts:336` puis `:382`) ; une `MergeError` laisse des orphelines.
- **M32.** `sources/animethemes.ts:199` : le ping met `t: Date.now()` dans le corps, un nouveau fichier de cache par exécution. Ne pas mettre le ping en cache.
- **M33.** `build.ts:163-165` : le rapport dit « ok via Jikan » même via l'API MAL officielle.
- **M34.** `sources/mal.ts:56-60`, `sources/anilist.ts:54-58` : une page vide avec `has_next_page: true` boucle à l'infini. Sortir sur page vide.
- **M35.** `sources/animethemes.ts:55-59` : l'id stable dérive du nom de fichier AnimeThemes ; un renommage côté AnimeThemes impose un alias manuel. Garder l'id interne de l'entrée.
- **M36.** `youtube-ids.ts:30` : `--refresh` réécrit `video.youtube` de toutes les vagues, figées comprises ; `:53` écrit `catalog.json` de façon non atomique.
- **M37.** `curation.test.ts:40-45`, `:60-63` dépendent du contenu de `curation.yaml` et `seen.yaml` : une modification de données casse un test de logique. Séparer dans un script `check-config`.

### CI et versions
- **M38.** Actions épinglées en version majeure, pas en SHA (`deploy.yml:24-25`, `:40`, `:52`) ; pas de `timeout-minutes` ; navigateurs Playwright réinstallés à chaque exécution ; e2e sur le serveur de dev, pas sur le build `/opening-tierlist/`.
- **M39.** Node 22 en CI, 24 sur le PC, `@types/node` `^20` dans `pipeline/package.json`, pas d'`engines` ni de `.nvmrc`.

---

## Optimisations (perf et bundle)

1. **Bundle unique :** `dist/assets/index-*.js` fait 658 Ko (188 Ko gzip, build du 13/12 18:54). Il contient le catalogue JSON (205 Ko pour 200 OP, ~500 Ko à 500) et toutes les routes. `React.lazy` pour Intro, Critères, Liste, Paramètres ; catalogue chargé en `fetch` ou import dynamique au lieu de l'import statique de `catalog.ts:1`. Prérequis : gérer la mise à jour du service worker (M9), sinon 404 sur des chunks disparus.
2. **Polices :** `main.tsx` importe trois graisses avec tous les sous-ensembles (9 woff2 précachés + 9 woff inutiles, latin-ext et vietnamese compris). Importer seulement `@fontsource/hanken-grotesk/latin-{400,600,700}.css`.
3. **Plateau et Liste :** voir I8 ; `content-visibility: auto` sur `.row` de la Liste à 500 lignes.
4. **Démarrage d'un opening :** `<link rel="preconnect">` vers `v.animethemes.moe`, l'hôte du miroir et `s4.anilist.co` ; le délai de C3 évite de perdre du temps sur un miroir lent. Le préchargement de la vidéo suivante est proposé dans `2026-12-13-idees.md` (idée 11).
5. **Images :** `decoding="async"` et taille explicite sur les couvertures (déjà en `loading="lazy"`).
6. **Dépendance :** retirer `@dnd-kit/sortable` (M14).

## À vérifier

- Funnel répond-il vite (502) ou laisse-t-il pendre quand le PC est éteint ? (C3)
- Funnel transmet-il `x-forwarded-for` ? (I13)
- AniList répond-il 200 avec `errors` et `data: null` ? (I19)
- `RestartCount` de la tâche planifiée relance-t-il quand PowerShell sort en erreur ?
- Comportement iOS réel : autoplay YouTube en iframe (I9), révocation d'URL à l'export (M8), curseur de volume (I6).
