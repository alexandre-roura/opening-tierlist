import { create } from "zustand";
import { type Account, loadAccounts, saveAccounts, upsert, validToken } from "./accounts";
import { isQuota, type Playlist, type YouTubeClient, YouTubeError, youtubeClient } from "./api";
import { AuthError, fetchEmail, type Grant, requestToken, revoke } from "./auth";
import { spendQuota } from "./store";

/** Un client YouTube et le compte auquel il parle. */
export type AccountClient = YouTubeClient & { account: string };

type Session = {
  /** Comptes Google connectés, dans l'ordre d'ajout (gardés au rechargement). */
  accounts: Account[];
  /** Playlists de chaque compte, lues à la connexion (et après une création). */
  playlists: Record<string, Playlist[]>;
  setPlaylists(account: string, playlists: Playlist[]): void;
};

export const useYtSession = create<Session>((set) => ({
  accounts: loadAccounts(),
  playlists: {},
  setPlaylists: (account, playlists) => set((s) => ({ playlists: { ...s.playlists, [account]: playlists } })),
}));

function setAccounts(accounts: Account[]): void {
  saveAccounts(accounts);
  useYtSession.setState({ accounts });
}

/** Le jeton refusé par YouTube (expiré ou révoqué) est oublié : le prochain clic reconnecte. */
function expire(id: string): void {
  const accounts = useYtSession.getState().accounts;
  setAccounts(accounts.map((a) => (a.id === id ? { ...a, grant: null } : a)));
}

const count = (units: number) => void spendQuota(units).catch(console.error);

function clientFor(account: string, token: string): AccountClient {
  const guarded: typeof fetch = async (input, init) => {
    const res = await fetch(input, init);
    if (res.status === 401) expire(account);
    return res;
  };
  return Object.assign(youtubeClient(token, guarded, count), { account });
}

/** Le compte du jeton : sa chaîne YouTube, son e-mail (pour le reconnaître à la reconnexion). */
async function identify(grant: Grant, known?: Account): Promise<AccountClient> {
  const probe = youtubeClient(grant.token, fetch, count);
  const [channel, email] = await Promise.all([probe.myChannel(), fetchEmail(grant.token)]);
  const id = channel?.id ?? email ?? known?.id ?? "google";
  const account: Account = {
    id,
    title: channel?.title ?? email ?? "Compte Google",
    email: email ?? (known?.id === id ? known.email : null),
    grant,
  };
  setAccounts(upsert(useYtSession.getState().accounts, account));
  return clientFor(id, grant.token);
}

/** Connecte un compte de plus : Google montre le choix du compte (à appeler depuis un clic). */
export async function addAccount(): Promise<AccountClient> {
  return identify(await requestToken({ choose: true }));
}

/**
 * Un client pour ce compte (sinon le premier) : son jeton s'il est encore valide, sinon la fenêtre Google, qui le
 * choisit d'office et se referme seule. Sans compte, le choix du compte. À appeler depuis un clic.
 */
export async function connect(accountId?: string): Promise<AccountClient> {
  const accounts = useYtSession.getState().accounts;
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  if (!account) return addAccount();
  const token = validToken(account);
  if (token) return clientFor(account.id, token);
  return identify(await requestToken({ hint: account.email ?? undefined }), account);
}

/** Le client seulement si le compte a encore un jeton valide (synchro automatique : jamais de fenêtre). */
export function silentClient(accountId?: string): AccountClient | null {
  const accounts = useYtSession.getState().accounts;
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const token = validToken(account);
  return account && token ? clientFor(account.id, token) : null;
}

/** Le compte de la synchro : celui choisi s'il est encore connecté, sinon le premier. */
export function syncAccount(accounts: readonly Account[], chosen: string | undefined): Account | undefined {
  return accounts.find((a) => a.id === chosen) ?? accounts[0];
}

export async function refreshPlaylists(yt: AccountClient): Promise<Playlist[]> {
  const list = await yt.myPlaylists();
  useYtSession.getState().setPlaylists(yt.account, list);
  return list;
}

/** Déconnecte un compte : son jeton est révoqué chez Google, le compte oublié. */
export async function disconnect(accountId: string): Promise<void> {
  const { accounts, playlists } = useYtSession.getState();
  const token = accounts.find((a) => a.id === accountId)?.grant?.token;
  const rest = { ...playlists };
  delete rest[accountId];
  setAccounts(accounts.filter((a) => a.id !== accountId));
  useYtSession.setState({ playlists: rest });
  if (token) await revoke(token);
}

/** Le message d'une erreur YouTube ou Google, pour le toast. */
export function errorText(e: unknown): string {
  if (e instanceof AuthError) return "Connexion Google annulée";
  if (isQuota(e)) return "Quota YouTube du jour atteint, reprendre demain";
  if (e instanceof YouTubeError && e.status === 401) return "Connexion Google expirée, recommencer";
  return "Échec de YouTube Music";
}
