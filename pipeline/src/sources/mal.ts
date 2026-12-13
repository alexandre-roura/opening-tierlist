import { type Http, RateLimiter } from "../http.ts";

const malLimiter = new RateLimiter(30);
const jikanLimiter = new RateLimiter(50);

export type MalListEntry = { malId: number; title: string; status: number; members?: number };

/** Statuts MAL comptés comme « vu » : en cours, terminé, en pause, abandonné (pas « prévu »). */
export const SEEN_STATUSES = new Set([1, 2, 3, 4]);

type LoadJsonItem = { anime_id: number; anime_title: string; status: number; anime_total_members?: number };
type JikanListPage = {
  data: Array<{ anime: { mal_id: number; title: string }; watching_status: number }>;
  pagination?: { has_next_page: boolean };
};

/** Liste MAL publique d'un pseudo, via `load.json` (300 par page), repli sur Jikan. */
export async function userList(http: Http, user: string): Promise<MalListEntry[]> {
  try {
    const out: MalListEntry[] = [];
    for (let offset = 0; ; offset += 300) {
      const url = `https://myanimelist.net/animelist/${encodeURIComponent(user)}/load.json?status=7&offset=${offset}`;
      const items = await http.json<LoadJsonItem[]>("mal", url, malLimiter);
      out.push(
        ...items.map((i) => ({
          malId: i.anime_id,
          title: i.anime_title,
          status: i.status,
          members: i.anime_total_members,
        })),
      );
      if (items.length < 300) return out;
    }
  } catch (err) {
    console.warn(`  liste MAL via load.json indisponible (${(err as Error).message}), essai Jikan`);
  }
  const out: MalListEntry[] = [];
  for (let page = 1; ; page++) {
    const url = `https://api.jikan.moe/v4/users/${encodeURIComponent(user)}/animelist?page=${page}`;
    const res = await http.json<JikanListPage>("jikan", url, jikanLimiter);
    out.push(
      ...res.data.map((d) => ({ malId: d.anime.mal_id, title: d.anime.title, status: d.watching_status })),
    );
    if (!res.pagination?.has_next_page || res.data.length === 0) return out;
  }
}

type JikanTopPage = {
  data: Array<{ mal_id: number; members: number }>;
  pagination: { has_next_page: boolean };
};

/** Membres MAL des animes les plus populaires (Jikan `top/anime`, 25 par page). */
export async function topMembers(http: Http, count: number): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  for (let page = 1; out.size < count; page++) {
    const url = `https://api.jikan.moe/v4/top/anime?filter=bypopularity&page=${page}`;
    const res = await http.json<JikanTopPage>("jikan", url, jikanLimiter);
    for (const a of res.data) out.set(a.mal_id, a.members);
    if (!res.pagination.has_next_page || res.data.length === 0) break;
  }
  return out;
}

type MalRankingPage = {
  data: Array<{ node: { id: number; num_list_users?: number } }>;
  paging?: { next?: string };
};

/**
 * Membres MAL via l'API officielle v2 (classement par popularité, 500 par page).
 * Il faut un Client ID gratuit dans `MAL_CLIENT_ID` (https://myanimelist.net/apiconfig).
 */
export async function topMembersOfficial(
  http: Http,
  count: number,
  clientId: string,
): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  let url: string | undefined =
    `https://api.myanimelist.net/v2/anime/ranking?ranking_type=bypopularity&limit=500&fields=num_list_users`;
  while (url && out.size < count) {
    const res: MalRankingPage = await http.json<MalRankingPage>("mal-api", url, malLimiter, {
      headers: { "X-MAL-CLIENT-ID": clientId },
    });
    for (const d of res.data) if (d.node.num_list_users) out.set(d.node.id, d.node.num_list_users);
    url = res.data.length ? res.paging?.next : undefined;
  }
  return out;
}
