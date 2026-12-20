---
name: Openings
description: Une tier list d'openings d'anime où chaque opening joue avant d'être classé.
colors:
  paper: "oklch(0.965 0.003 90)"
  card: "oklch(0.995 0.002 90)"
  row: "oklch(0.93 0.004 90)"
  row-over: "oklch(0.9 0.006 90)"
  hairline: "oklch(0.89 0.004 90)"
  ink: "oklch(0.2 0.005 90)"
  ink-hover: "oklch(0.3 0.005 90)"
  mute: "oklch(0.5 0.006 90)"
  tier-ink: "oklch(0.2 0.02 60)"
  tier-red: "oklch(0.74 0.14 22)"
  tier-orange: "oklch(0.81 0.13 60)"
  tier-yellow: "oklch(0.89 0.13 98)"
  tier-green: "oklch(0.85 0.13 145)"
  tier-blue: "oklch(0.80 0.09 235)"
  tier-violet: "oklch(0.78 0.10 300)"
  tier-pink: "oklch(0.82 0.10 350)"
  tier-teal: "oklch(0.84 0.09 190)"
  tier-lime: "oklch(0.88 0.12 120)"
  tier-grey: "oklch(0.86 0.01 90)"
  screen: "#000000"
  backdrop: "oklch(0.2 0.005 90 / 0.45)"
  glass: "oklch(0 0 0 / 0.55)"
  glass-line: "oklch(1 0 0 / 0.14)"
  glint: "oklch(1 0 0 / 0.65)"
  meme-stroke: "oklch(0.12 0 0)"
typography:
  headline:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  tier-letter:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1
  title:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.45
  body:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  body-small:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "\"tnum\" 1"
  label:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 600
    lineHeight: 1.45
  meta:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "\"tnum\" 1"
rounded:
  tile: "0px"
  ghost-small: "4px"
  control: "6px"
  screen: "8px"
  surface: "10px"
  card: "12px"
  pill: "99px"
spacing:
  tight: "0.35rem"
  card-pad: "0.75rem"
  base: "1rem"
  card-gap: "1.5rem"
  section: "2.25rem"
  tile: "5.5rem"
  tile-mobile: "4rem"
  tier-col: "5.5rem"
  tier-col-mobile: "3.5rem"
components:
  player-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "0.75rem"
  player-card-float:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
    padding: "0.5rem"
    width: "21rem"
  video-screen:
    backgroundColor: "{colors.screen}"
    rounded: "{rounded.screen}"
  button-tool:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0.5rem 0.4rem"
    height: "2.5rem"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.title}"
    rounded: "{rounded.surface}"
    padding: "0.7rem 1.4rem"
    height: "3rem"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  dialog:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "1.25rem"
    width: "46rem"
  slide:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "clamp(1.25rem, 4vw, 2.75rem) clamp(1.25rem, 4.5vw, 3.25rem)"
    width: "60rem"
  seek-track:
    backgroundColor: "{colors.hairline}"
    rounded: "{rounded.pill}"
    height: "4px"
  seek-track-hover:
    height: "6px"
  seek-fill:
    backgroundColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "4px"
  board:
    backgroundColor: "{colors.row}"
    rounded: "{rounded.surface}"
  tier-label-red:
    backgroundColor: "{colors.tier-red}"
    textColor: "{colors.tier-ink}"
    typography: "{typography.tier-letter}"
    width: "{spacing.tier-col}"
  tier-label-orange:
    backgroundColor: "{colors.tier-orange}"
    textColor: "{colors.tier-ink}"
    typography: "{typography.tier-letter}"
    width: "{spacing.tier-col}"
  tier-label-yellow:
    backgroundColor: "{colors.tier-yellow}"
    textColor: "{colors.tier-ink}"
    typography: "{typography.tier-letter}"
    width: "{spacing.tier-col}"
  tier-label-green:
    backgroundColor: "{colors.tier-green}"
    textColor: "{colors.tier-ink}"
    typography: "{typography.tier-letter}"
    width: "{spacing.tier-col}"
  tier-label-blue:
    backgroundColor: "{colors.tier-blue}"
    textColor: "{colors.tier-ink}"
    typography: "{typography.tier-letter}"
    width: "{spacing.tier-col}"
  tier-label-violet:
    backgroundColor: "{colors.tier-violet}"
    textColor: "{colors.tier-ink}"
    typography: "{typography.tier-letter}"
    width: "{spacing.tier-col}"
  tier-label-pink:
    backgroundColor: "{colors.tier-pink}"
    textColor: "{colors.tier-ink}"
    typography: "{typography.tier-letter}"
    width: "{spacing.tier-col}"
  tier-label-teal:
    backgroundColor: "{colors.tier-teal}"
    textColor: "{colors.tier-ink}"
    typography: "{typography.tier-letter}"
    width: "{spacing.tier-col}"
  tier-label-lime:
    backgroundColor: "{colors.tier-lime}"
    textColor: "{colors.tier-ink}"
    typography: "{typography.tier-letter}"
    width: "{spacing.tier-col}"
  tier-label-grey:
    backgroundColor: "{colors.tier-grey}"
    textColor: "{colors.tier-ink}"
    typography: "{typography.tier-letter}"
    width: "{spacing.tier-col}"
  tile:
    rounded: "{rounded.tile}"
    size: "{spacing.tile}"
  tier-field:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 0.6rem"
    height: "2.5rem"
  tier-swatch:
    rounded: "{rounded.control}"
    size: "2.5rem"
  tier-palette:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.surface}"
    padding: "0.35rem"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.body-small}"
    rounded: "{rounded.surface}"
    padding: "0.55rem 0.6rem 0.55rem 1rem"
  toast-action:
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0.35rem 0.7rem"
---

# Design System: Openings

## Overview

**Creative North Star: "Le tableau qui joue"**

Tout l'écran sert deux choses : l'opening qui joue, et la tier list où il va tomber. Le reste se tait. Le fond est un papier gris chaud à peine teinté, les surfaces sont des cartes blanches bordées d'un filet, l'encre est presque noire. Une seule famille de caractères, Hanken Grotesk, porte tous les textes. La couleur n'existe qu'à un endroit : les cases de tier à gauche du tableau, en pastels façon TierMaker. Les images (couvertures, vidéo) apportent le reste de la couleur, et c'est voulu.

La densité est celle d'un outil, pas d'une page vitrine : un en-tête d'une ligne, la carte du lecteur, puis le tableau. Pas d'illustrations, pas de dégradés décoratifs, pas d'ombres au repos. La profondeur n'apparaît que pour ce qui flotte au-dessus de la page : le lecteur en mode flottant, le fantôme pendant le glisser, le toast d'annulation.

Le geste principal est physique : on attrape toute la carte de l'opening et on la pose dans un tier. Le système visuel est construit pour que ce geste se lise : la carte s'estompe quand on la soulève, le fantôme rétrécit à la taille d'une case au-dessus d'un tier, un trou en pointillés montre où il va tomber, la case atterrit avec un léger rebond.

**Key Characteristics:**
- Fond papier chaud neutre, cartes blanches, filets de 1px, encre presque noire.
- Une seule famille : Hanken Grotesk, de 400 à 700.
- La couleur est réservée aux cases de tier (dix pastels ; S, A, B, C, D par défaut).
- Plat au repos ; ombre seulement pour ce qui flotte.
- Cases d'opening carrées, à bords francs, image plein cadre avec voile bas et titre.
- Tout fonctionne au doigt comme à la souris ; même composants, tailles réduites sur mobile.

## Colors

Une palette neutre chaude (teinte 90, chroma quasi nul) et dix pastels de tier ; rien d'autre.

### Primary
Le système n'a pas d'accent de marque. Le rôle « primaire » est tenu par l'encre et par les dix couleurs de tier, qui sont des repères de rang, pas une identité. Chaque tier porte l'une des dix (au choix de l'utilisateur) ; les tiers par défaut S, A, B, C, D prennent les cinq premières, dans l'ordre.

- **Rouge** (`tier-red`) : S par défaut.
- **Orange** (`tier-orange`) : A par défaut.
- **Jaune** (`tier-yellow`) : B par défaut.
- **Vert** (`tier-green`) : C par défaut.
- **Bleu** (`tier-blue`) : D par défaut.
- **Violet** (`tier-violet`), **Rose** (`tier-pink`), **Turquoise** (`tier-teal`), **Citron vert** (`tier-lime`), **Gris** (`tier-grey`) : pour les tiers ajoutés ou recolorés. Même famille de clarté et de chroma que les cinq premiers (le gris est quasi neutre, pour un tier « à part »).
- **Encre de tier** (`tier-ink`) : le libellé posé sur une case de tier. Un brun-noir légèrement chaud qui reste lisible sur les dix pastels (contraste de 7.4:1 sur le rouge à 13.1:1 sur le jaune, vérifié par un test sur `tokens.css`).

### Neutral
- **Papier chaud** (`paper`) : fond de page, séparateurs de 2px entre les rangées du tableau, texte du toast.
- **Carte** (`card`) : surface du lecteur. Presque blanc, à peine chaud.
- **Rangée** (`row`) : fond des rangées du tableau, là où les cases s'alignent.
- **Rangée survolée** (`row-over`) : fond d'une rangée pendant qu'on glisse un opening au-dessus.
- **Filet** (`hairline`) : bordures de 1px des cartes, du tableau et des boutons ; piste de la barre de lecture.
- **Encre** (`ink`) : texte principal, remplissage et curseur de la barre de lecture, anneau de focus, fond du toast et du bouton principal, segment choisi, sélection de texte.
- **Encre survolée** (`ink-hover`) : fond du bouton principal au survol. Rien d'autre.
- **Gris discret** (`mute`) : bordure des boutons au survol et texte d'un bouton désactivé. Jamais un texte secondaire.
- **Écran** (`screen`) : fond noir de la vidéo et du fantôme de glisser.
- **Voile de fond** (`backdrop`) : l'encre à 45 % posée sur la page derrière le pop-up.
- **Verre** (`glass`, bordure et boutons `glass-line`) : panneau des notes posé sur la vidéo en plein écran, flou de 14px derrière. Nulle part ailleurs.
- **Reflet** (`glint`) : le blanc qui traverse une fois la pastille du tier quand la note se révèle.
- **Contour mème** (`meme-stroke`) : contour de 4px des libellés blancs posés sur les GIF des choix du pop-up. Réservé à ce style.

### Nuit
Le thème sombre échange l'encre et le papier : la page prend le ton de l'encre, l'écriture celui du papier. Mêmes rôles, même teinte 90, mêmes noms de tokens (`:root[data-theme="dark"]` dans `tokens.css`) : un composant n'a jamais à savoir quel thème est actif. Les surfaces montent en clarté avec leur niveau (papier 0.19, carte 0.23, rangée 0.27, rangée survolée 0.32) et la vidéo, en noir pur, reste la surface la plus sombre.
- **Tiers :** les dix mêmes teintes, environ 10 % plus sombres, toujours sous l'encre de tier (contraste AA au moins, vérifié par un test comme celui des textes).
- **Choix :** l'app suit le réglage de l'appareil ; le bouton de l'en-tête impose l'autre thème sur cet appareil, et y revenir rend la main au réglage. Ce choix n'est pas dans les sauvegardes.
- **Ne change pas :** ce qui est posé sur la vidéo (voile, verre, blanc) et le QR code, noir sur blanc.

### Named Rules
**La règle de la couleur aux tiers.** Les dix pastels n'apparaissent que sur les cases de tier (et, plus tard, partout où un rang est désigné : un badge de rang doit prendre la couleur de son tier). Aucun bouton, lien, état ou fond ne prend une couleur de tier pour décorer.

**La règle du neutre chaud.** Toutes les surfaces neutres restent sur la teinte 90 avec un chroma de 0,002 à 0,006. Pas de gris bleuté, pas de blanc pur en surface.

## Typography

**Police unique :** Hanken Grotesk (repli `system-ui, sans-serif`), graisses 400, 600 et 700 en usage.

**Character :** Une grotesque nette et un peu ronde, assez neutre pour s'effacer devant les vidéos et les couvertures, assez ferme en 700 pour tenir les titres et les lettres de tier.

### Hierarchy
- **Headline** (700, 1.75rem, interlignage 1.1, approche -0.02em) : le titre de la chanson en cours dans le lecteur. Le seul grand texte de l'écran. Passe à 1rem dans le lecteur flottant.
- **Lettre de tier** (700, 1.75rem ; 1.35rem sur mobile) : le libellé dans les cases de tier (S, A, B, C, D par défaut). Un libellé de plus de 2 caractères passe à 1rem et va à la ligne dans la colonne.
- **Title** (700, 1rem) : titres de section (« Tier list ») et nom de l'app dans l'en-tête.
- **Body** (400, 15px, interlignage 1.45) : base de tout le document. La taille racine est 15px, donc `1rem` = 15px dans ce système.
- **Body small** (400, 0.85 à 0.9rem) : nom de l'anime, message du toast.
- **Label** (600, 0.8rem) : texte des boutons d'outils et de l'action du toast.
- **Meta** (400, 0.75rem, chiffres tabulaires) : réservé, plus utilisé sur l'écran de partie.

### Named Rules
**La règle de la voix unique.** Une seule famille. La hiérarchie se fait par la taille, la graisse et le gris, jamais par une deuxième police.

**La règle des chiffres tabulaires.** Tout chiffre qui change en direct (compteurs, temps) est en `tabular-nums` pour ne pas trembler.

## Layout

Une colonne centrée, largeur max 1320px, marges latérales `clamp(1rem, 3vw, 2rem)`, 1rem en haut et 6rem en bas (place pour le lecteur flottant et le toast).

Ordre de l'écran de partie : en-tête d'une ligne (nom à gauche, menu à droite, aucun compteur), puis la carte du lecteur, puis l'en-tête du tableau 2.25rem plus bas, puis le tableau.

**Lecteur (desktop) :** grille à deux colonnes, vidéo jusqu'à 46rem (`clamp(34rem, (100svh - 33rem) * 16 / 9, 46rem)` : moins haute sur une fenêtre basse, pour garder le tableau en vue) et panneau `minmax(16rem, 1fr)` qui prend le reste de la carte (pas de vide à droite), écart 1.5rem, alignés en bas. **Mobile (≤ 860px) :** une colonne, écart 0.75rem, la liste de métadonnées est masquée.

**Tableau :** chaque rangée est une grille `5.5rem 1fr` (colonne de tier, puis cases). Les cases s'enchaînent bord à bord en ligne et passent à la ligne. Hauteur minimale d'une rangée = une case. **Mobile :** cases de 4rem, colonne de tier de 3.5rem.

**Lecteur flottant :** quand on descend dans le tableau (la carte sort par le haut au-delà de 40 % de la fenêtre), le lecteur se détache en carte fixe de 21rem en bas à droite (1rem du bord), réduite à la vidéo, au titre et à deux boutons (Lecture, Passer). Son emplacement garde sa hauteur pour que la page ne saute pas. **Mobile :** il occupe toute la largeur (0.5rem des bords), vidéo de 7.5rem à gauche et titre à droite, sans barre ni boutons.

**Rythme d'espacement :** 0.35rem entre boutons d'un groupe, 0.75rem de marge interne des cartes, 1rem entre blocs d'un panneau, 1.5rem entre colonnes, 2.25rem entre sections.

### Named Rules
**La règle du texte sans gris.** Aucun petit texte gris secondaire : libellés et commandes seulement, en encre.

**La règle de l'invisible à venir.** On ne montre jamais les prochains openings : ni file d'attente, ni vignettes « à suivre », ni compte à rebours du prochain titre. Aucun compteur n'est affiché.

## Elevation & Depth

Plat au repos. Les surfaces se distinguent par le ton (papier, rangée, carte) et par des filets de 1px, pas par des ombres. Une ombre douce et large apparaît seulement pour ce qui flotte au-dessus de la page.

### Shadow Vocabulary
- **Flottant** (`box-shadow: 0 20px 40px -18px oklch(0.2 0 0 / .4)`) : lecteur en mode flottant, pop-up.
- **Soulevé** (`box-shadow: 0 24px 48px -16px oklch(0.2 0 0 / .45)`) : fantôme pendant le glisser.

Le toast ne porte pas d'ombre : il se détache par l'inversion encre sur papier.

### Named Rules
**La règle de l'ombre qui flotte.** Une ombre signifie « ceci n'est pas posé dans la page ». Une carte, un bouton ou une rangée posés n'en ont jamais.

## Shapes

Des angles doux sur les contenants, des angles francs sur le contenu classé. La carte du lecteur a 12px de rayon ; le tableau, le toast et le fantôme 10px ; l'écran vidéo 8px ; les boutons et l'anneau de focus 6px. Les cases d'opening sont des carrés sans rayon, collés bord à bord, découpés par le tableau qui, lui, est arrondi. La barre de lecture est une pilule (99px) et son curseur un disque de 12px.

Les rangées du tableau sont séparées par une bande de 2px couleur papier, pas par un filet : le tableau se lit comme des bandes posées sur la page.

## Components

### Boutons d'outils
Discrets, au contour fin, pour les actions du lecteur (Lecture/Pause, Passer, et le groupe de versions Intro / Extrait / Complet).
- **Shape :** coins doux (6px), hauteur minimale `--control` : 2.5rem à la souris, 44px au doigt.
- **Default :** fond transparent, filet de 1px, texte encre en Label (600, 0.8rem).
- **Hover :** seule la bordure passe au gris discret.
- **Focus :** anneau encre de 2px, décalé de 2px.
- **Disposition :** grille de deux colonnes égales (Lecture/Pause, Passer), écart 0.35rem ; le groupe « Version » occupe sa propre rangée, trois onglets sur une piste fond rangée (coins de 6px), le choisi (`aria-pressed`) sur une pastille fond carte, en retrait de 3px, ombre « Pastille » (`--shadow-pill`) ; elle glisse de l'un à l'autre, vite puis en ralentissant (0.4s, `--ease`). Plus doux que le segment encre des réglages et de la Liste : la version ne doit pas passer devant les autres commandes. Pas de groupe dans le lecteur flottant.

### Carte du lecteur (composant signature)
La carte entière (vidéo, titre, boutons) est la chose qu'on attrape.
- **Surface :** fond carte, filet de 1px, coins de 12px, marge interne 0.75rem.
- **Contenu :** écran vidéo 16:9 à coins de 8px ; sous la vidéo, la barre de lecture ; à côté, titre de la chanson (Headline), nom de l'anime en encre (ni artiste, ni année, ni séquence, ni intitulés), puis les boutons.
- **Glisser :** le curseur est une main ouverte ; le glisser démarre après 6px de mouvement, pour que les clics (sur la vidéo : lecture/pause) restent possibles. Pendant le glisser, la carte reste en place à 35 % d'opacité.
- **Flottant :** voir Layout ; entre avec une montée de 1rem et un fondu (0.35s).
- **Réécoute :** un clic sur une case d'opening (ou `R` sur la case qui a le focus) charge cet opening dans la carte, dans la version choisie dans les Paramètres (« Version au lancement »), comme tout opening : partie, réécoute, Liste, duel ; l'opening en cours attend et reprend dans sa version et à son temps au retour. Au-dessus du titre, un bandeau d'une ligne : « Réécoute · classé en » en encre (0.8rem) suivi d'une pastille du libellé du tier (fond pastel du tier, encre de tier, 700, coins de 6px : la seule couleur de tier hors du tableau, permise parce qu'elle désigne un rang), et à droite un bouton d'outils « Retour à la partie ». Passer disparaît (Lecture/Pause prend la rangée) ; dans le lecteur flottant, sans bandeau, sa place devient « Retour ». La case réécoutée porte un anneau encre de 2px, à l'intérieur de la case. Classer (glisser la carte, case de tier, chiffres, lettre) déplace l'opening réécouté ; `→`, `Échap` et « Retour à la partie » reviennent à la partie. Une case retirée du catalogue (sans vidéo) ne se réécoute pas.

### Écran de reprise
Ce que `/partie` montre avant le premier opening de la soirée (dernière action il y a 3 h ou plus). Une seule carte (fond carte, filet, coins de 12px, marge interne 0.75rem), centrée dans la place sous l'en-tête, sans défilement. Pas de tableau dessous : il répéterait les mêmes cases, avec des commandes inertes.
- **Mosaïque :** les derniers classés, du plus récent au plus ancien, bord à bord, coins extérieurs de 8px. Une rangée jusqu'à cinq ; au-delà, deux rangées pleines séparées de 2px (6, 8 ou 10 openings), jamais de place vide. Chaque case d'opening porte dessous sa case de tier (pastel, libellé en Lettre de tier ; au-delà de 2 caractères, 1rem, 0.75rem sur mobile). Les cases ne se cliquent ni ne se glissent.
- **Taille :** la carte épouse ses cases, qui suivent la hauteur de la fenêtre (19svh, de 5 à 13rem) ; 15rem de large au moins.
- **Ligne du bas :** « Derniers classés » (« Dernier classé » s'il est seul) en Headline à gauche, « Reprendre » en bouton principal à droite. Sous 24rem de large, l'un sous l'autre, le bouton sur toute la largeur ; sur un téléphone couché, à droite de la mosaïque. Aucun autre texte, rien sur l'opening qui attend.
- **Commandes :** `Entrée` et `Espace` reprennent ; les autres raccourcis de partie ne font rien.
- **Transition :** le lecteur et le tableau apparaissent en fondu (0.25s, rien en mouvement réduit).

### Signaler
Une action rare : un triangle d'alerte parmi les icônes sur la vidéo (à gauche des autres), visible comme elles au survol, au clavier et au toucher ; en plein écran, la même icône nue en haut à droite, centrée sur la première ligne du titre. Absente du lecteur flottant.
- **Icône :** contour au repos, pleine (point d'exclamation en creux) quand l'opening porte un signalement, posé à la main ou par le lecteur.
- **Menu :** trois choix (« Mauvaise vidéo », « Mauvaise version », « Mauvais extrait »), rangées de 2.5rem (44px au doigt), Body small en 600, coche à droite pour un type déjà signalé. Surface carte, filet, coins de 10px, ombre « Flottant », aligné à droite sous l'icône, au premier plan (il dépasse de la vidéo sur téléphone). En plein écran : fond écran, filet clair.
- **Comportement :** un choix signale et ferme ; un type coché se retire. Toast avec « Annuler ». Flèches, `Échap`, clic dehors ou défilement. Les contrôles de la vidéo restent tant qu'il est ouvert.
- **Liste :** le triangle en contour parmi les marques de la rangée ; le filtre « Signalement » (sous « Filtres ») n'existe que s'il y a au moins un signalement.
- **Automatique :** une panne de fichier se signale sans toast ni message.

### Barre de lecture
Comme dans un lecteur ordinaire.
- **Piste :** 4px, pilule, couleur filet ; passe à 8px au survol ou pendant qu'on cherche (0.15s). Zone à viser de 2rem de haut (44px au doigt).
- **Remplissage :** encre, même épaisseur.
- **Curseur :** poignée verticale encre de 4 × 18px, centrée sur la barre, invisible au repos, se déplie (0.15s) au survol, au focus et pendant qu'on cherche.
- **Temps visé :** au survol et pendant qu'on cherche, au-dessus du pointeur, en 0.8rem sur le voile des médias ; tenu dans la largeur de la barre.
- **Temps :** la barre annonce le temps écoulé et la durée aux lecteurs d'écran (`aria-valuetext`). En extrait, la barre couvre la fenêtre de l'extrait ; en complet, toute la vidéo. Chaque version garde sa position.
- **Clavier :** flèches gauche/droite par pas de 5 s.

### Son sur l'écran vidéo
- **Niveau :** `M`, `↑` et `↓` montrent le niveau en haut de l'écran vidéo, centré : un haut-parleur au trait (barré à 0 %) et « 70 % » en 700 à 0.9rem, chiffres tabulaires, texte clair sur `veil`, coins de 6px. Il reste le temps des appuis puis s'efface (1s, sans fondu sous mouvement réduit). `J` et `L` reprennent l'indication « −5 s » / « +5 s » du double toucher.
- **Son coupé :** tant que le son est coupé, un bouton haut-parleur barré reste visible en bas à gauche de la vidéo, en face de « Plein écran » et de la même taille (2.5rem, 44px au doigt) ; un clic rétablit le son. En plein écran il passe en haut à droite. Dans le lecteur flottant du téléphone, le carré dessiné fait 1.75rem, la cible garde 44px.
- **Flèches :** `↑` et `↓` règlent le volume tant que le lecteur est à sa place ou en plein écran ; quand il flotte, ou pendant l'édition des tiers, elles font défiler la page.

### Tableau de tiers (composant signature)
- **Contenant :** fond rangée, filet de 1px, coins de 10px, débordement coupé.
- **Rangées :** une par tier, dans l'ordre choisi (S à D par défaut, 10 au plus).
- **Case de tier :** fond pastel du tier, libellé en Lettre de tier, encre de tier ; pas de compteur. C'est un bouton : cliquer classe l'opening en cours dans ce tier. Survol : contour pointillé de 2px en encre de tier, rentré de 0.3rem (focus clavier : le même en trait plein ; le tier suggéré par les notes garde son anneau plein collé au bord), et la case se tasse à 98 % à l'appui (pas sous mouvement réduit). L'anneau du tier suggéré n'apparaît qu'une fois la note révélée (voir Notation) ; il bat alors deux fois (0.8s, rien sous mouvement réduit) sans rien classer.
- **Rangée survolée pendant un glisser :** fond rangée survolée (transition 0.15s).
- **Rangée vide :** la bande grise nue, à la hauteur d'une case. C'est le seul état vide livré.

### Notation (composant signature)
« Noter » (bouton de la carte et du plein écran, ou `N`) ouvre les cinq critères, notés de 1 à 5 : Musicalité, Émotions, Trigger, Visuel, Cohérence (sans article, ici seulement). Maquettes validées par Alexandre : radar, plein écran, téléphone.
- **Radar :** pentagone, deux anneaux (100 % et 60 %) et cinq axes en filet, polygone des notes rempli d'encre à 14 % et contour encre de 2px, libellé « Musicalité 5 » (« – » sans note) au bout de chaque axe. Rien n'y est cliquable ; il suit chaque note en direct.
- **Note cachée :** tant que les cinq critères ne sont pas notés, ni moyenne, ni tier, ni anneau sur le tableau. À la place, « Afficher la note » (bouton d'outils, désactivé sans aucune note) la révèle quand même.
- **Révélation :** une séquence, réglée par les tokens `--reveal-…` : le contour du radar se redessine sur sa trace (0.8s) pendant que son remplissage revient, puis un écho pâle le quitte ; à 0.35s la pastille du tier (son pastel, encre de tier) tombe en ressort (0.4 → 1.19 → 1, légère rotation, flou qui se dissipe), un reflet la traverse une fois et l'anneau du tableau bat avec elle ; à 0.55s la moyenne compte de 0 à sa valeur (1.1s) ; à 0.95s « Classer en X » monte en fondu. Une note déjà complète à l'ouverture s'affiche sans animation (sauf sur téléphone, où l'écran de fin se dessine toujours).
- **Mouvement :** chaque note déplace son sommet du radar en ressort léger, un petit anneau part du sommet arrivé ; le fond de la note choisie glisse d'une case à l'autre, une case se tasse à 96 % à l'appui. Les trois mises en page entrent (carte : montée et léger zoom, 0.35s ; panneau : depuis la droite, 0.4s ; feuille : du bas, 0.42s) et sortent plus vite (0.17s). Ce qui change de place se croise (« Afficher la note » et la note, rangées et note), rien n'apparaît sec. Le lecteur et la page ne se redessinent pas pendant ce temps. Mouvement réduit : fondus de 0.2s, sans compte, sans glissé.
- **Rien ne se classe seul :** seul « Classer en X » classe.
- **Ouverte du menu d'une case :** le titre de l'opening (700, 0.875rem) en tête, puisqu'aucun lecteur ne le montre. Depuis la Liste, pas de titre : la rangée ouverte l'a déjà.
- **Ordinateur :** carte non modale au milieu de la fenêtre (680px, fond carte, filet, coins de 12px, ombre « Flottant », sans voile). Radar de 290px à gauche, cinq rangées nom + groupe segmenté à droite ; sous un filet, pastille de 44px et moyenne de 20px puis « Classer en X » (ou « Afficher la note »), à droite « Effacer » et la croix. `N`, `Échap`, la croix ou un clic dehors la ferment. Elle se déplace à la main, de partout sauf ses boutons (`grab`, puis `grabbing` tant que le bouton est enfoncé), reste à 8px des bords et se rouvre là où on l'a laissée, jusqu'au rechargement de la page ; sinon elle ne bouge ni quand la note arrive, ni quand le lecteur flotte.
- **Plein écran :** panneau de 330px en verre, à 20px du haut et de la droite, aussi haut que son contenu (au plus jusqu'au-dessus des contrôles). Radar blanc de 240px (remplissage à 22 %), rangées à boutons de 32px (contour blanc translucide ; choisi : fond blanc, texte noir). Note révélée : le radar ne bouge pas, les rangées s'effacent et le panneau se resserre (0.38s) : juste sous le radar, pastille de 64px et moyenne de 30px, puis « Classer en X » (fond blanc) et « Modifier ». Un clic sur la vidéo garde son sens (pause) et ne le ferme pas. Écran bas (téléphone couché) : radar et rangées côte à côte (570px), hauteur constante.
- **Téléphone (≤ 860px) :** feuille en bas (0.5rem des bords) sur le voile de fond, un critère à la fois : cinq points (celui en cours allongé) et « Fermer », cadre de média de 150px, nom en 28px, cinq boutons de 56px, « Précédent » et « Sans note » (qui retire la note du critère). Une note choisie passe au critère suivant après 0.22s. Les critères glissent comme une bande (0.34s) et suivent le doigt : balayer à gauche avance (la note, ou son absence, reste telle quelle), à droite recule. La feuille glisse à sa nouvelle hauteur. Fin : radar de 330px, pastille de 64px, moyenne, « Classer en X » en encre (50px) et « Fermer » ; « Revoir » revient au premier critère.

### Case d'opening
- **Forme :** carré de 5.5rem (4rem sur mobile), sans rayon, image de couverture plein cadre.
- **Titre :** en bas, sur un voile dégradé du transparent vers `oklch(0 0 0 / .78)`, texte blanc 600, deux lignes max.
- **Fond de repli :** gris neutre tant que l'image n'est pas chargée.
- **Glisser :** chaque case classée se reprend pour être reclassée ; elle disparaît de sa place pendant le glisser.
- **Voisines :** elles glissent vers leur nouvelle place quand le trou bouge ou qu'une case s'insère (0.15s) ; celle qui change de ligne reparaît en fondu. Une case retirée se replie vers la gauche et les suivantes se resserrent avec elle (0.2s). Un tier supprimé se replie de même vers le haut, un tier monté ou descendu glisse.
- **Clic :** réécoute l'opening (voir Carte du lecteur) ; curseur main pointée. Pas en édition des tiers.
- **Trou de dépôt :** une case fantôme à fond `oklch(0.2 0 0 / .08)` et contour pointillé de 2px `oklch(0.2 0 0 / .35)` rentré de 4px, à l'endroit exact où l'opening tombera.
- **Arrivée :** la case posée part de 112 % et revient à sa taille (0.25s).

### Menu d'un opening (case et carte du lecteur)
Clic droit, `Maj+F10` ou appui long relâché sans bouger (un appui long suivi d'un mouvement reste un glisser). Pas en édition des tiers.
- **Forme :** celle du menu « Signaler » (surface carte, filet, ombre flottante), à l'endroit du clic, toujours entier à l'écran ; la case garde un anneau d'encre tant qu'il est ouvert.
- **Contenu :** la rangée des tiers en pastel (le sien cerclé d'encre de tier, à l'intérieur de sa case), puis, entre filets : Réécouter, Noter, À revoir ; Monter, Descendre d'une place, Duels du tier ; Signet, Ajouter à une playlist, Signaler (ses trois choix à la place du menu) ; Retirer du classement. Une coche marque ce qui est déjà mis.
- **Comportement :** tout ferme le menu, sauf Monter et Descendre. « Noter » ouvre la pop-up de notes au même endroit, sous le nom de l'opening, sans le jouer. « Retirer » remet l'opening parmi ceux à classer, garde ses notes, et s'annule. Les touches de la partie attendent.
- **Seulement l'utile :** rien qui ne ferait rien. Seul dans son tier, pas de Monter, Descendre ni Duels ; déjà en réécoute, pas de Réécouter.
- **Sur la carte du lecteur** (extrait en cours ou réécouté) : ce qui a déjà son bouton visible (lecture, Passer, Noter, versions) n'y est pas. Restent les tiers (classer, ou déplacer en réécoute), À revoir, Signet, Ajouter à une playlist, Signaler, et Retirer du classement en réécoute.

### Fantôme de glisser
- Grand au départ (capture de la vidéo, jusqu'à 360px de large, coins de 10px), il rétrécit à la taille d'une case (coins de 4px) dès qu'il survole une rangée. Transition de taille 0.28s.
- Au lâcher, il glisse jusqu'au trou (0.2s) avant que la case n'apparaisse.
- Ombre « Soulevé », qui grandit à la prise (0.2s).

### Recherche rapide
`/` ou la loupe (bouton d'outils carré de 2.5rem, avant « Modifier les tiers ») ouvre une recherche parmi les openings classés seulement. Pas de loupe sans opening classé, ni pendant l'édition des tiers.
- **Panneau :** flotte au-dessus de la page (fond carte, filet, coins de 12px, ombre « Flottant », 30rem de large) sur la droite de la carte du lecteur, calé sur ses bords intérieurs ; il colle au haut de la fenêtre quand on descend. La vidéo reste visible et continue. **Mobile :** toute la largeur, en haut de ce que le clavier virtuel laisse visible.
- **Contenu :** le champ (celui de la Liste, 16px au moins) et la croix « Fermer ». Les résultats viennent dessous dès la saisie, en rangées de la Liste : vignette, anime et numéro, chanson et artiste, pastille du tier. Le titre se coupe avant le numéro. Sans réponse : « Aucun résultat ». Rien d'autre.
- **Choix en cours :** fond rangée ; `↑` `↓` ou la souris le déplacent. `Entrée`, un clic ou un toucher réécoute ; `Échap`, la croix ou un appui dehors ferme et rend le focus.

### Toast d'annulation
- **Style :** inversé, fond encre, texte papier, coins de 10px, centré en bas à 1.25rem du bord.
- **Contenu :** le message (« « Titre » en S », « déplacé en A ») et un bouton « Annuler » sur fond blanc à 14 %, coins de 6px, texte 600.
- **Comportement :** apparaît après chaque classement ou déplacement, monte de 0.5rem avec un fondu (0.2s), disparaît après 3.5 s.
- **Rétablir :** annuler affiche « Annulé » avec « Rétablir » à la place du bouton ; rétablir affiche « Rétabli » avec « Annuler ». Même place, même style ; un double appui (moins de 0.4s) ne compte qu'une fois. La zone tactile du bouton couvre toute la fin du toast.

### Édition des tiers
Le bouton d'outils « Modifier les tiers », à droite du titre « Tier list », passe le tableau en édition et devient « Terminé » (`Échap` sort aussi). Pendant l'édition, rien ne se glisse et rien ne se classe ; les cases d'opening restent visibles.
- **Case de tier en édition :** remplacée par un éditeur sur fond carte (17rem de large ; toute la largeur de la rangée sous 860px, les cases d'opening en dessous). Première ligne : la pastille de couleur puis le champ du libellé ; seconde ligne : « Monter », « Descendre », « Supprimer » en boutons d'outils, trois colonnes égales, écart 0.35rem. Un bouton désactivé passe son texte en gris discret.
- **Champ de texte (choix minimal, à valider) :** fond carte, filet de 1px, coins de 6px, hauteur minimale 2.5rem, Hanken Grotesk 600 à 16px (pas de zoom iOS), bordure gris discret au survol, anneau encre de 2px décalé de 2px au focus. Pas d'état d'erreur : un libellé vide reprend l'ancien, et le champ refuse le 13e caractère (graphème).
- **Pastille et palette (choix minimal, à valider) :** la pastille est un carré de 2.5rem, coins de 6px, filet de 1px, fond pastel du tier : c'est la seule place de la couleur de tier en édition. Elle ouvre une palette sous elle : surface fond carte, filet de 1px, coins de 10px, sans ombre, grille de 5 × 2 pastilles de 2.5rem, écart 0.35rem. La couleur choisie porte une coche en encre de tier. Flèches pour se déplacer, Entrée ou Espace pour choisir ; choisir, `Échap`, Tab ou un clic dehors la ferme.
- **Ajouter :** « + Ajouter un tier » sous le tableau, bouton d'outils. À 10 tiers il est désactivé, sans texte visible ; « 10 tiers maximum » reste dans le titre du bouton et sa description pour lecteurs d'écran.
- **Supprimer :** passe par le toast « Tier « X » supprimé » avec « Annuler », pas par une modale.

### Mouvement
Une seule courbe, `cubic-bezier(.2, .8, .2, 1)` : départ rapide, arrivée douce. Durées entre 0.15s (micro-états) et 0.35s (entrée d'une surface). Exceptions : la chute `rebond` du diaporama (0.85s, courbes propres à chaque rebond) et la notation : ressorts `--spring` (dépasse de 4 %) et `--spring-pop` (19 %), trait `--ease-through`, révélation jusqu'à 1.65s (voir Notation), et le bouton de thème avec son encre (1.3s, voir Pages). Tout mouvement est coupé quand l'utilisateur demande moins d'animations ; le diaporama et le pop-up gardent alors un fondu (0.2s à l'apparition, 0.25s entre deux diapositives).

- **Glisser :** l'opening tenu penche dans le sens du geste, d'autant plus qu'il va vite (15° au plus), se balance une ou deux fois quand la main s'arrête, et se redresse en se posant (`game/useSwing`). Sans image de la vidéo à montrer, il porte sa vignette.
- **Duel :** la gagnante avance, cernée de vert avec une coche tamponnée dans son coin ; la perdante devient grise et recule (0.3s). Celle qui ne joue pas le duel suivant s'en va : la gagnante vers le haut, la perdante en tombant ; celle qui le joue reprend sa place. Duel suivant après 0.75s, le nouvel opening entre en glissant de son côté (0.56s), sa vignette tenant la place jusqu'à la première image.
- **Tier list terminée :** au dernier opening classé, le top 1 se lance aussitôt dans le lecteur, en réécoute, et son clip remplit le fond de la page (60 %), à la place de la carte du lecteur, qui ne revient qu'avec le jour. Le tableau se vide, puis se remonte case par case, du dernier tier au premier, dont la lettre bat à la fin (jusqu'à 7s). La page suit la ligne posée ; le moindre geste termine le tableau, Échap s'arrête là. Puis la nuit tombe, le clip en transparence dans le ciel (45 %) : 15s de feux d'artifice (boules, anneaux, cœurs, étoiles, pluies d'or, bouquet final ; jetons `--spark-*`) et une pluie de pétales (`board/sky`). Un clic ailleurs ramène le jour. En bas, des autocollants d'anime (Tenor, 7, ou 3 sur téléphone ; `board/crowd`) : un clic les tape, avec un petit cri d'anime à chacun sa voix, au volume du lecteur (`board/voices`, un couinement de secours dans `board/squeak`) ; cinq de suite les envoient en l'air. Tenus, ils pendent et se balancent ; lâchés ou jetés, ils suivent l'élan, rebondissent sur les côtés et le sol, et se remettent debout (`board/tumble`). Sans y toucher, ils s'en vont après 30s ; Échap renvoie tout.
- **Accueil :** les lettres du titre tombent en place avec le rebond du diaporama, une fois par visite.
- **Stats :** les barres poussent et leurs nombres comptent (0.8s), les pastilles glissent depuis le premier tier jusqu'à leur moyenne (0.9s), chaque section quand elle arrive à l'écran.
- **Lecture et pause :** le triangle et les deux barres se transforment l'un en l'autre (0.3s).
- **Battement :** ce qu'on vient d'activer (Signet, À revoir, un tier dans le lecteur) bat une fois, 116 % puis 100 % (0.32s, courbe douce aux deux bouts : `--ease` sur tout le battement ferait un saut). C'est l'icône qui bat, pas son disque. Rien quand on retire, ni quand un opening arrive déjà marqué. Signet et drapeau se remplissent en fondu (0.2s).
- **Clic sur la vidéo :** exactement comme Espace : lecture ou pause aussitôt, sans icône qui passe au centre. Le rond de lecture ou de pause au milieu de la vidéo est réservé au doigt, avec les contrôles ; en plein écran, bouger la souris ne montre que les contrôles du haut et du bas. Le deuxième clic d'un double-clic l'annule avant de passer en plein écran.
- **Coche :** elle se dessine en apparaissant (0.3s) : « Lien copié » et les ajouts à YouTube Music.

### Pages
Cinq routes : l'accueil (`/`), l'intro (`/intro`), la partie (`/partie`), les critères (`/criteres`) et les paramètres (`/parametres`). Toute autre adresse ramène à l'accueil.

**Accueil.** Une carte-titre centrée dans l'écran (fond carte à 50 %, filet à 70 %, coins de 12px, 16:9, jusqu'à 52rem ; sur mobile, hauteur libre d'au moins 26rem). Dedans, centrés : « Tier list Openings » (700, de 2.5 à 4.25rem, approche -0.03em) puis le menu en colonne de 18rem, écart 0.5rem : « Commencer la Tier list » en bouton principal (« Reprendre » dès qu'un opening est classé : droit à la partie, sans l'écran de reprise), « Liste », « Critères » et « Paramètres » en boutons d'outils de 2.75rem. Pas d'en-tête (seul le bouton de thème, en haut à droite), pas de compteur, aucun autre texte. Autour, la constellation (`home/Constellation`) : une bulle ronde par anime classé (toutes saisons réunies), à l'image de son opening le mieux classé, plus grande à chaque opening de plus, reliée à ses deux voisines ; 60 au plus (18 sur téléphone), les mieux classés, jamais sous la carte ; une lumière passe de l'une à l'autre le long des traits : celle qui la reçoit grandit (170 %, ressort), écarte ses voisines sans les recouvrir, la garde 2.6s, puis la renvoie. La bulle sous la souris prend la lumière, celles d'à côté se penchent vers elle (16px), et la carte s'incline (3.5° au plus, `home/useTilt`). Rien de classé : le ciel seul.

**Ciel étoilé.** Derrière toutes les pages (`sky/StarSky`), de petites étoiles couleur d'encre scintillent sur le papier. Entières sur l'accueil, avec une étoile filante de temps en temps ; elles glissent selon leur distance, brillent autour de la souris, et les cinq plus proches s'y relient ; à 50 % et moins fluides ailleurs. Immobiles en mouvement réduit.

**En-tête des pages.** La partie, la Liste, Critères et Paramètres ont le même en-tête avec, à droite, le menu « Partie · Liste · Critères · Paramètres » : libellés en encre (Label), filet au survol, contour encre de 1px sur la page en cours. L'accueil et l'intro n'en ont pas (décision d'Alexandre du 2026-12-13 : le même menu partout). « Openings », à gauche, ramène toujours à l'accueil. Sous 560px, le nom passe au-dessus du menu.

**Bouton de thème.** Au même endroit sur l'accueil, seul en haut à droite. À droite du menu (à côté du nom sous 560px), carré de 2.5rem (44px au doigt), sans contour au repos, filet au survol. Un soleil le jour, une lune la nuit, en encre : le disque grossit, une ombre le creuse en croissant et les rayons rentrent, ou l'inverse (0.5s, `--spring-pop`). À l'appui, l'icône se tasse à 80 %. Le nouveau thème s'étale depuis le bouton comme une tache d'encre (1.3s), en coulées irrégulières précédées de quelques gouttes, de la même façon dans les deux sens et jamais deux fois pareille. La vidéo continue de jouer et la page reste cliquable. Mouvement réduit : fondu de 0.2s, icône sans animation.

**Critères.** Titre de page (700, 1.75rem), puis une rangée par critère séparée par un filet : numéro et nom (700, 1.35rem, numéro en encre et chiffres tabulaires) à gauche, cadre de média de 15rem à droite ; sur mobile, le cadre passe dessous (22rem au plus). Ni phrase d'introduction, ni note.

**Stats.** `/stats`, ouverte par le bouton d'outils « Stats » à droite du titre de la Liste (pas d'entrée de menu). Même colonne que la Liste (64rem), posée sur le papier : ni carte, ni tuile de chiffre, ni graphique en couleur ; des rangées séparées par un filet. Titres de section en 700, 1.35rem.
- **Pastille de tier :** 1.75rem de haut, coins de 6px, fond pastel du tier ; la seule couleur de la page. Toutes ont la même largeur, 2.5rem, ou 6rem (5rem sous 860px) dès qu'un libellé dépasse 3 caractères.
- **Répartition :** pastille, barre de 4px (piste et remplissage de la barre de lecture), nombre. La barre la plus longue est celle du tier le plus fourni.
- **À contre-courant :** deux listes côte à côte (empilées quand la place manque), « Classés plus haut » et « Classés plus bas » : vignette, anime et chanson, rang de popularité parmi les openings classés, pastille.
- **Tier moyen :** une échelle par rangée (trait de 1px, une graduation par tier, le premier à gauche) ; la pastille du tier le plus proche est posée à la moyenne exacte. Sous 560px, l'échelle passe sous le nom.
- **Peu de données :** une section sans matière n'est pas montrée. Sans aucun classement : « Aucun opening classé » et « Lancer la partie » en bouton d'outils.

### Bouton principal
L'inversion encre du toast, désormais établie comme bouton. Réservé aux trois commandes qui lancent la partie, jamais deux sur le même écran : « Commencer la Tier list » ou « Reprendre » (accueil), « Lancer la partie » (dernière diapositive) et « Reprendre » (écran de reprise).
- **Style :** fond encre, texte papier, 700 à 1rem, coins de 10px, hauteur minimale 3rem, marge interne 0.7rem 1.4rem.
- **Hover :** fond encre survolée. **Appui :** échelle 0.98 (0.15s).
- Partout ailleurs, le bouton d'outils reste le bouton par défaut.

### Pop-up « Avez-vous déjà joué avant ? »
Un `<dialog>` natif, modal, ouvert à chaque clic sur « Commencer la Tier list ».
- **Surface :** fond carte, filet, coins de 12px, ombre « Flottant », jusqu'à 46rem de large (0.75rem des bords), voile de fond `backdrop`. Entre par une montée de 0.75rem avec un léger zoom (0.3s) ; fondu de 0.2s en mouvement réduit.
- **Barre :** seulement le bouton « Fermer » (une croix de 2.5rem, à droite), au-dessus d'un filet. Pas de titre de barre.
- **Corps :** la question en Headline (1.4rem sur mobile), puis deux choix côte à côte (empilés sous 860px). Chaque choix est un bouton-image : GIF plein cadre (coins de 10px, zoom de 4 % au survol), libellé en haut, centré, en capitales, blanc à contour `meme-stroke` de 4px, même style pour les deux, sans sous-titre. « Je n'ai jamais joué » mène à l'intro, « J'ai déjà joué à ce jeu avant » à la partie.
- **Fermer :** la croix, `Échap` ou un clic sur le voile ; le focus revient au bouton d'origine.

### Diaporama de l'intro
Plein écran sur fond papier, sans en-tête.
- **Haut :** « Passer l'intro » à droite, lien souligné en encre (0.8rem).
- **Diapositives :** cartes 16:9 (fond carte, filet, coins de 12px), jusqu'à 60rem et à la hauteur de l'écran ; sur mobile, hauteur libre. Titre de 1.5 à 2.4rem (700) au-dessus d'un filet encre de 1px ; puces carrées en encre (0.42em) ; pour un critère, « N. » puis le nom, et le cadre de média dessous. Les médias sont muets, sauf la vidéo de « La cohérence » : avec le son, au volume de la partie, seulement sur sa diapositive (`M` le coupe ou le rétablit ; coupé, le bouton « Rétablir le son » du lecteur est affiché). La page Critères en montre la version animée muette. La dernière ne montre que « C'est parti !! 🥳🥳🤪 », centré, de 2.5 à 5rem.
- **Transition :** une seule, `rebond` : la nouvelle diapositive tombe du haut et rebondit deux fois (0.85s) sur l'ancienne, qui reste visible 0.7s dessous. En mouvement réduit : fondu de 0.25s.
- **Bas :** sept points au centre (8px, filet ; celui en cours s'allonge à 18px, en encre), « Précédent » et « Suivant » en boutons d'outils à droite ; sur la dernière, « Suivant » devient « Lancer la partie » en bouton principal. Sur mobile, « Précédent » disparaît et les points passent à gauche.
- **Commandes :** `→` ou un clic sur la scène avance, `←` recule, `Échap` et « Passer l'intro » vont à la partie, comme la fin du diaporama. « Diapositive N sur 7 » n'existe que pour les lecteurs d'écran.

### Liste de réglages et groupe segmenté
- **Paramètres :** titre de page, puis trois sections (Partie, Tiers, Sauvegarde), et « Crédits » en dernier (les voix VOICEVOX, crédit obligatoire), titrées en Title, chacune dans une carte (fond carte, filet, coins de 12px). Une rangée par réglage, séparée par un filet : libellé en encre (600) à gauche, commande à droite ; sous 560px, la commande passe sous le libellé. Aucune description sous les libellés.
- **Groupe segmenté :** un contour filet de 6px autour de boutons collés (écart 2px), Label en encre, fond rangée au survol, choix en cours en fond encre et texte papier (`aria-pressed`). Sert à « Durée de l'extrait » (15, 20, 25, 30 s) et « Version au lancement » (Intro, Extrait, Complet).
- **Sauvegarde automatique (Chrome et Edge sur ordinateur ; ailleurs, rien ne s'affiche) :** sans fichier, une rangée « Nouveau fichier » et « Fichier existant ». Avec un fichier, une rangée « Arrêter », puis le nom du fichier et l'heure du dernier enregistrement (0.875rem, chiffres tabulaires), à la hauteur des autres rangées. En pause, le libellé devient « Sauvegarde automatique en pause », l'heure se lit « Dernière sauvegarde à … » et une rangée donne la cause et sa commande (« Reprendre », « Importer le fichier » / « Remplacer le fichier », « Réessayer »). Dans le menu, un point encre de 0.4rem en haut à droite de « Paramètres », hors du flux : rien d'autre hors de cette page.
- **Actions :** boutons d'outils (« Revoir l'intro », « Modifier les tiers », « Exporter », « Importer », « Tout effacer », ce dernier en encre comme les autres). « Tout effacer » et l'import passent par le toast avec « Annuler », affiché 8 s ; un fichier refusé donne « Fichier non reconnu », sans « Annuler ».

### Pop-up d'import
Un `<dialog>` natif après le choix d'un fichier valide, seulement quand la tier list a déjà des openings (vide, l'import est direct).
- **Surface :** celle du pop-up « Avez-vous déjà joué avant ? » (voile, ombre, entrée, façons de fermer), en 26rem de large.
- **Barre :** « Sauvegarde du 12 décembre 2026 » en Title, la croix à droite, un filet dessous.
- **Choix :** « Remplacer » (contour filet) et « Fusionner » (fond encre), deux colonnes égales, écart 0.75rem : même hauteur (3rem), même texte (700, 1rem), mêmes coins de 10px. Aucun texte d'explication.
- **Toast :** 8 s avec « Annuler » : « 27 openings ajoutés, 9 déplacés, 1 retiré » (seulement ce qui a eu lieu). « Rien de nouveau », sans « Annuler », si le fichier n'apporte rien.

### Envoyer et recevoir (QR code)
Deux `<dialog>` sur la surface du pop-up d'import : même barre (titre, croix), même voile, mêmes façons de fermer.
- **Envoyer :** depuis Paramètres, « Autre appareil ». 31rem de large, le code seul au centre, noir pur (`screen`) sur blanc pur (`on-media`), avec ses 4 modules de marge et un nombre entier de pixels par module. Ni logo, ni cadre, ni consigne. 105 modules de côté au plus : au-delà, plusieurs codes, « Précédent », « 1 sur 4 », « Suivant » dessous. Puis « Copier le lien » (« Lien copié » pendant 2 s) et « Partager » quand le navigateur sait le faire, en colonnes égales.
- **Recevoir (`/recevoir`) :** au-dessus de l'accueil, « Tier list du 19 décembre 2026, 2 sur 4 » et un seul bouton principal, « Fusionner ». Toast de l'import, puis la partie (l'accueil tant qu'il reste des codes). « Code illisible » : « Fermer » ; « Code d'une autre version de l'app » : « Recharger ».

### Date de classement (Liste)
- **Colonne :** le jour où l'opening est entré dans son tier, en encre (0.85rem, chiffres tabulaires), entre les signets et le tier, aligné à gauche de sa colonne : « 12 déc. », avec l'année quand ce n'est pas celle en cours. Pas d'intitulé visible ; « Classé le » pour les lecteurs d'écran. Un classement sans date laisse la place vide, sans tiret.
- **Mobile (≤ 860px) :** sous le tier, alignée à droite, en 0.75rem ; la rangée garde sa hauteur.
- **Tris « Nom (A à Z) » et « Anime (A à Z) » :** par titre de l'opening ou par anime ; majuscules, accents et ponctuation ne comptent pas.
- **Tri « Récents » :** les derniers classés d'abord, puis les classés sans date, puis le reste.

### Duel
- **Entrée :** bouton d'outils « Duel », à gauche de « Modifier les tiers », seulement si un tier contient au moins deux openings. Il ouvre une petite surface carte (filet, aucune ombre) avec ces tiers, chacun dans son pastel.
- **Écran :** plein écran sur papier. « Duel » et le tier à gauche, « Annuler » et « Retour » à droite, puis une barre d'avancement de 4px (piste filet, remplissage encre), sans chiffre visible.
- **Face-à-face :** deux cartes égales, côte à côte, empilées sur un téléphone tenu droit ; les vidéos perdent de la hauteur avant que l'écran ne défile. Une seule joue ; l'autre reste sur sa vignette avec le rond de lecture. « Choisir » occupe la largeur de la carte, avec la flèche du clavier, masquée au doigt. Choix : bouton en encre et autre carte à 35 %, 260 ms.
- **Fin :** la rangée du tier, en haut, avec des cases de 8rem (5.5rem sur téléphone), et « Recommencer ». Aucun message.

### Cadre de média
Le contenant des GIF et vidéos (ceux des critères sont dans le projet, les autres chez Tenor) : un cadre 16:9 fond rangée, coins de 8px, média plein cadre et muet. Aucune légende visible : le libellé du média n'est que le nom accessible du cadre. Si le média échoue, il est retiré et le cadre vide reste ; un critère sans média montre le cadre vide. Le diaporama charge tous ses médias dès l'ouverture, pour que chaque diapositive arrive déjà remplie.

### Ligne de la Liste
Toute la ligne est un seul bouton : elle s'ouvre sur place et joue l'opening, sans quitter la Liste.
- **Lecteur :** il prend la place de la ligne, dans la même carte : vidéo sur une moitié, titre, anime, artiste et année sur l'autre, avec « Fermer » ; empilés sur un téléphone. C'est le lecteur de la partie (mêmes commandes sur la vidéo, mêmes touches), sauf ↑ et ↓, qui font défiler la page. Un seul ouvert à la fois ; `Échap` le ferme et rend le focus à la ligne.
- **Options :** Lecture et « Noter », les versions, une rangée de tiers en pastel pour classer ou déplacer (le sien cerclé d'encre de tier, à l'intérieur de sa case), puis « Ouvrir dans la partie » : réécoute si l'opening est classé, sinon il devient celui en cours. Classer d'ici ne change pas l'opening en cours de la partie.
- **Ouverture :** la vignette grandit jusqu'à la place de la vidéo, le reste de la ligne se découvre et les lignes du dessous glissent (0.25s) ; l'inverse à la fermeture.
- **Au doigt :** glisser la ligne vers la droite pose ou retire « À revoir », vers la gauche le Signet. Dessous, l'icône dans l'état qu'elle aura, sur fond rangée, puis en papier sur encre dès que lâcher agit (72px) ; au-delà, la ligne résiste. Les boutons du lecteur restent. Le défilement garde le geste vertical.
- **Choix dans une liste (`ui/Select`) :** le `<select>` du navigateur, dessiné comme un bouton d'outils avec un chevron ; sa liste est un menu flottant (coins de 10px, survol fond rangée, coche sur le choix). Le libellé est au-dessus, dans la boîte avant la valeur (« Tri »), ou réservé aux lecteurs d'écran. Là où la liste ne se dessine pas, c'est celle du système.
- **Coins :** la première et la dernière ligne portent les coins de la carte, lecteur ouvert compris.
- **Filtres :** recherche (sans libellé visible, « Rechercher » est dans le champ), statut et tri restent en vue ; « Filtres » (bouton d'outils) ouvre dessous Vu par, Années, Musique et Signalement, et porte le nombre de ceux qui sont réglés (papier sur encre).
- **Ordre tenu :** tant que le lecteur est ouvert, la liste garde son ordre, même si l'opening sort du filtre en étant classé.
- **Repère :** en bas à droite de la vignette, une pastille de 1.35rem (coins de 4px, fond du voile des médias, icône blanche) : flèche de relecture si l'opening est classé, triangle de lecture sinon. Toujours visible, pour le doigt comme pour la souris ; l'action est dite aux lecteurs d'écran (« Réécouter », « Jouer »).
- **États :** fond rangée au survol et à l'appui (0.15s) ; focus en anneau encre de 2px à l'intérieur de la ligne, qui suit les coins de la carte en haut et en bas de liste.
- **Titre long :** coupé avant le numéro de l'opening, qui reste toujours lisible. L'opening en cours porte « En cours » à la place de son statut.
- **Retour arrière :** filtres, défilement et ligne au focus sont retrouvés ; le menu ouvre une liste neuve.

### À revoir
Un doute à réécouter plus tard : une marque par opening, posée par `V` ou par le drapeau, jamais colorée.
- **Drapeau :** à droite des icônes de la vidéo (même pastille que Signet), contour au repos, plein une fois marqué (`aria-pressed`) ; marqué, il reste visible quand les autres s'effacent. En plein écran, une icône de la rangée, sans cadre. Au doigt, une icône cachée laisse passer le toucher.
- **Coin de case :** triangle encre en haut à droite (30 % de la case), bordé d'un filet papier pour se lire sur une vignette sombre comme claire ; il reste lisible sous l'anneau de réécoute.
- **Liste :** puce « À revoir » avec son nombre, après les tiers ; drapeau en contour dans la colonne des signes. Filtrée, « Réécouter à la suite » (bouton d'outils) fait face au nombre d'openings.
- **Enchaînement :** aussi lancé par « À revoir », à gauche de « Modifier les tiers », présent seulement s'il y a de quoi réécouter. Le bandeau dit « À revoir · classé en X ». « Garder en X » occupe la première rangée des boutons ; « Passer » et `→` gardent la marque. Aucun compteur, aucun titre à venir. En plein écran, la case du tier actuel porte un anneau clair de 2px.
- **Fin de la marque :** garder ou déplacer pendant une réécoute. Classer ou passer l'opening en cours, ou déplacer une case sans la réécouter, la laisse.

### Ce qui reste à décider
Ne pas inventer sans validation : les champs de saisie au-delà du champ minimal de l'édition des tiers et leurs états d'erreur, les cases à cocher et interrupteurs, les états vides avec texte, les états de chargement et d'erreur réseau, l'export en image.

## Do's and Don'ts

### Do:
- **Do** réserver les dix pastels de tier aux cases de tier et à tout ce qui désigne un rang.
- **Do** poser les libellés de tier en encre de tier, jamais en blanc.
- **Do** garder les surfaces sur la teinte 90 : papier `paper`, cartes `card`, filets `hairline` de 1px.
- **Do** garder les cases d'opening carrées, sans rayon, bord à bord, image plein cadre avec voile bas.
- **Do** rendre toute la carte de l'opening attrapable, avec un seuil de 6px avant le glisser.
- **Do** montrer où l'opening va tomber (trou pointillé) et proposer « Annuler » après chaque action.
- **Do** donner la hauteur `--control` à tout ce qui se touche (2.5rem à la souris, 44px au doigt) et passer aux tailles mobiles à 860px (cases 4rem, colonne de tier 3.5rem).
- **Do** utiliser la courbe `cubic-bezier(.2, .8, .2, 1)` (les ressorts sont réservés à la notation et au bouton de thème) et couper les animations en mouvement réduit.

### Don't:
- **Don't** colorer un bouton, un lien, un état ou un fond avec une couleur de tier ou un accent inventé.
- **Don't** ajouter une deuxième famille de caractères.
- **Don't** mettre d'ombre sur ce qui est posé dans la page ; l'ombre est réservée au lecteur flottant, au fantôme et au pop-up.
- **Don't** afficher les prochains openings, ni de près ni de loin.
- **Don't** arrondir les cases d'opening ni les espacer : elles forment une mosaïque continue.
