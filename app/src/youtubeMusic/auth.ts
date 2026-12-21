/** Google Identity Services, token model: a short-lived access token from a Google popup, no server, no secret. */
type TokenResponse = { access_token?: string; expires_in?: number | string; error?: string };
type TokenClient = { requestAccessToken(overrides?: { prompt?: string }): void };
type Gis = {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string;
        scope: string;
        login_hint?: string;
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
/** Plus l'e-mail du compte : la reconnexion le choisit d'office, sans fenêtre de choix. */
const SCOPES = `${SCOPE} https://www.googleapis.com/auth/userinfo.email`;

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

/** Un jeton Google et sa fin de validité (ms). */
export type Grant = { token: string; until: number };

/** Google's tokens last an hour (`expires_in`); kept five minutes less. */
const MARGIN_MS = 5 * 60_000;

/**
 * Un jeton d'accès par la fenêtre Google (à appeler depuis un clic). `hint` (l'e-mail d'un compte déjà connecté) le
 * choisit d'office : Google referme alors la fenêtre seul. `choose` montre le choix du compte (ajouter un compte).
 */
export async function requestToken(
  opts: { hint?: string; choose?: boolean } = {},
  clientId = CLIENT_ID,
): Promise<Grant> {
  const gis = await loadGis();
  return new Promise<Grant>((resolve, reject) => {
    const client = gis.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES,
      ...(opts.hint ? { login_hint: opts.hint } : {}),
      callback: (r) => {
        if (!r.access_token) return reject(new AuthError(r.error ?? "denied"));
        const seconds = Number(r.expires_in) || 3600;
        resolve({ token: r.access_token, until: Date.now() + seconds * 1000 - MARGIN_MS });
      },
      error_callback: (e) => reject(new AuthError(e.type ?? "popup")),
    });
    client.requestAccessToken({ prompt: opts.choose ? "select_account" : "" });
  });
}

/** L'e-mail du compte Google du jeton (sert à le reconnaître à la reconnexion) ; null si Google ne le donne pas. */
export async function fetchEmail(token: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  const res = await fetchFn("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => null);
  if (!res?.ok) return null;
  const json = (await res.json().catch(() => null)) as { email?: string } | null;
  return json?.email ?? null;
}

/** « Se déconnecter » : le jeton est révoqué chez Google. */
export async function revoke(token: string): Promise<void> {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
    method: "POST",
  }).catch(() => {});
}
