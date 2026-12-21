import type { Grant } from "./auth";

/**
 * Un compte Google connecté, gardé dans le navigateur (localStorage, jamais dans la sauvegarde) : la connexion survit
 * au rechargement. `id` : la chaîne YouTube du compte.
 */
export type Account = {
  id: string;
  title: string;
  email: string | null;
  grant: Grant | null;
};

const ACCOUNTS = "opening-tierlist.yt.accounts";
const LAST = "opening-tierlist.yt.last";

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isAccount(a: unknown): a is Account {
  const v = a as Account;
  return !!v && typeof v.id === "string" && typeof v.title === "string";
}

export function loadAccounts(): Account[] {
  try {
    const raw = JSON.parse(storage()?.getItem(ACCOUNTS) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter(isAccount).map((a) => ({
      id: a.id,
      title: a.title,
      email: typeof a.email === "string" ? a.email : null,
      grant:
        a.grant && typeof a.grant.token === "string" && typeof a.grant.until === "number" ? a.grant : null,
    }));
  } catch {
    return [];
  }
}

export function saveAccounts(accounts: readonly Account[]): void {
  storage()?.setItem(ACCOUNTS, JSON.stringify(accounts));
}

/** Le jeton du compte s'il est encore valide. */
export function validToken(account: Account | undefined, now = Date.now()): string | null {
  return account?.grant && account.grant.until > now ? account.grant.token : null;
}

/** Ajoute le compte, ou le met à jour (même chaîne), à sa place. */
export function upsert(accounts: readonly Account[], account: Account): Account[] {
  return accounts.some((a) => a.id === account.id)
    ? accounts.map((a) => (a.id === account.id ? account : a))
    : [...accounts, account];
}

/** Ce que la popup a utilisé la dernière fois : le compte, et par compte les playlists cochées. */
export type Last = { account?: string; playlists?: Record<string, string[]> };

export function loadLast(): Last {
  try {
    const v = JSON.parse(storage()?.getItem(LAST) ?? "{}") as Last;
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function saveLast(patch: Last): void {
  const last = loadLast();
  storage()?.setItem(
    LAST,
    JSON.stringify({ ...last, ...patch, playlists: { ...last.playlists, ...patch.playlists } }),
  );
}
