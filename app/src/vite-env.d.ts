/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** Miroir local des vidéos : `/media/` quand l'app est servie par le PC, ou l'URL publique du PC. */
  readonly VITE_MEDIA_BASE?: string;
  /** Client OAuth Google (type « Application Web ») pour la playlist YouTube Music ; vide = fonction masquée. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}
