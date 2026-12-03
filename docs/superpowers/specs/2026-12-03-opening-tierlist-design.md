# Tier list d'openings — conception

Date : 2026-12-03 · Statut : prêt pour validation

## 1. Intention

Deux amis, un écran, une tier list d'openings d'anime construite ensemble sur des dizaines de soirées. Chaque opening **se joue** au moment de le classer : un extrait de 15 à 30 s sur le moment fort, l'opening complet si on veut, puis on glisse la carte dans un tier. C'est le « TierMaker où on écoute ». Le contexte produit complet est dans `PRODUCT.md`, le système visuel dans `DESIGN.md`.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
- L'écran de partie de la maquette K, fidèlement : carte vidéo glissable en entier, fantôme qui rétrécit à la taille d'une case au-dessus d'un tier, emplacement de dépôt visible, reclassement des cases, annulation, lecteur flottant, barre de lecture libre, extrait et complet avec chacun sa position.
- Un catalogue qui grandit par vagues (environ 200, puis 500 et plus) sans jamais perdre ce qui est déjà classé.
- Des pages accueil (avec une intro en diaporama), paramètres et critères. Pas de page « tier list complète » : l'écran de partie montre déjà tout le tableau. *(modifié le 2026-12-03, étape 3)*
- Desktop et mobile au même niveau de finition.

**Non-objectifs (pour cette version)**
- Comptes, serveur, synchronisation entre appareils (l'export/import JSON suffit).
- Endings, OST, mode mixte : à prévoir dans le modèle de données, mais pas d'interface.
- Texte de chaque critère : fourni plus tard par l'utilisateur. Les titres et les médias des 5 critères sont fixés. *(modifié le 2026-12-03, étape 3)*

**Anti-objectifs : même si tout marche, ce serait raté si…**
- …on voit les prochains openings (le suspense est cassé) ;
- …ajouter une vague fait perdre ou mélange le classement existant ;
- …l'interface devient chargée : sobre, la couleur réservée aux tiers ;
- …classer demande plus qu'un geste.

## 3. Contraintes

- 100 % navigateur et statique : pas de backend. Les données de la partie restent sur l'appareil (IndexedDB).
- Vidéos lues directement depuis `v.animethemes.moe` dans une balise `<video>` (vérifié : ça répond bien depuis un navigateur). Les images d'anime viennent du CDN AniList. Aucune vidéo n'est hébergée chez nous.
- Comme la vidéo vient d'un autre domaine, on ne peut pas lire ses pixels dans un `<canvas>` (le fantôme dessine la frame, mais ne peut pas l'exporter). Les vignettes par opening sont donc fabriquées par le pipeline, pas par l'app.
- Les navigateurs bloquent le son sans geste préalable : il faut un repli muet, puis réactiver le son au premier clic (déjà fait dans la maquette).
- Git : dépôt sur le compte perso `alexandre-roura`, jamais sur `alexandre-roura-vtr`. L'identité locale est déjà configurée.

## 4. Approches envisagées

**Application.** Trois options :
- A. **Vite + React 19 + TypeScript**, dnd-kit pour le glisser-déposer, Dexie (IndexedDB).
- B. SvelteKit en mode statique + Svelte 5.
- C. Garder le HTML/JS natif des maquettes.

**Choix : A** (décision de Claude, puisque l'utilisateur a délégué le comment). Le glisser-déposer entre conteneurs avec tri, au doigt comme à la souris, est l'interaction centrale. dnd-kit (avec `DragOverlay`) est la solution la plus éprouvée pour ça : on gère librement la taille du fantôme et le clavier est accessible. React offre aussi le plus grand choix de librairies. B serait plus léger mais son écosystème de glisser-déposer est moins mûr. C ne tiendrait pas avec 5 pages, la persistance et les tests.

**Données.** Trois options :
- A. **Pipeline hors ligne** (scripts Node) qui produit un catalogue JSON versionné dans le dépôt.
- B. L'app interroge AniList et AnimeThemes en direct.
- C. Catalogue tenu à la main.

**Choix : A.** La sélection (popularité, plafond par franchise, curation), les vignettes et la détection du moment fort sont des calculs lourds, à faire une fois et à relire avant publication. B rendrait l'app lente et fragile face aux limites des API. C ne passe pas à 500 openings.

## 5. Architecture

```
opening-tierlist/
  app/          application web (Vite + React)
  pipeline/     scripts de construction du catalogue
  catalog/      sortie du pipeline, versionnée (lue par l'app au build)
  mockups/      maquettes (K = référence)
  docs/         specs et plans
```

### 5.1 Stack de l'app
- Vite, React 19, TypeScript en mode strict.
- React Router (mode librairie), routes `/`, `/intro`, `/partie`, `/parametres`, `/criteres`. Pas de `/tier-list`. *(modifié le 2026-12-03, étape 3)*
- @dnd-kit (core + sortable) : `DragOverlay` pour le fantôme, capteurs pointeur, tactile et clavier.
- Dexie 4 + `dexie-react-hooks` pour la persistance, Zustand pour l'état éphémère (lecteur, glisser en cours, toast).
- CSS natif : variables tirées de `DESIGN.md`, CSS Modules, `@layer`. Pas de framework UI.
- Hanken Grotesk auto-hébergée (`@fontsource`).
- vite-plugin-pwa : app installable sur téléphone, coquille hors ligne (les vidéos restent en ligne).
- Outillage : Biome (lint et format), Vitest + Testing Library, Playwright pour les parcours (glisser, annuler, reprise).
- Déploiement : GitHub Pages via GitHub Actions, pour l'avoir sur téléphone.

### 5.2 Modèle du catalogue (`catalog/catalog.json`)

```ts
type Theme = {
  id: string;            // stable : slug AnimeThemes, ex. "TokyoGhoul-OP1"
  kind: "OP" | "ED";     // ED prévu, pas exposé en v1
  anime: { title: string; titleFr?: string; anilistId: number; malId?: number; franchise: string; cover: string };
  song: { title: string; artists: string[] };
  sequence: number;      // OP1, OP2…
  year: number;
  video: { url: string; duration?: number };
  highlight: { start: number; source: "default" | "heatmap" | "audio" | "manual" };
  thumb: string;         // vignette 1:1 webp produite par le pipeline
  popularity: { anilist: number; youtubeViews?: number; score: number };
  wave: number;          // vague d'ajout (1, 2, 3…)
};
```

L'identifiant est stable d'une version du catalogue à l'autre. C'est lui qui garantit qu'ajouter une vague ne casse jamais un classement.

### 5.3 Données locales (IndexedDB via Dexie)
- `placements` : `{ themeId, tier, order }`. L'ordre au sein d'un tier est une clé fractionnaire, pour pouvoir insérer entre deux cases sans tout renuméroter.
- `history` : journal des actions (classer, déplacer, passer), qui sert au bouton Annuler et à l'historique.
- `skipped` : openings passés, qui reviennent plus tard dans la file.
- `settings` : durée de l'extrait (15, 20, 25 ou 30 s, 25 par défaut) et version au lancement (Intro, Extrait ou Complet, Extrait par défaut). Vagues actives, son et joueurs viendront plus tard. *(modifié le 2026-12-03, étape 3)*
- `highlightOverrides` : corrections « moment fort ici » faites en jeu.
- Export/import : un seul JSON versionné (`schemaVersion: 1`) contenant tout ce qui précède, plus les tiers. L'import remplace tout, après validation du fichier. *(modifié le 2026-12-03, étape 3)*

### 5.4 File d'attente
- Les candidats sont les thèmes des vagues actives qui ne sont pas encore classés.
- Tirage aléatoire avec graine sauvegardée, pour que recharger la page ne change pas l'opening en cours.
- Jamais deux fois de suite la même franchise.
- Un opening passé revient plus tard, pas tout de suite.
- Seul l'opening en cours est connu de l'interface : on ne précharge pas le titre des suivants. Au mieux on précharge la vidéo suivante, sans rien afficher.

### 5.5 Lecteur
- Extrait : fenêtre `[highlight.start, +durée]`. Lecture en boucle seulement quand on sort de la fenêtre par la fin. Chaque version garde sa propre position.
- Barre de lecture : clic, glisser, flèches ← et → (5 s), temps écoulé et durée.
- Raccourcis : 1 à 5 pour classer, Espace pour pause, F pour extrait/complet, → pour passer. Ils sont désactivés quand on est dans un champ ou sur la barre de lecture.
- Trois versions : **Intro** (0:00–0:10, le démarrage façon blind test), **Extrait** (moment fort) et **Complet**. Raccourcis I pour Intro, F pour Extrait/Complet. Chaque version garde sa position.
- **Réécoute** : cliquer un opening déjà classé le charge dans le lecteur principal (bandeau « Réécoute · classé en X », « Retour à la partie »). On peut le déplacer depuis là. L'opening en cours reprend où il était.
- « Moment fort ici » : enregistre une correction locale, qui pourra être exportée pour alimenter la curation.

### 5.6 Pages *(modifié le 2026-12-03, étape 3)*
- **Accueil** (maquette `mockups/l-diapo.html`) : sans en-tête ni menu en haut à droite. Une carte centrée avec le titre « Tier list Openings », puis un menu centré : « Commencer la Tierlist » (bouton principal), « Critères », « Paramètres ». Dessous, « N classés » (masqué à 0).
- **Pop-up « Avez-vous déjà joué avant ? »** : « Commencer la Tierlist » l'ouvre. Deux grands choix illustrés : « Je n'ai jamais joué » (GIF Squid Game, joueurs qui célèbrent) mène à l'intro ; « J'ai déjà joué à ce jeu avant » (GIF de Gi-hun, ce texte écrit par-dessus) mène à la partie.
- **Intro** (`/intro`) : diaporama de 7 diapositives, toutes avec la même transition « tombe et rebondit » (keyframes `rebond` de la maquette L) ; en mouvement réduit, un fondu court. ←/→, clic, points, « Précédent »/« Suivant », `Échap` et « Passer l'intro » (les deux mènent à la partie).
  1. « Tier list Openings », puces : « 5 tiers : S, A, B, C, D, réglables. », « Les openings arrivent de manière aléatoire. », « Il peut y avoir plusieurs openings d'un même anime. », « Environ 500 openings prévus. », « Quelques critères de notation existent, mais peuvent être omis si nécessaire. »
  2. à 6. Les 5 critères, chacun avec son média : 1. La musicalité, 2. Les émotions, 3. Le trigger, l'intro, 4. Le visuel, 5. La cohérence avec son anime.
  7. « C'est parti !! 🥳🥳🤪 », puis la partie.
- **Médias** : distants, rien n'est téléchargé dans le dépôt. GIF Tenor, extrait YouTube muet en boucle (La musicalité), webm AnimeThemes muet en boucle (Le visuel). Les URL vivent dans un seul module de données, pour pouvoir les changer. Si un média ne charge pas, un cadre neutre avec une légende reste à sa place.
- **Partie** : la maquette K. Le nom « Openings » en haut à gauche ramène à l'accueil.
- **Paramètres** (maquette `mockups/o-pages.html`) : durée de l'extrait, version au lancement, « Revoir l'intro », « Modifier les tiers » (ouvre la partie en mode édition des tiers), export/import JSON, « Tout effacer » (vide la tier list et la progression, garde tiers et réglages ; toast « Tier list effacée » avec « Annuler »).
- **Critères** (maquette O) : « Quelques critères de notation. Facultatifs. », puis les 5 critères avec les mêmes médias que l'intro. Le texte de chaque critère viendra plus tard.
- **Reportés** (pas dans l'étape 3, il manque les données ou la demande) : vagues actives, joueurs et « vu par », import MAL, son au démarrage, page tier list complète (recherche, filtre), export PNG, « Moment fort ici », date de la dernière partie.

### 5.7 Pipeline (`pipeline/`, Node + TypeScript, lancé avec `tsx`)
1. **Récupération** : animes AniList par popularité (paginé), thèmes et vidéos AnimeThemes (limite d'environ 90 requêtes par minute, avec cache disque), liste MAL de l'utilisateur via Jikan.
2. **Popularité de chaque OP** : vues YouTube de la version officielle ou la plus vue (API YouTube Data, clé nécessaire). Sans clé : repli sur la popularité AniList pondérée par le rang de l'OP.
3. **Sélection** : score combiné, plafond par franchise proportionnel au nombre d'OP et à leurs vues (One Piece et Naruto en gardent beaucoup plus que 3), quota d'animes vus, puis `curation.yaml` (forcer, exclure, plafond, moment fort).
4. **Moment fort** : v1 = valeur par défaut + corrections manuelles. v2 = pic du graphique « Les plus revus » via `yt-dlp`, recalé sur la vidéo AnimeThemes par corrélation audio, avec repli sur une analyse audio d'énergie.
5. **Vignettes** : `ffmpeg` extrait une frame au moment fort, en webp 1:1 d'environ 200 px, rangée dans `catalog/thumbs/`.
6. **Sortie** : `catalog.json` + un rapport de différences par vague (ajoutés, retirés, modifiés), à relire avant de commiter.

## 6. Découpage en étapes (ordre proposé)
1. Socle de l'app : écran de partie fidèle à K avec un mini catalogue écrit à la main (les 6 OP des maquettes), persistance, annulation, reprise.
2. Pipeline v1 : vague 1 (environ 200 OP), vignettes, moment fort par défaut + curation.
3. Pages accueil (pop-up et intro), paramètres, critères. *(modifié le 2026-12-03, étape 3)*
4. Déploiement GitHub Pages + PWA.
5. Pipeline v2 : détection automatique du moment fort, vues YouTube, vagues suivantes.

## 7. Ce qui reste au builder
- Détails de layout des pages autres que Partie, en restant dans le système `DESIGN.md`.
- Choix fins dans les librairies (par exemple `@dnd-kit/react` contre `@dnd-kit/core`, selon leur maturité au moment de coder).
- Structure interne des composants et du store.

## 8. Décisions prises après relecture

Toutes les décisions de cette section sont des choix de Claude. Les cas marqués « à trancher » attendent la réponse de l'utilisateur.

**Évolution du catalogue (choix de Claude)**
- Les vagues ne font que s'ajouter : une vague publiée est figée, et la vague suivante se construit par-dessus, sans recalculer les précédentes.
- Chaque placement enregistre aussi un instantané de l'opening (titre, anime, vignette). Si un opening disparaît du catalogue, il reste dans la tier list, marqué « retiré du catalogue ».
- Si un identifiant AnimeThemes change, le pipeline tient une table `aliases` (ancien id → nouvel id) et l'app migre au chargement. Le pipeline refuse de publier si un id déjà publié disparaît sans alias ni retrait explicite.
- Désactiver une vague ne touche que la file d'attente : les openings déjà classés restent visibles.

**Données « vu par » (choix de Claude)**
- Ces données servent au moment de construire le catalogue, pas pendant le jeu. Le fichier `pipeline/seen.yaml` contient le pseudo MAL de l'un (sa liste est récupérée via Jikan) et la liste écrite à la main pour l'autre. La sélection s'en sert (quota d'animes vus), puis le catalogue en garde une trace (`seenBy`) pour l'affichage.
- L'app ne fait aucun appel à l'API MAL. Les paramètres affichent seulement les noms des joueurs. Corriger un « vu » se fait dans `seen.yaml`, puis on régénère.

**Annuler (choix de Claude)**
- Annulation sur plusieurs niveaux (les 30 dernières actions), qui marche encore après un rechargement, y compris pour « Passer ».
- Le bouton Annuler du toast et le raccourci `Ctrl/Cmd+Z` utilisent la même pile.
- Pas d'écran d'historique en v1.

**Paramètres de la vague 1 (choix de Claude, à ajuster avec le rapport)**
- Plafond par franchise : `max(1, round(1.2 × √(nombre d'OP)))`, puis on garde les plus vus. One Piece (environ 26 OP) en garde environ 6, Naruto Shippuden (20) environ 5.
- Mélange : environ 50 % d'animes vus par au moins un des deux, 50 % d'animes populaires non vus.

**Tranché par l'utilisateur (ajouts en cours de construction)**
- Tiers dynamiques : mode « Modifier les tiers » (renommer, ajouter jusqu'à 10, réordonner, couleur parmi 10 pastels, supprimer). Les openings d'un tier supprimé vont au tier du dessous (au-dessus si c'était le dernier), et la suppression s'annule. Le compteur sous les lettres est retiré. Les chiffres 1 à 9 classent par position.
- Version Intro (0:00–0:10), réécoute d'un opening classé dans le lecteur principal, bouton de réinitialisation en dev.

**Tranché par l'utilisateur**
- Glisser sur téléphone : **appui long**. Au doigt, le glisser démarre après environ 250 ms d'appui sur la carte, et un glissement rapide fait défiler la page. À la souris, le glisser démarre après 6 px de mouvement, comme dans K. Toucher la lettre d'un tier classe aussi.
- Visibilité : **dépôt public `alexandre-roura/opening-tierlist` + GitHub Pages**. Le catalogue, les vignettes et le pseudo MAL sont publics. La progression reste sur l'appareil.

**Défauts de la maquette K à corriger dans l'app (relevés au moment d'écrire DESIGN.md)**
- Le fantôme calcule la taille d'une case avec 16 px par rem alors que la racine fait 15 px : il doit faire exactement la taille d'une case et du trou de dépôt.
- Classer au clavier (1 à 5) doit passer par le même chemin que le glisser : même position dans le tier, toast et Annuler.
- La légende des cases (0,66 rem) et le compteur des tiers (0,7 rem à 60 % d'opacité) sont trop petits : plancher à 0,75 rem, contraste AA.

**Tranché par l'utilisateur (étape 3, pages)** *(ajouté le 2026-12-03)*
- Accueil, pop-up et intro : maquette L ; Paramètres et Critères : maquette O. Voir 5.6.
- Pas de page « Tier list » séparée ni de bouton vers elle.
- Les textes affichés sont seulement ceux fixés en 5.6 et dans les maquettes approuvées : français fonctionnel, sans slogan.
