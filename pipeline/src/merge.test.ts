import { MergeError, mergeCatalog } from "./merge.ts";
import type { Catalog, Theme } from "./model.ts";

function theme(id: string, wave: number, extra: Partial<Theme> = {}): Theme {
  return {
    id,
    kind: "OP",
    anime: { title: id, anilistId: 1, franchise: id.toLowerCase(), cover: "c" },
    song: { title: "s", artists: [] },
    sequence: 1,
    year: 2020,
    video: { url: `https://v.animethemes.moe/${id}.webm` },
    highlight: { start: 45, source: "default" },
    thumb: `thumbs/${id}.webp`,
    popularity: { anilist: 1, score: 0.5 },
    wave,
    ...extra,
  };
}

const catalog = (themes: Theme[], aliases: Record<string, string> = {}): Catalog => ({
  schemaVersion: 1,
  generatedAt: "x",
  waves: [...new Set(themes.map((t) => t.wave))],
  aliases,
  themes,
});

const base = { retire: [], aliases: {}, generatedAt: "now" };

describe("mergeCatalog", () => {
  it("keeps earlier waves verbatim", () => {
    const w1 = [theme("A-OP1", 1, { popularity: { anilist: 7, score: 0.9 } }), theme("B-OP1", 1)];
    const { catalog: out, diff } = mergeCatalog({
      ...base,
      previous: catalog(w1),
      wave: 2,
      built: [theme("C-OP1", 2)],
    });
    expect(JSON.stringify(out.themes.slice(0, 2))).toBe(JSON.stringify(w1));
    expect(out.waves).toEqual([1, 2]);
    expect(diff.added).toEqual(["C-OP1"]);
  });

  it("retires ids of an earlier wave and refreshes who has seen the others", () => {
    const previous = catalog([theme("A-OP1", 1), theme("B-OP1", 1, { seenBy: ["Alex"] }), theme("D-OP1", 1)]);
    const { catalog: out, diff } = mergeCatalog({
      ...base,
      previous,
      wave: 2,
      built: [theme("C-OP1", 2)],
      retire: ["A-OP1"],
      seenBy: (t) => (t.id === "B-OP1" ? ["Alex", "Yanik"] : []),
    });
    expect(out.themes.map((t) => [t.id, t.seenBy])).toEqual([
      ["B-OP1", ["Alex", "Yanik"]],
      ["D-OP1", undefined],
      ["C-OP1", undefined],
    ]);
    expect(diff.removed).toEqual(["A-OP1"]);
  });

  it("refuses to drop published ids", () => {
    expect(() =>
      mergeCatalog({ ...base, previous: catalog([theme("A-OP1", 1)]), wave: 1, built: [theme("B-OP1", 1)] }),
    ).toThrow(/A-OP1/);
  });

  it("accepts a drop with retire or alias", () => {
    const prev = catalog([theme("A-OP1", 1), theme("Old-OP1", 1)]);
    const { catalog: out, diff } = mergeCatalog({
      ...base,
      previous: prev,
      wave: 1,
      built: [theme("New-OP1", 1)],
      retire: ["A-OP1"],
      aliases: { "Old-OP1": "New-OP1" },
    });
    expect(out.themes.map((t) => t.id)).toEqual(["New-OP1"]);
    expect(out.aliases).toEqual({ "Old-OP1": "New-OP1" });
    expect(diff.removed.sort()).toEqual(["A-OP1", "Old-OP1"]);
  });

  it("refuses ids already in an earlier wave, or a wave older than published ones", () => {
    const prev = catalog([theme("A-OP1", 1)]);
    expect(() => mergeCatalog({ ...base, previous: prev, wave: 2, built: [theme("A-OP1", 2)] })).toThrow(
      MergeError,
    );
    const prev2 = catalog([theme("A-OP1", 2)]);
    expect(() => mergeCatalog({ ...base, previous: prev2, wave: 1, built: [] })).toThrow(/antérieure/);
  });

  it("keeps a published manual highlight and reports changes", () => {
    const prev = catalog([theme("A-OP1", 1, { highlight: { start: 12, source: "manual" } })]);
    const rebuilt = theme("A-OP1", 1, { year: 2021 });
    const { catalog: out, diff } = mergeCatalog({ ...base, previous: prev, wave: 1, built: [rebuilt] });
    expect(out.themes[0]?.highlight).toEqual({ start: 12, source: "manual" });
    expect(diff.changed).toEqual(["A-OP1"]);
  });

  it("keeps the full song already found for a rebuilt opening", () => {
    const url = "https://v.animethemes.moe/A-OP1.webm";
    const prev = catalog([theme("A-OP1", 1, { video: { url, youtubeFull: "abcdefghijk" } })]);
    const { catalog: out } = mergeCatalog({ ...base, previous: prev, wave: 1, built: [theme("A-OP1", 1)] });
    expect(out.themes[0]?.video).toEqual({ url, youtubeFull: "abcdefghijk" });
  });

  it("sorts themes by wave then id", () => {
    const { catalog: out } = mergeCatalog({
      ...base,
      previous: catalog([]),
      wave: 1,
      built: [theme("Z-OP1", 1), theme("A-OP1", 1)],
    });
    expect(out.themes.map((t) => t.id)).toEqual(["A-OP1", "Z-OP1"]);
  });
});
