import { describe, expect, it } from "vitest";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { DEFAULT_TIERS } from "../domain/tiers";
import { findOpenings, searchable } from "./find";

const mk = (
  id: string,
  title: string,
  song: string,
  artists: string[] = ["Band"],
  o: { titleFr?: string; franchise?: string; sequence?: number } = {},
): Theme => ({
  id,
  kind: "OP",
  anime: { title, titleFr: o.titleFr, anilistId: 1, franchise: o.franchise ?? "x", cover: "c" },
  song: { title: song, artists },
  sequence: o.sequence ?? 1,
  year: 2020,
  video: { url: `/${id}.webm` },
  highlight: { start: 0, source: "default" },
  thumb: "t",
  popularity: { anilist: 1, score: 0.5 },
  wave: 1,
});

const themes = [
  mk("ghoul", "Tokyo Ghoul", "unravel", ["TK from Ling tosite sigure"]),
  mk("ghoul2", "Tokyo Ghoul:re", "asphyxia", ["Co shu Nie"], { sequence: 2 }),
  mk("aot", "Shingeki no Kyojin", "Guren no Yumiya", ["Linked Horizon"], { titleFr: "L'Attaque des Titans" }),
  mk("rezero", "Re:ZERO -Starting Life in Another World-", "Redo", ["Konomi Suzuki"]),
  mk("gintama", "Gintama", "Pray", ["Tommy heavenly6"]),
  mk("konosuba", "Kono Subarashii Sekai", "fantastic dreamer", ["Machico"], { franchise: "konosuba-god" }),
  mk("dream", "Autre", "Dream", ["Élan"]),
];
const byId = new Map(themes.map((t) => [t.id, t]));
const place = (themeId: string, tier = "S"): Placement => ({
  themeId,
  tier,
  order: "a0",
  snapshot: { song: "s", anime: "a", thumb: "t" },
});
const all = searchable(
  themes.map((t) => place(t.id)),
  byId,
  DEFAULT_TIERS,
);
const ids = (query: string, from = all) => findOpenings(from, query).map((f) => f.theme.id);

describe("searchable", () => {
  it("holds the ranked openings only, with their tier, in the board's order", () => {
    const found = searchable([place("gintama", "S"), place("ghoul", "B")], byId, DEFAULT_TIERS);
    expect(found.map((f) => [f.theme.id, f.tier.label])).toEqual([
      ["gintama", "S"],
      ["ghoul", "B"],
    ]);
    expect(ids("guren", found)).toEqual([]);
  });

  it("leaves out an opening gone from the catalogue, or whose tier is not there (yet)", () => {
    expect(searchable([place("gone"), place("ghoul", "nope")], byId, DEFAULT_TIERS)).toEqual([]);
  });
});

describe("findOpenings", () => {
  it("finds nothing for an empty query", () => {
    expect(ids("")).toEqual([]);
    expect(ids("  ?! ")).toEqual([]);
  });

  it("searches the anime (both titles), the song and the artist", () => {
    expect(ids("shingeki")).toEqual(["aot"]);
    expect(ids("attaque des titans")).toEqual(["aot"]);
    expect(ids("unravel")).toEqual(["ghoul"]);
    expect(ids("linked horizon")).toEqual(["aot"]);
    expect(ids("konosuba")).toEqual(["konosuba"]);
  });

  it("ignores accents, case and punctuation", () => {
    expect(ids("GINTÂMA")).toEqual(["gintama"]);
    expect(ids("elan")).toEqual(["dream"]);
    expect(ids("re:zero")).toEqual(["rezero"]);
    expect(ids("rezero")).toEqual(["rezero"]);
  });

  it("takes the words in any order, across the fields, and needs them all", () => {
    expect(ids("ghoul tokyo")).toEqual(["ghoul", "ghoul2"]);
    expect(ids("unravel tokyo")).toEqual(["ghoul"]);
    expect(ids("tokyo gintama")).toEqual([]);
  });

  it("takes the opening's number as a whole word only", () => {
    expect(ids("ghoul op2")).toEqual(["ghoul2"]);
    expect(ids("op")).toEqual([]);
  });

  it("puts the exact title first, then the start of a title, of a word, the middle of a word last", () => {
    // « re » is also in « sigure », the first one's artist.
    expect(ids("tokyo ghoul re")).toEqual(["ghoul2", "ghoul"]);
    const list = [
      mk("middle", "Dandadan", "Otonoke"),
      mk("word", "La Dada", "Une"),
      mk("artist", "Zeta", "Deux", ["Dada Band"]),
      mk("start", "Dada Land", "Trois"),
      mk("exact", "Dada", "Quatre"),
    ];
    const found = list.map((theme) => ({ theme, tier: all[0]?.tier as (typeof DEFAULT_TIERS)[number] }));
    expect(ids("dada", found)).toEqual(["exact", "start", "artist", "word", "middle"]);
  });

  it("keeps the board's order between equal answers", () => {
    const back = [...all].reverse();
    expect(ids("tokyo", back)).toEqual(["ghoul2", "ghoul"]);
  });
});
