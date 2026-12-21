import { describe, expect, it } from "vitest";
import type { Theme } from "../catalog/types";
import { activeMore, DEFAULT_FILTERS, type Filters, filterThemes, rowsFor, tierCounts } from "./filter";

const mk = (
  id: string,
  o: Omit<Partial<Theme>, "anime"> & { anime?: Partial<Theme["anime"]> } = {},
): Theme => ({
  id,
  kind: "OP",
  sequence: 1,
  year: 2020,
  video: { url: `/${id}.webm` },
  highlight: { start: 0, source: "default" },
  thumb: "t",
  popularity: { anilist: 1, score: 0.5 },
  wave: 1,
  ...o,
  anime: { title: id, anilistId: 1, franchise: id.toLowerCase(), cover: "c", ...o.anime },
  song: o.song ?? { title: `Song ${id}`, artists: ["Band"] },
});

const themes = [
  mk("Naruto-OP1", {
    year: 2002,
    anime: { title: "Naruto", franchise: "naruto" },
    seenBy: ["Alex"],
    popularity: { anilist: 1, score: 0.9 },
  }),
  mk("Gintama-OP1", {
    year: 2006,
    anime: { title: "Gintama", franchise: "gintama" },
    song: { title: "Pray", artists: ["Tommy heavenly6"] },
    seenBy: ["Alex", "Yanik"],
    popularity: { anilist: 1, score: 0.7 },
  }),
  mk("Frieren-OP1", {
    year: 2023,
    anime: { title: "Sousou no Frieren", titleFr: "Frieren", franchise: "frieren" },
    wave: 2,
    popularity: { anilist: 1, score: 0.8 },
  }),
];
const placements = [{ themeId: "Gintama-OP1", tier: "S" }];
const skipped = [{ themeId: "Naruto-OP1" }];
const rows = rowsFor(themes, placements, skipped);

describe("rowsFor", () => {
  it("gives each theme its status and tier", () => {
    expect(rows.map((r) => [r.theme.id, r.status, r.tier])).toEqual([
      ["Naruto-OP1", "skipped", null],
      ["Gintama-OP1", "ranked", "S"],
      ["Frieren-OP1", "todo", null],
    ]);
  });

  it("leaves out what the setting « Séries non vues » leaves out, unless it is ranked", () => {
    const only = (t: { id: string }) => t.id === "Frieren-OP1";
    expect(rowsFor(themes, placements, skipped, only).map((r) => r.theme.id)).toEqual([
      "Gintama-OP1",
      "Frieren-OP1",
    ]);
  });
});

describe("filterThemes", () => {
  const ids = (f: Partial<typeof DEFAULT_FILTERS>) =>
    filterThemes(rows, { ...DEFAULT_FILTERS, ...f }).map((r) => r.theme.id);

  it("à revoir: only the marked ones", () => {
    const marked = filterThemes(
      rows,
      { ...DEFAULT_FILTERS, flagged: true },
      [],
      undefined,
      new Set(["Frieren-OP1"]),
    );
    expect(marked.map((r) => r.theme.id)).toEqual(["Frieren-OP1"]);
  });

  it("sorts by popularity by default", () => {
    expect(ids({})).toEqual(["Naruto-OP1", "Frieren-OP1", "Gintama-OP1"]);
  });

  it("searches anime, French title, song and artist, ignoring case and accents", () => {
    expect(ids({ query: "gintâma" })).toEqual(["Gintama-OP1"]);
    expect(ids({ query: "frieren" })).toEqual(["Frieren-OP1"]);
    expect(ids({ query: "pray" })).toEqual(["Gintama-OP1"]);
    expect(ids({ query: "tommy" })).toEqual(["Gintama-OP1"]);
  });

  it("filters by status, tier, seen and decade", () => {
    expect(ids({ status: "todo" })).toEqual(["Frieren-OP1"]);
    expect(ids({ status: "ranked" })).toEqual(["Gintama-OP1"]);
    expect(ids({ status: "skipped" })).toEqual(["Naruto-OP1"]);
    expect(ids({ tier: "S" })).toEqual(["Gintama-OP1"]);
    expect(ids({ seen: "Yanik" })).toEqual(["Gintama-OP1"]);
    expect(ids({ seen: "none" })).toEqual(["Frieren-OP1"]);
    expect(ids({ decade: 2000 })).toEqual(["Naruto-OP1", "Gintama-OP1"]);
  });

  it("filters the reported openings, all types or one", () => {
    const reports = new Map([
      ["Gintama-OP1", ["video", "clip"] as const],
      ["Naruto-OP1", ["version"] as const],
    ]);
    const ids = (report: Filters["report"]) =>
      filterThemes(rows, { ...DEFAULT_FILTERS, report }, [], undefined, undefined, reports)
        .map((r) => r.theme.id)
        .sort();
    expect(ids("any")).toEqual(["Gintama-OP1", "Naruto-OP1"]);
    expect(ids("clip")).toEqual(["Gintama-OP1"]);
    expect(ids("all")).toHaveLength(rows.length);
  });

  it("sorts by anime, year (newest first) or tier", () => {
    expect(ids({ sort: "anime" })).toEqual(["Frieren-OP1", "Gintama-OP1", "Naruto-OP1"]);
    expect(ids({ sort: "year" })).toEqual(["Frieren-OP1", "Gintama-OP1", "Naruto-OP1"]);
    expect(ids({ sort: "tier" })[0]).toBe("Gintama-OP1");
  });
});

it("sorts by the opening's title, from A to Z, whatever the case, the accents or the punctuation", () => {
  const titled = ["Zero", "*~(b)eta", "Élan", "again"].map((title, i) => ({
    ...mk(`T${i}-OP1`),
    song: { title, artists: [] },
  }));
  const sorted = filterThemes(rowsFor(titled, [], []), { ...DEFAULT_FILTERS, sort: "title" });
  expect(sorted.map((r) => r.theme.song.title)).toEqual(["again", "*~(b)eta", "Élan", "Zero"]);
});

describe("Récents", () => {
  it("last ranked first, then ranked without a date, then the rest", () => {
    const dated = rowsFor(
      [...themes, mk("A-OP1"), mk("B-OP1")],
      [
        { themeId: "A-OP1", tier: "S", placedAt: 1 },
        { themeId: "Gintama-OP1", tier: "S" },
        { themeId: "B-OP1", tier: "D", placedAt: 2 },
      ],
      skipped,
    );
    expect(dated.map((r) => r.placedAt)).toEqual([null, null, null, 1, 2]);
    expect(filterThemes(dated, { ...DEFAULT_FILTERS, sort: "recent" }).map((r) => r.theme.id)).toEqual([
      "B-OP1",
      "A-OP1",
      "Gintama-OP1",
      "Naruto-OP1",
      "Frieren-OP1",
    ]);
  });
});

describe("tierCounts", () => {
  it("counts placements per tier", () => {
    expect(tierCounts(rows)).toEqual(new Map([["S", 1]]));
  });
});

describe("activeMore", () => {
  it("counts the filters behind « Filtres », not the ones in sight", () => {
    const f: Filters = { ...DEFAULT_FILTERS, query: "x", status: "todo", sort: "year", flagged: true };
    expect(activeMore(f, true)).toBe(0);
    expect(activeMore({ ...f, seen: "none", decade: 2010, report: "any" }, true)).toBe(3);
  });

  it("ignores the report filter when nothing is reported", () => {
    expect(activeMore({ ...DEFAULT_FILTERS, report: "any" }, false)).toBe(0);
  });
});
