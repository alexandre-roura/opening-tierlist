# YouTube Music

Tout se passe dans le navigateur : Google Identity Services (modèle « token »), jeton d'une heure gardé en mémoire, portée `https://www.googleapis.com/auth/youtube`. Pas de serveur, pas de secret. Code : `app/src/youtubeMusic/`.

## Ce que fait l'app (v2, maquettes validées le 2026-12-14)

- **Page « Musique »** (`/youtube-music`, aussi depuis Paramètres) : état de la playlist, tiers envoyés (S et A par défaut), une playlist ou une par tier, version ajoutée (1 min 30 ou complète), ordre (celui de la tier list ou date d'ajout), synchro après chaque classement, retrait de ceux qui descendent, aperçu, quota du jour, historique, signets.
- **Synchroniser** : aperçu des ajouts, retraits et déplacements (cases à décocher, version par titre, lien YouTube à coller pour un opening sans vidéo), puis progression (« Arrêter ») et bilan.
- **Lecteur** : en haut à droite de la vidéo, Signet (touches Maj+M) et Ajouter à une playlist (touche P). La popup liste toutes les playlists du compte ; celles qui ont déjà l'opening (dans une version ou l'autre) portent « Déjà dedans » et peuvent le recevoir une deuxième fois, après confirmation ; « Nouvelle playlist ». La flèche d'une playlist montre ses titres à la place de la liste (50 à la fois, une lecture chacune) ; Retour ou Échap revient à la liste, cases gardées. Hauteur : 36rem au plus. « Ajouter » passe à « Ajout… » pendant l'envoi, puis à « Ajouté » avec la coche (0.9 s) ; la fenêtre se ferme et le toast le redit, avec « Annuler ». Une erreur s'affiche dans la fenêtre, qui reste ouverte.
- **Signets** : dans la page Musique, à cocher et ajouter d'un coup à une playlist choisie, sans doublon.
- **Liste** : icônes Signet et Playlist, filtre « Musique ».
- **Synchro auto** : 8 s après le dernier classement, seulement si Google est déjà connecté (jeton valide), sans fenêtre ni toast.

## Règles

- Un opening n'est jamais ajouté deux fois à une playlist, quelle que soit la version déjà présente.
- Seules les vidéos du catalogue sont retirées ou déplacées : une chanson ajoutée à la main reste, après les openings.
- 1 min 30 = le clip de l'anime (`video.youtube`). Complète = `video.youtubeFull`, trouvé par `cd pipeline && npm run youtube-full` (yt-dlp, sans quota, cache `.cache/yt-full/`) ; à relancer après chaque nouvelle vague. Sans version complète, la version 1 min 30 est prise.
- Quota gratuit : 10 000 unités par jour (remis à zéro à minuit, heure du Pacifique) ; une écriture (ajout, retrait, déplacement) coûte 50, une lecture 1. Le compteur de la page est une estimation locale.
- Données locales (table `settings`, donc dans la sauvegarde) : `ytOptions`, `ytPlaylists`, `ytTracks` (version ou vidéo collée par opening), `bookmarks`, `ytHistory`, `ytQuota`, `ytSynced`.

## Identifiant Google (fait le 2026-12-14)

Projet Google Cloud d'Alexandre, YouTube Data API v3 activée, écran de consentement en mode Test (son compte en utilisateur test), client OAuth « Application Web » avec les origines `https://alexandre-roura.github.io`, `https://desktop-knv16qc.tailb4162d.ts.net` et `http://localhost:5182`. L'ID client est dans `DEFAULT_CLIENT_ID` (`app/src/youtubeMusic/auth.ts`). Une nouvelle origine (autre port, autre domaine) doit être ajoutée dans ce client, sinon Google refuse la connexion.
