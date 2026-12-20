# Mémoire du projet

Faits durables, à compléter quand on en apprend un. Chaque ligne dit d'où vient le fait (décision d'Alexandre, constat technique) et sa date.

## Personnes et comptes

- Joueurs : Alex (Alexandre) et son ami (« Ami » dans le catalogue). Noms affichés : `Alex`, `Ami`.
- Pseudo MyAnimeList d'Alexandre : **yokhinta** (donné le 2026-12-13). Sa liste est publique.
- Pseudo MyAnimeList de l'ami : **Tank_le_maudit** (donné le 2026-12-19, liste publique, 140 animes vus).
- GitHub : uniquement le compte `alexandre-roura`, jamais `alexandre-roura-Vtr`. Dépôt `alexandre-roura/opening-tierlist`, public, site GitHub Pages `https://alexandre-roura.github.io/opening-tierlist/`.

## Décisions d'Alexandre

- Sélection des openings (2026-12-13) : combiner la popularité YouTube, AnimeThemes.moe, MyAnimeList et ce qui est dans sa liste MAL.
- Textes d'interface minimaux : pas de slogan, pas de texte gris d'aide (voir CLAUDE.md).
- Glisser sur téléphone : appui long. Pas de page « tier list complète ».
- Commits locaux, pas de push sans accord explicite (règle du plan d'étape 4, gardée).

- Ratio de la sélection : 75 % d'animes vus, 25 % non vus (2026-12-13), car Alex a vu 76 % des franchises du top 50 AniList.
- Naruto et One Piece : 15 OP chacun sur 500, dont 8 en vague 1 (2026-12-13). Naruto, Shippuden et Boruto forment une seule franchise.

- Lecteur (2026-12-13, demandé par Alexandre) : temps « écoulé / durée » affiché à côté de la barre, bouton plein écran sur l'écran du lecteur (double-clic aussi), filets de secours quand la vidéo ne se charge pas : autres fichiers AnimeThemes du même OP (`video.alternates`), puis clip YouTube intégré (`video.youtube`, lecteur IFrame en youtube-nocookie, choisi parmi les vidéos dont l'intégration est autorisée, vérifié par oEmbed), puis piste audio `a.animethemes.moe/<nom>.ogg` avec la couverture.
- Plein écran (2026-12-13, demandé par Alexandre) : contrôles par-dessus la vidéo (titre, barre et temps, Lecture/Pause, Passer, Intro/Extrait/Complet, volume, boutons de tiers pour classer sans sortir, Quitter), effacés après 2,5 s sans mouvement.
- Serveur vidéo `v.animethemes.moe` : pannes intermittentes (le 2026-12-13, 3 vidéos sur 12 répondaient puis tout est revenu). Gintama OP1 n'a qu'un seul fichier chez AnimeThemes.
- Compte GitHub : seul le jeton `gh` d'`alexandre-roura` (HTTPS) mène au bon compte. Les clés SSH du Mac s'authentifient toutes en `alexandre-roura-Vtr` : ne jamais pousser en SSH.

- PC serveur (2026-12-13) : le PC Windows d'Alexandre (DESKTOP-KNV16QC) sert les vidéos et l'app. Vidéos hors dépôt dans `D:/OpeningTierlist/media/<id>.webm`, en 1080p ; si AnimeThemes n'a pas de 1080p, version YouTube 1080p de même durée pour les openings récents, sinon le meilleur AnimeThemes (anciens : 720p ou moins acceptés). Durée attendue : version TV (~1 min 30), jamais une version longue.
- Miroir (2026-12-13, audit) : l'app servie par le PC vient de `D:/OpeningTierlist/app`, construite depuis `main` par `server/release.mjs`, jamais de l'arbre de travail. Réinstaller la tâche planifiée (démarrage du PC en S4U) demande un PowerShell administrateur : un agent reçoit « Accès refusé ». L'ancien superviseur ne tuait pas son serveur : arrêter les deux processus node (supervise.mjs et serve.mjs) avant de relancer.
- Accès extérieur : Tailscale Funnel (choisi par Alexandre plutôt que Cloudflare, faute de domaine), adresse fixe https://desktop-knv16qc.tailb4162d.ts.net (app sous /opening-tierlist/, vidéos sous /media/). Le PC ne se met plus en veille sur secteur.
- Dépôt passé en public le 2026-12-13 (accord d'Alexandre) pour GitHub Pages ; la version Pages lit d'abord les vidéos du PC (variable de dépôt MEDIA_BASE). Push sur main autorisé pour déployer, après lint, types, tests et e2e en local.
- Vague 1 (2026-12-13) : « vraiment les plus populaires » ; toutes les saisons d'une franchise sont comparées, les places d'une franchise vont aux OP les plus vus sur YouTube (max version anime / clip de l'artiste) ; un OP compte comme vu si une saison de sa franchise est vue ; versions doublées exclues ; 5 Gintama forcés.
- Écran Liste (tri, recherche, filtres, progression) demandé par Alexandre le 2026-12-13, même s'il montre des openings pas encore joués.
- Lecteur au doigt (2026-12-14, demandé par Alexandre) : comme YouTube, un toucher sur la vidéo affiche les contrôles sans mettre en pause (bouton central lecture/pause, plein écran), un toucher au centre quand ils sont là met en pause ou relance, un toucher sur un côté les cache, un double toucher sur un côté recule ou avance de 5 s (chaque toucher de plus ajoute 5 s). La souris garde clic = pause et double-clic = plein écran. Les contrôles juste apparus ignorent les touchers pendant 0,4 s (pas de classement par accident en plein écran).
- 2026-12-14 : le toast se ferme d'un glissement sur le côté (au-delà de 60 px) ; plein écran sobre : lecture/pause, passer/retour et quitter en icônes, sans cadres, aucune fonction retirée.

- Plus de vagues (2026-12-19, Alexandre) : « les vagues c'était pour le développement, il n'y a pas besoin de vague dans la vraie app ». Un seul catalogue de 500, construit d'un coup (vague 1 du pipeline), aucune trace dans l'app. Rien n'avait été classé : le gel de l'ancienne vague 1 est levé.
- Retouches du 2026-12-19 (Alexandre, dans `curation.yaml`) : Pokémon réduit au générique français de 1999, Dragon Ball Super OP1 et OP2 à la place du film Beerus, JoJo OP1, Golden Wind OP2 et Steel Ball Run OP1 ajoutés, Mushoku Tensei réduit aux deux OP de la saison 2, un seul Angel Beats!.
- La popularité de l'opening prime sur celle de l'anime (Alexandre, 2026-12-20) : les vieux classiques (GTO, City Hunter, Berserk…) sont voulus même s'ils ont peu de membres sur MAL. Une saison que ni lui ni l'ami n'ont vue n'entre que si son opening est très connu (`unseenSeasonMinViews`). Radiant et Bungou Stray Dogs sortent en entier, Slime garde la saison 1, aucun Naruto ne sort (17), Yu-Gi-Oh! en générique français, aucun opening d'un anime vu par l'ami ne sort pour faire de la place.
- 500 n'est pas une contrainte stricte (Alexandre, 2026-12-20) : 11 openings sortis sont remis sans rien sortir, total 511.
- `seenShare` est passé de 0,75 à 0,65 (2026-12-20, mon choix, signalé à Alexandre) : les classiques sont surtout des animes non vus.
- Choix par défaut, pas confirmés par Alexandre (2026-12-19) : au moins 40 openings sur 150 connus de l'ami (133 sur 500), openings de films gardés.
- Touches du son (2026-12-19, idée 5 demandée par Alexandre) : `M` coupe le son ; le signet, qui avait `M`, passe à `Maj+M`. `J` et `L` sont au lecteur, jamais à un tier.

## Constats techniques

- Sélection élargie (2026-12-20) : `popularOpeningAnime` ajoute aux 600 animes d'AniList les openings les plus mis en playlist chez AnimeThemes (`--theme-pool`), ce qui ramène les vieux classiques ; un opening `nsfw` garde sa version sans nudité quand elle existe ; un fichier partagé par deux animes revient au plus ancien (Guren no Yumiya était compté sur un OVA).
- Vues YouTube (2026-12-20) : un titre court ou banal (« RED », « Nero », « sign ») tombe sur une autre chanson. En dessous de 4 caractères il faut aussi l'anime ou l'artiste ; au-delà, relire les vues des entrants non forcés et écarter les fausses dans `exclude`. À l'inverse, des classiques restent sous-mesurés (Toradora, Code Geass R2) : `force`.
- À 511, `--reset-wave` échangerait encore 4 openings non forcés (essai à blanc du 2026-12-20) : pour ajouter des openings sans rien sortir, les mettre dans `force` et relancer sans `--reset-wave`, avec `--size` = nouveau total.
- Le service worker refuse un fichier de plus de 2 Mio : le catalogue est construit à part du code (`codeSplitting` dans `app/vite.config.ts`). `app/test/pwa-dist.test.ts` casse si la limite est dépassée (2026-12-20).
- E2E sur le PC : avec tous les navigateurs en parallèle, des pages dépassent 30 s au chargement ; `npx playwright test --workers=4` passe.
- `--reset-wave` donne une petite avance (0,03) aux openings déjà dans la liste : sans elle, chaque reconstruction en échange des dizaines pour rien.
- Les openings forcés (`force`) comptent dans le plafond de leur franchise et peuvent en chasser les plus vus : monter `caps` en même temps (JoJo 9, Dragon Ball 7).
- Un opening écrit à la main peut n'exister en 1080p qu'en H.264 (Pokémon français) : `server/youtube.mjs` le réencode en VP9. Ne pas lancer les tests de l'app pendant des téléchargements : vitest perd des fichiers de test faute de processus (« Failed to start forks worker »).
- AnimeThemes a des noms de fichier avec « & » (`JojoNoKimyouNaBoukenS7Stage2&3-OP1`) : l'id écrit « And ».

- Liste MAL : `https://myanimelist.net/animelist/<pseudo>/load.json?status=7&offset=N` répond sans clé, 300 entrées par page. Statuts : 1 en cours, 2 terminé, 3 en pause, 4 abandonné, 6 prévu. « Vu » = 1, 2, 3, 4. (2026-12-13 : 291 entrées pour yokhinta.)
- Jikan (`api.jikan.moe`) ne répondait pas le 2026-12-13 ; son endpoint de liste utilisateur n'est de toute façon plus fiable. Il sert seulement de repli.
- `api.animethemes.moe` renvoyait 503 (panne côté serveur) le 2026-12-13 vers 14 h 40 UTC. Le pipeline a un cache disque et des reprises.
- `v.animethemes.moe` répond 403 à un `curl -I` simple ; ça marche dans un navigateur. Ne pas contourner avec un faux user-agent.
- AniList GraphQL (`graphql.anilist.co`) répond sans clé, limite d'environ 30 requêtes par minute en mode dégradé.
- Pas de clé YouTube Data API dans l'environnement. Les vues YouTube passent par `yt-dlp` (recherche `ytsearch`) (voir plus bas).
- `ffmpeg` est installé (`/usr/local/bin/ffmpeg`).
- `yt-dlp` vient de `uv tool install "yt-dlp[default]"` (sans `[default]`, erreur de certificat SSL). `brew install yt-dlp` compile cmake depuis les sources sur ce Mac : à éviter.
- `ffprobe` lit `v.animethemes.moe` avec un user-agent honnête (`opening-tierlist-pipeline/0.1`) : durée et vignettes OK.
- Les moments forts des 6 openings des maquettes sont dans `pipeline/curation.yaml` (choisis à la main pour les maquettes).
- API GraphQL d'AnimeThemes (`graphql.animethemes.moe`, `findAnimeByExternalSite(site: ANILIST, id: [...])`) : marchait pendant la panne de l'API REST, et donne `tracksCount` (nombre de playlists) par entrée.
- Le ffmpeg local n'a pas l'encodeur libwebp : les vignettes passent par un PNG puis `cwebp` (installé dans /usr/local/bin).
- Membres MAL : API officielle v2 si `MAL_CLIENT_ID` est défini (Client ID gratuit sur myanimelist.net/apiconfig), sinon Jikan, sinon les chiffres de la liste MAL.
- Le serveur audio `a.animethemes.moe` marchait pendant la panne du serveur vidéo (2026-12-13).
- yt-dlp 2026.12.06 : `ytsearchN:` renvoie 0 résultat ; passer par l'URL https://www.youtube.com/results?search_query=… (2026-12-13).
- Windows : Git Bash convertit `/media/` en chemin Windows dans les variables d'environnement ; préfixer par `MSYS_NO_PATHCONV=1`. Le dépôt doit être en fins de ligne LF (`core.autocrlf false` en config locale), sinon Biome signale tous les fichiers.
- dnd-kit remesure le nœud actif à chaque changement du DOM : une tuile glissée en `display: none` envoyait le fantôme en haut à gauche ; la mesure garde le rect de départ d'une tuile masquée.
- Webm d'AnimeThemes : index (Cues) en fin de fichier et images clés jusqu'à ~10 s d'écart ; démarrer un extrait à 45 s coûte 3 requêtes Range successives, d'où ~0,5 s de noir à distance (2026-12-13). Masqué par le fondu, le poster et le préchargement du suivant.
- Préchargement (mesuré le 2026-12-19, vrais fichiers du miroir) : une `<video>` détachée qui lit loin devant fait oublier à Chrome l'image clé d'avant l'extrait, que le lecteur retélécharge (jusqu'à 1,4 s au lieu de 0,6). D'où `preload = "metadata"` dès `seeked`, et un départ seulement quand la vidéo en cours a de l'avance. `page.route` de Playwright coupe le cache HTTP : mesurer avec un vrai serveur.
- `v.animethemes.moe` répond 503 après ~6 requêtes rapprochées, puis en accepte ~8 par minute (mesuré le 2026-12-20) ; un opening en coûte 3. Donc pas de préchargement depuis AnimeThemes, seulement depuis le miroir. Sans miroir, classer plus vite qu'un opening toutes les ~20 s fait passer au clip YouTube.
- YouTube pour le miroir 1080p : les choix automatiques se trompent (version anglaise, sous-titres incrustés, clip de l'artiste, autre numéro d'OP, autre série du même nom) ; toujours relire l'essai `--dry` avant le vrai téléchargement (2026-12-13).
- Notation par critères (2026-12-13) : demandée par Alexandre comme simple indication pour départager les deux joueurs ; la pulsation du tier suggéré ne classe jamais, seul le bouton « Classer en … » le fait. Échelle 1–5 et égalité vers le meilleur tier : proposés, en attente de sa confirmation.
- Idées de `docs/audits/2026-12-13-idees.md` : Alexandre n'en a validé aucune (2026-12-13).
- Playlist YouTube Music des S/A : validée par Alexandre le 2026-12-14. Faite côté navigateur (Google Identity Services, pas de serveur) ; ajoute le clip `video.youtube` du catalogue ; ne retire jamais une chanson hors catalogue. Projet Google Cloud en mode Test, créé par Alexandre (`docs/youtube-music.md`). ID client créé par Alexandre le 2026-12-14 (origines : Pages, Tailscale, localhost:5182).
- YouTube Music v2 (2026-12-14, Alexandre) : la v1 était « trop vite faite ». Il veut ajouter depuis le lecteur à n'importe laquelle de ses playlists (popup), des signets ajoutables en lot, jamais de doublon dans la playlist choisie, et pour chaque opening la version 1 min 30 ou complète. Boutons du lecteur : icônes sur la vidéo en haut à droite (maquette 6A ; il a rejeté une ligne de boutons sous le lecteur).
- Chanson complète (2026-12-15) : AnimeThemes n'a pas d'artiste pour 49 openings ; chercher le titre seul ramenait des homonymes (*NSYNC, Coldplay). `full-song.ts` exige l'artiste, ou l'anime s'il est inconnu ; refus à la relecture dans `REJECTED`. Relire tous les choix après chaque `youtube-full`.
- Vague 2 (2026-12-14, Alexandre : « go pour la vague 2 », la liste de l'ami viendra ensuite) : 150 OP, 500 visés en 3 vagues (200, 150, 150). Plafonds par franchise cumulés sur les vagues ; Naruto et One Piece 12 cumulés en vague 2, 15 en vague 3.
- AnimeThemes ne renvoie pas toujours les mêmes fichiers (2026-12-14 : `MobPsycho100-OP1-BD1080` absent de la réponse) : `server/plan.mjs` garde le fichier déjà téléchargé d'un opening.
- AnimeThemes numérote parfois comme OP une scène d'épisode : `GuiltyCrown-OP1` (« Euterpe », 236 s) exclu. Les doublons de chanson (OP1 / OP1-TV, S1 / S2, Pokémon OP1 / OP4) sont écartés par le pipeline.
- `server/youtube.mjs` : depuis le 2026-12-20, le vrai passage télécharge exactement ce que l'essai `--dry` a choisi (candidats gardés dans `youtube-choices.json` ; effacer l'entrée pour refaire la recherche). L'essai prend souvent l'opening 1 de la saison 1 pour une saison suivante : relire chaque ligne. Refus à repasser en `--skip=` : Ajin-OP1, Bleach-OP1, FairyTail2014-OP2, FairyTail2014-OP7, JibakuShounenHanakoKun-OP1, KamiNoTouS2-OP1, MagiKingdomOfMagic-OP1, SpyXFamilyS2-OP1, WindBreakerS2-OP1, AoNoExorcistS5-OP1, BokuyabaS2-OP1, BungouStrayDogsS4-OP1, Danganronpa3ZetsubouHen-OP1, GoblinSlayerS2-OP1, Kingdom-OP1, OnePunchManS3-OP1 (les choix `done` de `youtube-choices.json` ne sont plus refaits). Vidéos écartées gardées dans `D:/OpeningTierlist/hors-catalogue/`.
- Le ffmpeg du PC Windows a libwebp (pas de cwebp) : les vignettes du miroir sont encodées directement en webp.
- Journal des actions (2026-12-19) : `app/src/domain/journal.ts` (règles de fusion) et `app/src/db/journal.ts`, seul à écrire dans la table. Une action annulée et son annulation s'effacent l'une l'autre, pour qu'une annulation n'écrase jamais ce que l'autre appareil a fait. « Tout effacer » vide le journal, son « Annuler » le remet. Changer de tier date le classement ; réordonner dans un tier, ou la suppression d'un tier, garde la date.
- Fusion de sauvegardes (2026-12-19) : `mergeBackup` (`app/src/domain/merge.ts`, règles en tête de fonction) est la seule règle, pour l'import comme pour une synchro ; `mergeWithBackup` (`app/src/db/merge.ts`) l'écrit. Une nouvelle table de la base doit y recevoir sa règle, sinon la fusion garde seulement les lignes locales. La fusion vide l'historique d'annulation.
- Synchro par QR code (2026-12-19) : tout est dans le fragment de `/recevoir#…` (`app/src/share/code.ts`, version du format en premier octet ; tout changement de format l'incrémente). Un id d'action du journal est sa date en base 36 et 2 caractères au hasard : c'est ce qui le rend court à envoyer. Notes, moments forts et réglages ne sont pas envoyés ; une nouvelle table ne l'est pas non plus sans l'ajouter ici. Chaque adresse (Pages, Tailscale) a sa propre base, et sur iPhone l'app installée a la sienne, à part de Safari.
- Rétablir (2026-12-19) : la pile est la ligne `redo` de la table `meta` (`app/src/db/redo.ts`), jamais dans le fichier exporté. `pushHistory` la vide : toute nouvelle action annulable doit passer par elle. Ajouter, renommer, recolorer ou réordonner un tier ne la vide pas.
- Écran de reprise (2026-12-19) : une nouvelle soirée commence après 3 h sans action (`app/src/domain/evening.ts`). Le repère « la partie est lancée » est dans `localStorage`, hors sauvegarde. Arriver sur `/partie` avec un état de navigation, ou après `markEvening()`, évite l'écran.
- IndexedDB en quittant la page (2026-12-19) : un `put` Dexie lancé dans `pagehide` est perdu presque à chaque fois (39 sur 40 en Chromium, rechargement ou autre adresse). `saveSettingNow` ouvre, remplit et valide (`commit()`) la transaction d'un coup : 0 perte sur 60.
- `showSaveFilePicker` (Chrome, Edge) vide le fichier existant choisi avant de rendre la main : pour reprendre une sauvegarde sans la perdre, passer par `showOpenFilePicker` (2026-12-19). La sauvegarde automatique (`app/src/autosave/`) suit `exportBackup()` : une table ajoutée à l'export est sauvegardée sans rien changer ; sa base `opening-tierlist-autosave` garde le handle, jamais exporté.
- Duels d'un tier : avancement dans `meta`, ligne `duel:<tier>` (pas de changement de version Dexie) ; champ facultatif `duels` de l'export.
- Notation « radar » (2026-12-19, maquettes validées par Alexandre : https://claude.ai/artifact/EbKCV4QTB2qpGpqcqKZb7p) : note cachée tant que les cinq critères ne sont pas notés, révélation animée, trois mises en page (carte au centre sur ordinateur, panneau de verre en plein écran, une question à la fois sur téléphone). Noms courts des critères seulement dans la notation ; l'intro et la page Critères gardent les longs.
- Windows ne distingue pas `Radar.tsx` de `radar.ts` à l'import (`./Radar` prend `radar.ts`) : jamais deux fichiers du même nom à la casse près.
- Animations (`Element.animate`) : ce qui sort doit garder sa dernière image jusqu'à son retrait par React (`gone` dans `app/src/rating/motion.tsx`), sinon il réapparaît une image. Pour simuler un balayage dans Playwright : `Input.synthesizeScrollGesture` ; avec des `dispatchTouchEvent` bruts, l'appui suivant est perdu.
- CSS : ne jamais mettre `transform` et `translate`/`scale`/`rotate` dans la même règle. La compression à la construction jette les seconds : juste en développement, faux une fois construit (curseur de lecture décalé, 2026-12-20). Gardé par `app/test/css-transform.test.ts`.
- Thème sombre, animations, constellation de l'accueil (2026-12-20) : validés par Alexandre sur version d'essai, décrits dans `DESIGN.md`. Refusés sur l'accueil : barre d'avancée, vignettes carrées éparses ou flottantes, top 1 en vedette, opening du jour. Une bulle par anime, pas par opening.
- Voix VOICEVOX : chaque personnage a ses propres conditions (`docs/voix.md`) ; deux voix essayées ont été écartées pour cela.
- `scrollbar-gutter: stable` sur `html` : dans les tests, mesurer la page avec `document.documentElement.offsetWidth`, pas la fenêtre. Playwright cache les barres de défilement ; pour les voir, `ignoreDefaultArgs: ["--hide-scrollbars"]`.
