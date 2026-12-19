import { describe, expect, it } from "vitest";
import type { Theme } from "../catalog/types";
import type { TierDef } from "../domain/tiers";
import { computeStats, franchiseName } from "./stats";

type Opts = { year?: number; franchise?: string; artists?: string[]; score?: number; title?: string };
const theme = (id: string, o: Opts = {}): Theme => ({
  id,
  kind: "OP",
  anime: { title: o.title ?? id, anilistId: 1, franchise: o.franchise ?? id, cover: "" },
  song: { title: `Chanson ${id}`, artists: o.artists ?? [] },
  sequence: 1,
  year: o.year ?? 2010,
  video: { url: "" },
  highlight: { start: 0, source: "default" },
  thumb: "",
  popularity: { anilist: 0, score: o.score ?? 0.5 },
  wave: 1,
});

// Libellés et ids libres : rien ne doit dépendre de S, A, B.
const tiers: TierDef[] = ["Culte", "Bien", "Bof", "Non"].map((label, i) => ({
  id: `t${i}`,
  label,
  color: "grey",
  order: `a${i}`,
}));
const place = (...rows: [string, number][]) => rows.map(([themeId, i]) => ({ themeId, tier: `t${i}` }));

describe("computeStats : répartition", () => {
  it("compte chaque tier dans l'ordre du tableau, vides compris", () => {
    const s = computeStats({
      tiers,
      themes: [theme("a"), theme("b")],
      placements: place(["a", 0], ["b", 2]),
    });
    expect(s.total).toBe(2);
    expect(s.distribution.map((d) => [d.tier.label, d.count])).toEqual([
      ["Culte", 1],
      ["Bien", 0],
      ["Bof", 1],
      ["Non", 0],
    ]);
  });

  it("rien de classé", () => {
    const s = computeStats({ tiers, themes: [theme("a")], placements: [] });
    expect(s).toMatchObject({ total: 0, decades: [], franchises: [], artists: [], above: [], below: [] });
  });

  it("un opening retiré du catalogue reste compté dans son tier et ignoré ailleurs ; un tier inconnu est ignoré", () => {
    const s = computeStats({
      tiers,
      themes: [theme("a")],
      placements: [...place(["a", 0], ["parti", 0]), { themeId: "a", tier: "inconnu" }],
    });
    expect(s.total).toBe(2);
    expect(s.distribution[0]?.count).toBe(2);
    expect(s.franchises).toEqual([]);
  });
});

describe("computeStats : moyennes", () => {
  const themes = [
    ...["a1", "a2", "a3"].map((id) => theme(id, { franchise: "alpha", year: 2003, artists: ["X", "X"] })),
    ...["b1", "b2", "b3"].map((id) => theme(id, { franchise: "beta", year: 1999, artists: ["Y"] })),
    ...["c1", "c2"].map((id) => theme(id, { franchise: "gamma", year: 2021, artists: ["Z"] })),
  ];
  const placements = place(
    ["b1", 0],
    ["b2", 0],
    ["a1", 1],
    ["b3", 1],
    ["c1", 1],
    ["c2", 1],
    ["a2", 2],
    ["a3", 3],
  );
  const s = computeStats({ tiers, themes, placements });

  it("décennies dans l'ordre du temps, à partir de 3 openings", () => {
    expect(s.decades.map((g) => [g.name, g.count])).toEqual([
      ["Années 1990", 3],
      ["Années 2000", 3],
    ]);
  });

  it("franchises de la mieux classée à la moins bien classée, position relative et tier le plus proche", () => {
    expect(s.franchises.map((g) => g.key)).toEqual(["beta", "alpha"]);
    expect(s.franchises[1]).toMatchObject({
      count: 3,
      at: 2 / 3,
      tier: { label: "Bof" },
      best: { id: "a1" },
    });
    expect(s.franchises[0]?.at).toBeCloseTo(1 / 9);
    expect(s.franchises[0]?.tier.label).toBe("Culte");
  });

  it("un artiste crédité deux fois sur un opening ne compte qu'une fois", () => {
    expect(s.artists.map((g) => [g.name, g.count])).toEqual([
      ["Y", 3],
      ["X", 3],
    ]);
  });

  it("à égale distance de deux tiers, le meilleur", () => {
    const four = [1, 2, 3, 4].map((n) => theme(`d${n}`, { franchise: "delta" }));
    const r = computeStats({
      tiers,
      themes: [...themes, ...four],
      placements: [...placements, ...place(["d1", 0], ["d2", 0], ["d3", 1], ["d4", 1])],
    });
    expect(r.franchises.find((g) => g.key === "delta")?.tier.label).toBe("Culte");
  });

  it("une seule ligne, ou un seul tier utilisé, ne compare rien", () => {
    const one = computeStats({ tiers, themes, placements: place(["a1", 0], ["a2", 1], ["a3", 1]) });
    expect([one.franchises, one.decades, one.artists]).toEqual([[], [], []]);
    const flat = computeStats({ tiers, themes, placements: placements.map((p) => ({ ...p, tier: "t1" })) });
    expect([flat.franchises, flat.decades, flat.artists]).toEqual([[], [], []]);
  });

  it("un seul tier en tout : pas de division par zéro", () => {
    const r = computeStats({
      tiers: tiers.slice(0, 1),
      themes,
      placements: placements.map((p) => ({ ...p, tier: "t0" })),
    });
    expect(r.distribution).toHaveLength(1);
    expect(r.franchises).toEqual([]);
  });
});

describe("computeStats : contre-courant", () => {
  // o0 est le plus populaire, o19 le moins.
  const themes = Array.from({ length: 20 }, (_, i) => theme(`o${i}`, { score: 1 - i / 100 }));
  const tierOfRank = (i: number) => Math.floor(i / 5);

  it("goûts calqués sur la popularité : aucun écart", () => {
    const s = computeStats({
      tiers,
      themes,
      placements: themes.flatMap((t, i) => place([t.id, tierOfRank(i)])),
    });
    expect([s.above, s.below]).toEqual([[], []]);
  });

  it("dans les deux sens, du plus grand écart au plus petit, avec le rang de popularité", () => {
    const swap: Record<number, number> = { 0: 3, 19: 0, 18: 1 };
    const placements = themes.flatMap((t, i) => place([t.id, swap[i] ?? tierOfRank(i)]));
    const s = computeStats({ tiers, themes, placements });
    expect(s.below.map((g) => [g.theme.id, g.rank, g.tier.label])).toEqual([["o0", 1, "Non"]]);
    expect(s.above.map((g) => [g.theme.id, g.rank, g.tier.label])).toEqual([
      ["o19", 20, "Culte"],
      ["o18", 19, "Bien"],
    ]);
    expect(s.compared).toBe(20);
  });

  it("5 au plus de chaque côté", () => {
    const s = computeStats({
      tiers,
      themes,
      placements: themes.flatMap((t, i) => place([t.id, 3 - tierOfRank(i)])),
    });
    expect([s.above.length, s.below.length]).toEqual([5, 5]);
  });

  it("rien sous 10 openings, ni quand tout est dans le même tier", () => {
    const few = computeStats({ tiers, themes, placements: place(["o0", 3], ["o19", 0], ["o5", 1]) });
    expect([few.above, few.below]).toEqual([[], []]);
    const flat = computeStats({ tiers, themes, placements: themes.flatMap((t) => place([t.id, 0])) });
    expect([flat.above, flat.below]).toEqual([[], []]);
  });
});

describe("franchiseName", () => {
  it.each([
    [["One Piece"], "One Piece"],
    [["Naruto", "Naruto: Shippuuden"], "Naruto"],
    [["Gintama'", "Gintama.", "Gintama': Enchousen"], "Gintama"],
    [["Haikyuu!! Second Season", "Haikyuu!!: To the Top", "Haikyuu!!"], "Haikyuu!!"],
    [["Magi: The Kingdom of Magic", "Magi: The Labyrinth of Magic"], "Magi"],
    [
      ["Code Geass: Hangyaku no Lelouch", "Code Geass: Hangyaku no Lelouch R2"],
      "Code Geass: Hangyaku no Lelouch",
    ],
    [["Mushoku Tensei: Isekai Ittara", "Mushoku Tensei II: Isekai Ittara"], "Mushoku Tensei"],
    [["Fate/Zero", "Fate/stay night"], "Fate"],
    [["Mob Psycho 100 II", "Mob Psycho 100 III"], "Mob Psycho 100"],
    [["Black Clover (TV)"], "Black Clover"],
    [["Boruto: Next Generations", "Naruto"], "Naruto"],
  ])("%j → %s", (titles, name) => {
    expect(franchiseName(titles)).toBe(name);
  });
});
