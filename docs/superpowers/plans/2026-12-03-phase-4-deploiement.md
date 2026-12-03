# Étape 4 : déploiement GitHub Pages + PWA

**Spec :** `docs/superpowers/specs/2026-12-03-opening-tierlist-design.md` (5.1 Stack, 6. étape 4, 8. visibilité).

**But :** l'app tourne sur `https://alexandre-roura.github.io/opening-tierlist/`, s'installe sur téléphone, et sa coquille marche hors ligne. Les vidéos restent en ligne.

## Contraintes globales

- App dans `app/`. Vite 8, React 19, TypeScript strict, React Router 7 (`createBrowserRouter`, `basename: import.meta.env.BASE_URL`). `base: "/opening-tierlist/"` dans `app/vite.config.ts`.
- Le catalogue est importé depuis `../catalog/catalog.json` (hors de `app/`).
- Node local : 20.19.3. Ne monter aucune dépendance existante. Node 22 en CI.
- Lint : `node_modules/.bin/biome check .` (depuis `app/`). Tests : `npx vitest run`, `npx tsc --noEmit`, `npx playwright test` (port 5180, ne jamais toucher au port 5173).
- Aucun média (vidéo, image d'anime) téléchargé dans le dépôt. Aucune mise en cache des vidéos ni des images distantes par le service worker.
- Aucun texte visible ajouté dans l'interface (pas de bandeau « nouvelle version », pas de texte « hors ligne »). Les noms du manifeste ne sont pas du texte d'interface.
- Git : commits locaux seulement, identité du dépôt déjà réglée, ne jamais toucher à la config git globale, ne jamais pousser.

## Tâche 1 : PWA et liens profonds

**Fichiers :** `app/package.json`, `app/package-lock.json`, `app/vite.config.ts`, `app/index.html`, `app/public/` (icônes), un test vitest.

1. Installer `vite-plugin-pwa@^2` en devDependency.
2. Configurer le plugin dans `app/vite.config.ts` :
   - `registerType: "autoUpdate"`, `injectRegister: "auto"` (pas de composant d'invite) ;
   - `manifest` : `name: "Tier list Openings"`, `short_name: "Openings"`, `lang: "fr"`, `start_url: "/opening-tierlist/"`, `scope: "/opening-tierlist/"`, `display: "standalone"`, `background_color` et `theme_color` en hexadécimal, convertis depuis `--color-paper` (`oklch(0.965 0.003 90)`) ;
   - icônes 192, 512 et 512 `purpose: "maskable"`, plus `apple-touch-icon` 180 référencée dans `index.html` ;
   - `workbox.globPatterns` : js, css, html, woff2, svg, png, ico, json ;
   - `workbox.navigateFallback: "index.html"` (les routes `/partie`, `/parametres`, `/criteres`, `/intro` rechargées hors ligne ouvrent l'app) ;
   - aucun `runtimeCaching` ;
   - `devOptions.enabled: false` (le service worker ne tourne pas en dev ni pendant les e2e).
3. Icônes : un SVG source `app/public/icon.svg`. Forme simple : trois barres de tier en encre `--color-ink` (`oklch(0.2 0.005 90)`) sur fond papier, avec un pastel de tier par barre (voir les tokens `--tier-*` de `app/src/styles/tokens.css`). Pas de texte dans l'icône. Générer les PNG avec `@vite-pwa/assets-generator` en devDependency, et un script `npm run icons`. Commiter les PNG générés.
4. `index.html` : `<meta name="theme-color">`, `<link rel="icon" href="…/icon.svg">`, `<link rel="apple-touch-icon">`. Utiliser `%BASE_URL%` ou des chemins relatifs, compatibles avec la base.
5. Liens profonds sur GitHub Pages : à la fin du build, copier `dist/index.html` vers `dist/404.html`, avec un petit plugin Vite (`closeBundle`) dans `vite.config.ts`. GitHub Pages sert `404.html` pour `/opening-tierlist/partie`, et le routeur affiche la bonne page.
6. Tests :
   - test vitest (Node) qui lance `vite build` vers un dossier temporaire, ou bien qui lit un `dist/` construit au préalable. Choisir l'option la plus simple et la plus stable. Il vérifie que `manifest.webmanifest` contient `name`, `start_url`, `scope` et les 3 icônes, que `sw.js` existe, que `404.html` est identique à `index.html` et qu'aucun `.webm` ou `.mp4` n'est précaché ;
   - si ce test est trop lent pour la suite unitaire (> 15 s), le sortir dans un script `npm run test:dist` lancé par la CI après le build.
7. Vérifier à la main : `npm run build`, puis `npx vite preview --port 5181 --strictPort`. Ouvrir `/opening-tierlist/parametres` directement : la page s'affiche. Le service worker s'enregistre. Couper le serveur et recharger : la coquille s'affiche.

## Tâche 2 : workflow GitHub Actions

**Fichier :** `.github/workflows/deploy.yml`.

- Déclencheurs : `push` sur `main`, `workflow_dispatch`.
- `permissions: contents: read, pages: write, id-token: write`. `concurrency: group: pages, cancel-in-progress: false`.
- Job `build` (ubuntu-latest, `defaults.run.working-directory: app`) :
  1. `actions/checkout@v4` ;
  2. `actions/setup-node@v4`, `node-version: 22`, cache npm sur `app/package-lock.json` ;
  3. `npm ci` ;
  4. `node_modules/.bin/biome check .`, `npx tsc --noEmit`, `npx vitest run` ;
  5. `npx playwright install --with-deps chromium`, puis `npx playwright test` (la config lance son propre serveur ; `CI=true` est déjà posé par GitHub) ;
  6. `npm run build` (puis `npm run test:dist` s'il existe) ;
  7. `actions/upload-pages-artifact@v3` avec `path: app/dist`.
- Job `deploy` (`needs: build`, environnement `github-pages`, url `${{ steps.deployment.outputs.page_url }}`) : `actions/deploy-pages@v4`.
- Vérifier la syntaxe YAML localement (par exemple `npx --yes yaml-lint` ou `python3 -c "import yaml,sys; yaml.safe_load(open(sys.argv[1]))"`). Ajouter un fichier `README.md` court à la racine : une ligne de description, le lien vers le site, et comment lancer en local (`cd app && npm i && npm run dev`). Pas de slogan.

## Tâche 3 (contrôleur) : dépôt public et mise en ligne

1. Vérifier que tous les commits portent l'identité `alexandre-roura` et que rien de privé n'est suivi.
2. `GH_TOKEN=$(gh auth token --user alexandre-roura) gh repo create alexandre-roura/opening-tierlist --public --source . --push`.
3. Activer Pages avec la source GitHub Actions (`gh api -X POST repos/alexandre-roura/opening-tierlist/pages -f build_type=workflow`).
4. Suivre le premier run. Ouvrir le site et vérifier l'accueil, un lien profond, le manifeste, et la boucle YouTube 20 → 50 s.
