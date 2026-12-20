import type { Candidate } from "./model.ts";
import {
  defaultCap,
  franchiseCap,
  isLocalizedVariant,
  orderFranchiseByViews,
  type SelectOptions,
  selectThemes,
  songKey,
  withWholeFranchises,
} from "./select.ts";

let n = 0;
function cand(franchise: string, score: number, seen = false, id?: string): Candidate {
  n++;
  return {
    theme: {
      id: id ?? `${franchise}-OP${n}`,
      anilistId: n,
      animeName: franchise,
      sequence: 1,
      songTitle: `s${n}`,
      artists: [],
      videoUrl: "",
      hasNc: false,
      maxResolution: 720,
    },
    anime: { anilistId: n, titleRomaji: franchise, popularity: 1, cover: "", relations: [] },
    franchise,
    seenBy: seen ? ["Alex"] : [],
    raw: {},
    score,
  };
}

const base = { size: 10, seenShare: 0.5, force: [], exclude: [], caps: {} };

describe("defaultCap", () => {
  it("follows max(1, round(1.2 × √n))", () => {
    expect(defaultCap(1)).toBe(1);
    expect(defaultCap(26)).toBe(6);
    expect(defaultCap(20)).toBe(5);
  });
});

describe("selectThemes", () => {
  it("caps franchises, force bypasses cap", () => {
    const onePiece = Array.from({ length: 26 }, (_, i) =>
      cand("one-piece", 1 - i / 100, false, `OnePiece-OP${i + 1}`),
    );
    const { picked, capped } = selectThemes(onePiece, { ...base, size: 20, force: ["OnePiece-OP26"] });
    expect(picked).toHaveLength(6);
    expect(picked.map((c) => c.theme.id)).toContain("OnePiece-OP26");
    expect(capped.get("one-piece")).toEqual({ kept: 6, total: 26 });
  });

  it("mixes seen and unseen half and half", () => {
    const pool = [
      ...Array.from({ length: 10 }, (_, i) => cand(`seen${i}`, 0.9, true)),
      ...Array.from({ length: 10 }, (_, i) => cand(`unseen${i}`, 0.95)),
    ];
    const { picked } = selectThemes(pool, base);
    expect(picked).toHaveLength(10);
    expect(picked.filter((c) => c.seenBy.length > 0)).toHaveLength(5);
  });

  it("fills with the other half when one runs short", () => {
    const pool = [cand("s1", 0.5, true), ...Array.from({ length: 12 }, (_, i) => cand(`u${i}`, 0.4))];
    const { picked } = selectThemes(pool, base);
    expect(picked).toHaveLength(10);
    expect(picked.filter((c) => c.seenBy.length > 0)).toHaveLength(1);
  });

  it("force passes even when the cap is already reached", () => {
    const pool = [
      cand("f", 0.9, false, "F-OP1"),
      cand("f", 0.8, false, "F-OP2"),
      cand("f", 0.7, false, "F-OP3"),
    ];
    const { picked } = selectThemes(pool, { ...base, caps: { f: 1 }, force: ["F-OP2", "F-OP3"] });
    expect(picked.map((c) => c.theme.id).sort()).toEqual(["F-OP2", "F-OP3"]);
  });

  it("exclude by id or franchise", () => {
    const pool = [cand("a", 0.9, false, "A-OP1"), cand("b", 0.8), cand("c", 0.7)];
    const { picked } = selectThemes(pool, { ...base, exclude: ["A-OP1", "b"] });
    expect(picked.map((c) => c.franchise)).toEqual(["c"]);
  });

  it("is deterministic and score-ordered", () => {
    const pool = [cand("x", 0.1), cand("y", 0.9), cand("z", 0.5)];
    const { picked } = selectThemes(pool, { ...base, size: 2, seenShare: 0 });
    expect(picked.map((c) => c.franchise)).toEqual(["y", "z"]);
  });
});

describe("withWholeFranchises", () => {
  it("adds every candidate of a franchise already in the shortlist, nothing else", () => {
    const a1 = cand("gintama", 0.9);
    const a2 = cand("gintama", 0.1);
    const a3 = cand("gintama", 0.05);
    const b1 = cand("other", 0.2);
    const out = withWholeFranchises([a1], [a1, a2, a3, b1]);
    expect(out.map((c) => c.theme.id)).toEqual([a1, a2, a3].map((c) => c.theme.id));
  });
});

describe("isLocalizedVariant", () => {
  it("spots dubbed or localized copies of an opening", () => {
    expect(isLocalizedVariant("OnePiece-OP1-EN")).toBe(true);
    expect(isLocalizedVariant("OnePiece-OP1-EN4Kids")).toBe(true);
    expect(isLocalizedVariant("KamiNoTou-OP1-KO")).toBe(true);
    expect(isLocalizedVariant("OnePiece-OP1")).toBe(false);
    expect(isLocalizedVariant("Gintama-OP1-YorinukiGintamaSan")).toBe(false);
  });
});

describe("orderFranchiseByViews", () => {
  it("gives a franchise's scores to its openings in YouTube views order, unknown views last", () => {
    const a = { ...cand("aot", 0.9), raw: { youtubeViews: 10 } };
    const b = { ...cand("aot", 0.5), raw: { youtubeViews: 100 } };
    const c = { ...cand("aot", 0.7), raw: {} };
    const d = { ...cand("other", 0.6), raw: { youtubeViews: 1 } };
    orderFranchiseByViews([a, b, c, d]);
    expect([b.score, a.score, c.score, d.score]).toEqual([0.9, 0.7, 0.5, 0.6]);
  });
});

describe("cumulative caps across waves", () => {
  it("scales the default cap with the cumulative catalog size", () => {
    // 20 OP en tout (16 restants + 4 publiés) : defaultCap = 5 ; ×√(350/200) ≈ 6,6 → 7.
    expect(franchiseCap(undefined, 16, 4, 350)).toBe(7);
    expect(franchiseCap(undefined, 20, 0, 200)).toBe(5);
    // Une petite vague ne réduit jamais le plafond.
    expect(franchiseCap(undefined, 20, 0, 3)).toBe(5);
    // Plafond manuel : total cumulé, pas d'échelle.
    expect(franchiseCap(12, 30, 8, 350)).toBe(12);
  });

  it("counts openings already published in earlier waves against the cap", () => {
    const pool = Array.from({ length: 30 }, (_, i) =>
      cand("naruto", 1 - i / 100, false, `Naruto-OP${i + 1}`),
    );
    const { picked, capped } = selectThemes(pool, {
      ...base,
      size: 20,
      caps: { naruto: 12 },
      published: { naruto: 8 },
    });
    expect(picked).toHaveLength(4);
    expect(capped.get("naruto")).toEqual({ kept: 12, total: 38 });
  });

  it("uses the scaled default cap minus what is published", () => {
    const pool = Array.from({ length: 16 }, (_, i) =>
      cand("bleach", 1 - i / 100, false, `Bleach-OP${i + 1}`),
    );
    const { picked } = selectThemes(pool, {
      ...base,
      size: 20,
      published: { bleach: 4 },
      cumulativeSize: 350,
    });
    expect(picked).toHaveLength(3);
  });

  it("never picks from a franchise already over its cap", () => {
    const pool = [cand("ft", 0.9, false, "FT-OP9"), cand("other", 0.1)];
    const { picked } = selectThemes(pool, { ...base, caps: { ft: 5 }, published: { ft: 6 } });
    expect(picked.map((c) => c.franchise)).toEqual(["other"]);
  });
});

describe("same song twice", () => {
  const song = (c: Candidate, title: string) => {
    c.theme.songTitle = title;
    return c;
  };

  it("keeps only the best-scored opening of a song within a franchise", () => {
    const pool = [
      song(cand("lagoon", 0.9, false, "BlackLagoonS2-OP1"), "Red Fraction"),
      song(cand("lagoon", 0.8, false, "BlackLagoon-OP1"), "Red fraction!"),
      song(cand("other", 0.7, false, "Other-OP1"), "Red Fraction"),
    ];
    const { picked } = selectThemes(pool, base);
    expect(picked.map((c) => c.theme.id)).toEqual(["BlackLagoonS2-OP1", "Other-OP1"]);
  });

  it("skips a song already published in an earlier wave of the same franchise", () => {
    const pool = [song(cand("pokemon", 0.9, false, "Pokemon-OP4"), "Mezase Pokemon Master"), cand("x", 0.1)];
    const { picked } = selectThemes(pool, {
      ...base,
      publishedSongs: new Set([songKey("pokemon", "Mezase Pokémon Master")]),
    });
    expect(picked.map((c) => c.theme.id)).not.toContain("Pokemon-OP4");
  });
});

describe("minSeenBy", () => {
  const ami = (franchise: string, score: number) => ({ ...cand(franchise, score), seenBy: ["Yanik"] });
  const pool = [
    ...[0.9, 0.8, 0.7, 0.6].map((s, i) => cand(`alex${i}`, s, true)),
    ...[0.3, 0.2, 0.1].map((s, i) => ami(`ami${i}`, s)),
  ];

  it("takes the best openings a player knows until the minimum is reached", () => {
    const { picked } = selectThemes(pool, { ...base, size: 4, seenShare: 1, minSeenBy: { Yanik: 2 } });
    expect(picked.map((c) => c.franchise).sort()).toEqual(["alex0", "alex1", "ami0", "ami1"]);
  });

  it("changes nothing when the minimum is already met", () => {
    const { picked } = selectThemes(pool, { ...base, size: 5, seenShare: 1, minSeenBy: { Yanik: 1 } });
    expect(picked.map((c) => c.franchise).sort()).toEqual(["alex0", "alex1", "alex2", "alex3", "ami0"]);
  });

  it("counts forced openings and stays within the caps", () => {
    const known = [ami("x", 0.5), ami("x", 0.4), ami("x", 0.3)];
    const { picked } = selectThemes([...known, ...pool], {
      ...base,
      size: 3,
      seenShare: 1,
      caps: { x: 1 },
      force: [known[2]?.theme.id as string],
      minSeenBy: { Yanik: 2 },
    });
    expect(picked.map((c) => c.franchise).sort()).toEqual(["alex0", "ami0", "x"]);
  });
});

describe("seasons nobody has seen", () => {
  const season = (
    id: string,
    views: number | undefined,
    franchiseSeenBy: string[],
    seasonSeenBy: string[],
  ) => ({
    ...cand(id.split("-")[0] as string, 0.5, false, id),
    seenBy: franchiseSeenBy,
    seasonSeenBy,
    raw: { youtubeViews: views },
  });
  const opts: SelectOptions = { ...base, unseenSeasonMinViews: 20e6 };
  const ids = (pool: Candidate[], o = opts) =>
    selectThemes(pool, o)
      .picked.map((c) => c.theme.id)
      .sort();

  it("an unseen season of a seen franchise needs a very well-known opening", () => {
    const pool = [
      season("SlimeS3-OP1", 4e6, ["Alex"], []),
      season("SlimeS2-OP1", 28e6, ["Alex"], []),
      season("SlimeS4-OP1", undefined, ["Alex"], []),
    ];
    expect(ids(pool)).toEqual(["SlimeS2-OP1"]);
  });

  it("leaves seen seasons, unseen franchises and forced openings alone", () => {
    const pool = [
      season("Seen-OP1", 1e6, ["Alex"], ["Alex"]),
      season("Friend-OP1", 1e6, ["Alex", "Yanik"], ["Yanik"]),
      season("Unknown-OP1", 1e6, [], []),
      season("Forced-OP1", 1e6, ["Alex"], []),
    ];
    expect(ids(pool, { ...opts, force: ["Forced-OP1"] })).toHaveLength(4);
  });

  it("does nothing without a threshold", () => {
    expect(ids([season("SlimeS3-OP1", 4e6, ["Alex"], [])], base)).toHaveLength(1);
  });
});

describe("a franchise's flagship opening", () => {
  it("the opening most present in playlists comes right after the most viewed, whatever the cap", () => {
    const aot = (id: string, score: number, youtubeViews: number, playlists: number) => {
      const c = { ...cand("aot", score, false, id), raw: { youtubeViews } };
      c.theme.playlists = playlists;
      return c;
    };
    const pool = [
      aot("S2-OP1", 0.9, 200e6, 500),
      aot("S4-OP1", 0.8, 100e6, 300),
      aot("S3-OP1", 0.7, 90e6, 200),
      aot("S1-OP1", 0.6, 15e6, 781),
    ];
    orderFranchiseByViews(pool);
    const { picked } = selectThemes(pool, { ...base, caps: { aot: 2 } });
    expect(picked.map((c) => c.theme.id)).toEqual(["S2-OP1", "S1-OP1"]);
  });
});

describe("openings already in the list", () => {
  it("stay ahead of a newcomer with nearly the same score, not of a clearly better one", () => {
    const old = cand("old", 0.7, false, "Old-OP1");
    const close = cand("close", 0.71, false, "Close-OP1");
    const better = cand("better", 0.8, false, "Better-OP1");
    const { picked } = selectThemes([old, close, better], {
      ...base,
      size: 2,
      incumbents: new Set(["Old-OP1"]),
    });
    expect(picked.map((c) => c.theme.id).sort()).toEqual(["Better-OP1", "Old-OP1"]);
  });
});
