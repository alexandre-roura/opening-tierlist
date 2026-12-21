import { describe, expect, it } from "vitest";
import { annotateThemes, catalogFranchiseSeen, unknownClassics } from "./classics.ts";
import type { Theme } from "./model.ts";

function theme(id: string, franchise: string, extra: Partial<Theme> = {}): Theme {
  return {
    id,
    kind: "OP",
    anime: { title: id, anilistId: 1, franchise, cover: "c" },
    song: { title: "s", artists: [] },
    sequence: 1,
    year: 2020,
    video: {},
    highlight: { start: 45, source: "default" },
    thumb: `thumbs/${id}.webp`,
    popularity: { anilist: 1, score: 0.5 },
    wave: 1,
    ...extra,
  };
}

describe("catalogFranchiseSeen", () => {
  it("a player who saw one season has seen the whole franchise", () => {
    const seen = catalogFranchiseSeen([
      theme("A-OP1", "a", { seenBy: ["Alex"] }),
      theme("AS2-OP1", "a"),
      theme("B-OP1", "b"),
    ]);
    expect(seen(theme("AS2-OP1", "a"))).toEqual(["Alex"]);
    expect(seen(theme("B-OP1", "b"))).toEqual([]);
  });

  it("keeps who already had the franchise, players in seen.yaml order", () => {
    const seen = catalogFranchiseSeen(
      [theme("A-OP1", "a", { franchiseSeenBy: ["Yanik"] }), theme("AS2-OP1", "a", { seenBy: ["Alex"] })],
      ["Alex", "Yanik"],
    );
    expect(seen(theme("A-OP1", "a"))).toEqual(["Alex", "Yanik"]);
  });
});

describe("annotateThemes", () => {
  const themes = [
    theme("A-OP1", "a", { seenBy: ["Alex"] }),
    theme("B-OP1", "b"),
    theme("B-OP2", "b"),
    theme("C-OP1", "c"),
  ];

  it("writes franchiseSeenBy when someone saw it, classic for an id or a franchise of the list", () => {
    const out = annotateThemes(themes, {
      franchiseSeenBy: (t) => (t.anime.franchise === "a" ? ["Alex"] : []),
      classics: ["b", "C-OP1"],
    });
    expect(out.map((t) => [t.id, t.franchiseSeenBy, t.classic])).toEqual([
      ["A-OP1", ["Alex"], undefined],
      ["B-OP1", undefined, true],
      ["B-OP2", undefined, true],
      ["C-OP1", undefined, true],
    ]);
  });

  it("drops stale values", () => {
    const out = annotateThemes([theme("B-OP1", "b", { franchiseSeenBy: ["Alex"], classic: true })], {
      franchiseSeenBy: () => [],
      classics: [],
    });
    expect(out[0]).not.toHaveProperty("franchiseSeenBy");
    expect(out[0]).not.toHaveProperty("classic");
  });
});

describe("unknownClassics", () => {
  it("lists the entries that match no id and no franchise", () => {
    expect(unknownClassics([theme("A-OP1", "a")], ["a", "A-OP1", "Zz-OP1"])).toEqual(["Zz-OP1"]);
  });
});
