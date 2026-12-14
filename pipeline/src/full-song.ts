/** Choisir, parmi des résultats YouTube, la chanson complète d'un opening (pas la version TV de 1 min 30). */

export type SongHit = { id: string; title: string; channel?: string; duration?: number; views?: number };

/** Une chanson complète dure entre 2 min 30 et 8 min ; la version TV fait environ 1 min 30. */
export const FULL_MIN_S = 150;
export const FULL_MAX_S = 480;

const BAD =
  /\b(cover|karaoke|instrumental|off vocal|nightcore|piano|8d|remix|live|tv size|tv ver|tv version|reaction|amv|slowed|sped up|guitar|drum|bass)\b|弾いて|歌って|カバー/;

const norm = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Note d'un résultat ; null s'il n'est pas la chanson complète. */
export function scoreHit(hit: SongHit, song: string, artists: readonly string[]): number | null {
  const title = norm(hit.title);
  const channel = norm(hit.channel ?? "");
  if (!hit.duration || hit.duration < FULL_MIN_S || hit.duration > FULL_MAX_S) return null;
  if (!title.includes(norm(song))) return null;
  if (BAD.test(title)) return null;
  const artistIn = (text: string) => artists.some((a) => norm(a) && text.includes(norm(a)));
  let score = 0;
  // Chaîne « Artiste - Topic » : la piste officielle de YouTube Music.
  if (channel.endsWith(" topic") && artistIn(channel)) score += 5;
  else if (artistIn(channel)) score += 3;
  else if (artistIn(title)) score += 1;
  if (/\b(official|mv|music video|audio)\b/.test(title)) score += 1;
  if (/\b(opening|op\s*\d*|ed\s*\d*|ending)\b/.test(title)) score -= 1;
  return score;
}

/** Le meilleur résultat, à note égale le plus vu ; null si aucun n'est la chanson complète d'un des artistes. */
export function pickFullSong(
  hits: readonly SongHit[],
  song: string,
  artists: readonly string[],
): string | null {
  const scored = hits
    .map((h) => ({ h, s: scoreHit(h, song, artists) }))
    .filter((x): x is { h: SongHit; s: number } => x.s !== null && (artists.length === 0 || x.s >= 1));
  scored.sort((a, b) => b.s - a.s || (b.h.views ?? 0) - (a.h.views ?? 0));
  return scored[0]?.h.id ?? null;
}
