import { create } from "zustand";
import { isQuota, type Playlist, type YouTubeClient, YouTubeError, youtubeClient } from "./api";
import { AuthError, cachedToken, dropToken, getToken, signOut } from "./auth";
import { spendQuota } from "./store";

type Session = {
  /** Nom de la chaîne du compte connecté ; null tant que Google n'est pas connecté. */
  account: string | null;
  /** Playlists du compte, lues à la connexion (et après une création). */
  playlists: Playlist[] | null;
  setAccount(account: string | null): void;
  setPlaylists(playlists: Playlist[] | null): void;
};

export const useYtSession = create<Session>((set) => ({
  account: null,
  playlists: null,
  setAccount: (account) => set({ account }),
  setPlaylists: (playlists) => set({ playlists }),
}));

const count = (units: number) => void spendQuota(units).catch(console.error);

/** Un client YouTube : le jeton en mémoire, sinon la fenêtre Google (à appeler depuis un clic). */
export async function connect(): Promise<YouTubeClient> {
  const yt = youtubeClient(await getToken(), fetch, count);
  const s = useYtSession.getState();
  if (!s.account) s.setAccount((await yt.channelTitle()) ?? "Compte Google");
  return yt;
}

/** Le client seulement si Google est déjà connecté (synchro automatique : jamais de fenêtre). */
export function silentClient(): YouTubeClient | null {
  const token = cachedToken();
  return token ? youtubeClient(token, fetch, count) : null;
}

export async function refreshPlaylists(yt: YouTubeClient): Promise<Playlist[]> {
  const list = await yt.myPlaylists();
  useYtSession.getState().setPlaylists(list);
  return list;
}

export async function disconnect(): Promise<void> {
  await signOut();
  useYtSession.setState({ account: null, playlists: null });
}

/** Le message d'une erreur YouTube ou Google, pour le toast. */
export function errorText(e: unknown): string {
  if (e instanceof AuthError) return "Connexion Google annulée";
  if (isQuota(e)) return "Quota YouTube du jour atteint, reprendre demain";
  if (e instanceof YouTubeError && e.status === 401) {
    dropToken();
    useYtSession.setState({ account: null });
    return "Connexion Google expirée, recommencer";
  }
  return "Échec de YouTube Music";
}
