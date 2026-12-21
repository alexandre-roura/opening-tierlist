import type { Theme } from "../catalog/types";
import type { ReportType } from "../db/db";
import type { Tier } from "../domain/tiers";

export type Status = "ranked" | "todo" | "skipped";
export type Row = { theme: Theme; status: Status; tier: Tier | null; placedAt: number | null };
export type Sort = "popularity" | "title" | "anime" | "year" | "tier" | "recent";
export type Filters = {
  query: string;
  status: Status | "all";
  tier: Tier | "all";
  seen: string | "all" | "none";
  decade: number | "all";
  /** Signets, ou openings dans une playlist YouTube Music à la dernière synchro. */
  music: "all" | "bookmarked" | "synced";
  /** Marqués « à revoir » seulement. */
  flagged: boolean;
  /** Openings signalés, tous types ou un seul. */
  report: "all" | "any" | ReportType;
  sort: Sort;
};
export type MusicSets = { bookmarked: ReadonlySet<string>; synced: ReadonlySet<string> };
/** Types signalés de chaque opening. */
export type ReportMap = ReadonlyMap<string, readonly ReportType[]>;
const NO_REPORTS: ReportMap = new Map();
const NO_MUSIC: MusicSets = { bookmarked: new Set(), synced: new Set() };

export const DEFAULT_FILTERS: Filters = {
  query: "",
  status: "all",
  tier: "all",
  seen: "all",
  decade: "all",
  music: "all",
  flagged: false,
  report: "all",
  sort: "popularity",
};

/** How many of the filters behind « Filtres » are set. Nothing reported: that one does not exist. */
export function activeMore(f: Filters, anyReport: boolean): number {
  const set = [f.seen, f.decade, f.music, anyReport ? f.report : "all"];
  return set.filter((v) => v !== "all").length;
}

export function rowsFor(
  themes: Theme[],
  placements: Array<{ themeId: string; tier: Tier; placedAt?: number }>,
  skipped: Array<{ themeId: string }>,
  /** Réglage « Séries non vues » : un opening classé reste là où il est classé. */
  inPool: (t: Theme) => boolean = () => true,
): Row[] {
  const placementOf = new Map(placements.map((p) => [p.themeId, p]));
  const skippedIds = new Set(skipped.map((s) => s.themeId));
  return themes
    .filter((t) => placementOf.has(t.id) || inPool(t))
    .map((theme) => {
      const placement = placementOf.get(theme.id);
      const tier = placement?.tier ?? null;
      const status: Status = tier ? "ranked" : skippedIds.has(theme.id) ? "skipped" : "todo";
      return { theme, status, tier, placedAt: placement?.placedAt ?? null };
    });
}

/** Minuscules sans accents ni ponctuation, pour chercher « gintâma » ou « re:zero ». */
export const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const haystack = (t: Theme) =>
  fold([t.anime.title, t.anime.titleFr ?? "", t.song.title, ...t.song.artists, t.anime.franchise].join(" "));

/** From A to Z, whatever the case, the accents or the punctuation: « [Oshi no Ko] » goes under O. */
const collator = new Intl.Collator("fr", { numeric: true, ignorePunctuation: true });
// « * » and « ~ » are symbols, not punctuation, to the collator.
const bare = (s: string) => s.replace(/^[^\p{L}\p{N}]+/u, "");
const compare = (a: string, b: string) => collator.compare(bare(a), bare(b));
const animeOf = ({ theme: { anime } }: Row) => anime.titleFr ?? anime.title;
const byAnime = (a: Row, b: Row) => compare(animeOf(a), animeOf(b)) || a.theme.sequence - b.theme.sequence;
const byTitle = (a: Row, b: Row) => compare(a.theme.song.title, b.theme.song.title) || byAnime(a, b);

/** `tierOrder` : ids des tiers dans l'ordre du tableau (S, A, B…), pour le tri par tier. */
export function filterThemes(
  rows: Row[],
  f: Filters,
  tierOrder: Tier[] = [],
  music = NO_MUSIC,
  flagged: ReadonlySet<string> = NO_MUSIC.bookmarked,
  reports = NO_REPORTS,
): Row[] {
  const q = fold(f.query);
  const words = q ? q.split(" ") : [];
  const out = rows.filter(({ theme: t, status, tier }) => {
    if (words.length) {
      const h = haystack(t);
      if (!words.every((w) => h.includes(w))) return false;
    }
    if (f.status !== "all" && status !== f.status) return false;
    if (f.tier !== "all" && tier !== f.tier) return false;
    if (f.seen === "none" && (t.seenBy?.length ?? 0) > 0) return false;
    if (f.seen !== "all" && f.seen !== "none" && !t.seenBy?.includes(f.seen)) return false;
    if (f.decade !== "all" && Math.floor(t.year / 10) * 10 !== f.decade) return false;
    if (f.flagged && !flagged.has(t.id)) return false;
    if (f.music !== "all" && !music[f.music].has(t.id)) return false;
    if (f.report === "any" && !reports.has(t.id)) return false;
    if (f.report !== "all" && f.report !== "any" && !reports.get(t.id)?.includes(f.report)) return false;
    return true;
  });
  const rank = (r: Row) =>
    r.tier ? tierOrder.indexOf(r.tier) + 1 || tierOrder.length + 1 : Number.POSITIVE_INFINITY;
  const sorters: Record<Sort, (a: Row, b: Row) => number> = {
    popularity: (a, b) => b.theme.popularity.score - a.theme.popularity.score,
    title: byTitle,
    anime: byAnime,
    year: (a, b) => b.theme.year - a.theme.year || byAnime(a, b),
    tier: (a, b) => rank(a) - rank(b) || b.theme.popularity.score - a.theme.popularity.score,
    // Dated first, then ranked without a date, then the rest.
    recent: (a, b) =>
      (b.placedAt ?? -1) - (a.placedAt ?? -1) ||
      Number(b.tier !== null) - Number(a.tier !== null) ||
      b.theme.popularity.score - a.theme.popularity.score,
  };
  return out.sort(sorters[f.sort]);
}

export function tierCounts(rows: Row[]): Map<Tier, number> {
  const m = new Map<Tier, number>();
  for (const r of rows) if (r.tier) m.set(r.tier, (m.get(r.tier) ?? 0) + 1);
  return m;
}
