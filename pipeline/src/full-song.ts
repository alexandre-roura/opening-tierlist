/** Choisir, parmi des résultats YouTube, la chanson complète d'un opening (pas la version TV de 1 min 30). */

export type SongHit = { id: string; title: string; channel?: string; duration?: number; views?: number };

/** Une chanson complète dure entre 2 min 30 et 8 min ; la version TV fait environ 1 min 30. */
export const FULL_MIN_S = 150;
export const FULL_MAX_S = 480;

// Reprises, versions courtes, concerts, danses et réarrangements : jamais la chanson telle quelle.
const BAD = new RegExp(
  [
    "\\b(cover|covered|karaoke|instrumental|off vocal|nightcore|piano|8d|remix|live|tv size|tv ver|tv version)\\b",
    "\\b(reaction|amv|amvs|mad|slowed|sped up|guitar|drum|bass|violin|orchestra|lofi|parody)\\b",
    "\\b(short|digest|teaser|preview|dance|choreography|first take|performance|limited show|fes|festival|concert|tour)\\b",
    "\\b(accoustic|acoustic|unplugged|jazz|session|arrange|arranged|arrangement|extended|mashup|medley)\\b",
    "\\b(new mix|anniversary|english ver|english version|moonlight version|special anime|gldemo|hitm|edit|dub|dubbed|party|extented)\\b",
    "弾いて|弾き|歌って|歌ってみた|カバー|ダンス|ライブ|フェス|ショート|縛り",
  ].join("|"),
);

/** Refusés à la relecture (2026-12-15) : reprise, concert, réenregistrement ou montage que le titre ne dit pas. */
const REJECTED = new Set([
  "8Q4_lv_g44Q", // FairyTail2018-OP1, montage
  "L-QXTyHMqJM", // YakusokuNoNeverland-OP1, concert
  "YDaSNzgcSNI", // Konosuba-OP1, réarrangement
  "_WiuRziUbc4", // KonosubaS2-OP1, reprise BanG Dream
  "ExkATj_ApNU", // Nisemonogatari-OP3, reprise
  "2Bjyhnhz5xs", // BlackClover-OP3, reprise
  "LmstuaX16EQ", // FateStayNight-OP1, réenregistrement 2010
  "Jy-LcbmZXTE", // Nisemonogatari-OP3, mélange avec Journey
  "UC0jfELPdcI", // OnePiece-OP22, source peu sûre
  "zg6O1N3zUYU", // AshitaNoJoe-OP1, extrait d'épisode
  "cWH0Ds-OucY", // BakumanS2-OP1, mix R&B
  "5k1LhZvXID4", // BrandNewAnimal-OP1, remix
  "udrQIJ7wLN0", // DGrayMan-OP3, reprise Vocaloid
  "yilHoGAXVtk", // DragonBallSuper-OP2, voix modifiée
  "SE3iKAepbrE", // DumbbellNanKiloMoteru-OP1, reprise
  "H2uIJ7lbUpc", // GakuenToshiAsteriskS2-OP1, concert
  "ET0bpD203n4", // GoldenTime-OP1, c'est l'ending 1
  "XvGjrJuwmLM", // GoldenTime-OP2, partie d'osu!
  "9aBiHYT_8UI", // KimiNiTodoke-OP1, chanson du film
  "8Eg6AAcSisc", // Nanbaka-OP1, réarrangement
  "s__lSnySZEI", // AshitaNoJoe-OP1, animation du manga
  "ah6n3CZBx_8", // BrandNewAnimal-OP1, reprise
  "u0uv20p4Ju4", // GakuenToshiAsteriskS2-OP1, version bilingue
  "eyDGww159bY", // DeadmanWonderland-OP1, reprise anglaise
  "utKQYL0fNxE", // ElfenLied-OP1, chorale
  "KrSaLJZsh08", // FairyTail-OP14, version française
  "vuOO3E9r9Q8", // AzumangaDaioh-OP1, autre version
  "vaRiYKhctm8", // Hellsing-OP1, réenregistrement
  "8RvWZDUYg-g", // HimesamaGoumonS2-OP1, guide pour les fans
  "o_H0IXorb6k", // Berserk-OP1, autre version
  "XYirzbbgjzY", // BrandNewAnimal-OP1, partie de Beat Saber
  "iXzwopDS_tk", // Trigun-OP1, mix
  "Gs3DRMBusv0", // BrandNewAnimal-OP1, remix
  "C3wNy4bw1H8", // AzumangaDaioh-OP1, concert
  "Xa3SeobTdDY", // BrandNewAnimal-OP1, remix
  "GeM30TNXVrI", // FairyTail-OP14, version française
]);

const words = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Voyelles longues ramenées à une seule : Shouko / Shoko, Shippuuden / Shippuden. */
const norm = (text: string) => words(text).replace(/ou|oo/g, "o").replace(/uu/g, "u");

/** `part` en mots entiers dans `text` (les deux déjà normalisés). */
const hasWords = (text: string, part: string) => part !== "" && ` ${text} `.includes(` ${part} `);

/** Tous les mots du nom, dans n'importe quel ordre, même collés (« okazakitaiiku »). */
const hasArtist = (text: string, artist: string) => {
  const name = norm(artist);
  if (name.length < 4) return hasWords(text, name);
  return name !== "" && name.split(" ").every((w) => text.includes(w));
};

/** « Naruto: Shippuuden » → « naruto », « Black Clover (TV) » → « black clover ». */
const animeName = (anime: string) => norm(anime.split(/[:(]/)[0] ?? "");

/**
 * Note d'un résultat ; null s'il n'est pas la chanson complète. L'artiste doit être nommé (titre ou chaîne) ; s'il est
 * inconnu, c'est l'anime qui doit l'être : sans l'un des deux, ce peut être une autre chanson du même nom.
 */
export function scoreHit(hit: SongHit, song: string, artists: readonly string[], anime = ""): number | null {
  const title = norm(hit.title);
  const channel = norm(hit.channel ?? "");
  const name = norm(song);
  if (!hit.duration || hit.duration < FULL_MIN_S || hit.duration > FULL_MAX_S) return null;
  if (REJECTED.has(hit.id) || !hasWords(title, name)) return null;
  if (BAD.test(` ${words(hit.title)} `.replace(` ${words(song)} `, " "))) return null;
  const artistIn = (text: string) => artists.some((a) => hasArtist(text, a));
  const named = artists.length ? artistIn(`${title} ${channel}`) : hasWords(title, animeName(anime));
  if (!named) return null;
  let score = 1;
  // Chaîne « Artiste - Topic » : la piste officielle de YouTube Music.
  if (channel.endsWith(" topic") && artistIn(channel)) score += 5;
  else if (artistIn(channel)) score += 3;
  if (/\b(official|mv|music video|audio|full)\b/.test(title)) score += 1;
  if (/\b(opening|op\s*\d*|ed\s*\d*|ending)\b/.test(title)) score -= 1;
  return score;
}

/** Le meilleur résultat, à note égale le plus vu ; null si aucun n'est la chanson complète d'un des artistes. */
export function pickFullSong(
  hits: readonly SongHit[],
  song: string,
  artists: readonly string[],
  anime = "",
): string | null {
  const scored = hits
    .map((h) => ({ h, s: scoreHit(h, song, artists, anime) }))
    .filter((x): x is { h: SongHit; s: number } => x.s !== null);
  scored.sort((a, b) => b.s - a.s || (b.h.views ?? 0) - (a.h.views ?? 0));
  return scored[0]?.h.id ?? null;
}
