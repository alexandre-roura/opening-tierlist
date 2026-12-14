/** Google Identity Services, token model: a short-lived access token from a Google popup, no server, no secret. */
type TokenResponse = { access_token?: string; error?: string };
type TokenClient = { requestAccessToken(overrides?: { prompt?: string }): void };
type Gis = {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string;
        scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type?: string }) => void;
      }): TokenClient;
    };
  };
};

declare global {
  interface Window {
    google?: Gis;
  }
}

const GIS_SRC = "https://accounts.google.com/gsi/client";
/** Adds to and removes from the user's playlists; nothing else of the account. */
export const SCOPE = "https://www.googleapis.com/auth/youtube";

/**
 * OAuth client (« Application Web ») of Alexandre's Google Cloud project. Not a secret: it only works from the
 * origins listed in that project. `VITE_GOOGLE_CLIENT_ID` overrides it; empty = the feature is hidden.
 */
const DEFAULT_CLIENT_ID = "209641359290-99847dsa71l4a3dkuko7v4fm6bnetfua.apps.googleusercontent.com";
export const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID || DEFAULT_CLIENT_ID;

export class AuthError extends Error {}

let script: Promise<Gis> | null = null;

/** Charge le script Google à l'avance : la fenêtre de connexion s'ouvre alors dans le clic (pas bloquée). */
export function preloadGis(): void {
  if (CLIENT_ID) loadGis().catch(() => {});
}

function loadGis(): Promise<Gis> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google);
  script ??= new Promise<Gis>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = GIS_SRC;
    el.async = true;
    el.onload = () => (window.google ? resolve(window.google) : reject(new AuthError("gis")));
    el.onerror = () => {
      el.remove();
      script = null;
      reject(new AuthError("gis"));
    };
    document.head.append(el);
  });
  return script;
}

let cached: { token: string; until: number } | null = null;

/** An access token, from memory while it is valid, else from the Google popup (must follow a click). */
export async function getToken(clientId = CLIENT_ID): Promise<string> {
  if (cached && cached.until > Date.now()) return cached.token;
  const gis = await loadGis();
  return new Promise<string>((resolve, reject) => {
    const client = gis.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (!r.access_token) return reject(new AuthError(r.error ?? "denied"));
        // Google's tokens last an hour; kept a little less.
        cached = { token: r.access_token, until: Date.now() + 50 * 60_000 };
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new AuthError(e.type ?? "popup")),
    });
    client.requestAccessToken();
  });
}

/** The token if one is still valid, without any popup (automatic sync). */
export function cachedToken(): string | null {
  return cached && cached.until > Date.now() ? cached.token : null;
}

/** Forgets the token (rejected by YouTube: expired or revoked). */
export function dropToken(): void {
  cached = null;
}

/** « Se déconnecter de Google » : the token is revoked at Google, then forgotten. */
export async function signOut(): Promise<void> {
  const token = cached?.token;
  cached = null;
  if (!token) return;
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
    method: "POST",
  }).catch(() => {});
}
