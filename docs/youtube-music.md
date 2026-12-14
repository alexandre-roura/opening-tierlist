# Playlist YouTube Music des openings S et A

Dans Paramètres, section « YouTube Music » : « Synchroniser » remplit une playlist privée « Openings S/A » sur le compte Google choisi avec les openings des deux premiers tiers (S puis A), et retire ceux qui en sont sortis. Une chanson ajoutée à la main n'est jamais retirée. « Ouvrir » ouvre la playlist dans YouTube Music.

- Tout se passe dans le navigateur : Google Identity Services (modèle « token »), jeton d'une heure gardé en mémoire, portée `https://www.googleapis.com/auth/youtube`. Pas de serveur, pas de secret.
- La vidéo ajoutée est le clip YouTube du catalogue (`video.youtube`). Un opening sans clip est compté dans le message, pas ajouté.
- Quota gratuit : 10 000 unités par jour ; un ajout ou un retrait coûte 50, soit environ 200 changements par jour. Si le quota tombe, relancer le lendemain : ce qui est fait reste fait.
- La section n'apparaît que si un identifiant client est connu : `DEFAULT_CLIENT_ID` dans `app/src/youtubeMusic/auth.ts`, ou `VITE_GOOGLE_CLIENT_ID` au build.

## Créer l'identifiant (une seule fois, par Alexandre)

1. Aller sur https://console.cloud.google.com/ avec le compte Google de la playlist, créer un projet « Opening Tierlist ».
2. « API et services » > « Bibliothèque » : chercher « YouTube Data API v3 », cliquer « Activer ».
3. « Google Auth Platform » (ou « Écran de consentement OAuth ») : nom de l'app « Opening Tierlist », e-mail d'assistance = le sien, audience « Externe ». Dans « Audience », laisser en mode « Test » et ajouter son adresse Gmail dans « Utilisateurs test ».
4. « Clients » > « Créer un client » : type « Application Web ». Origines JavaScript autorisées :
   - `https://alexandre-roura.github.io`
   - `https://desktop-knv16qc.tailb4162d.ts.net`
   - `http://localhost:5182`
   (pas d'URI de redirection).
5. Copier l'« ID client » (se termine par `.apps.googleusercontent.com`) et le donner à Claude : il va dans `DEFAULT_CLIENT_ID`. Ce n'est pas un secret.

Au premier « Synchroniser », Google affiche « Google n'a pas validé cette application » (normal en mode Test) : « Continuer ».
