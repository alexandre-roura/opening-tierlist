import { groupFranchises, slugify } from "./franchise.ts";
import type { AnimeInfo } from "./model.ts";

const anime = (
  anilistId: number,
  title: string,
  popularity: number,
  relations: AnimeInfo["relations"] = [],
): AnimeInfo => ({ anilistId, titleRomaji: title, titleEnglish: title, popularity, cover: "", relations });

describe("slugify", () => {
  it("kebab-cases and strips accents", () => {
    expect(slugify("Kimetsu no Yaiba: Mugen Ressha-hen")).toBe("kimetsu-no-yaiba-mugen-ressha-hen");
    expect(slugify("Pokémon")).toBe("pokemon");
  });
});

describe("groupFranchises", () => {
  it("links sequels transitively and names the group after its most popular member", () => {
    const map = groupFranchises([
      anime(1, "Attack on Titan", 900, [{ type: "SEQUEL", anilistId: 2 }]),
      anime(2, "Attack on Titan Season 2", 500, [{ type: "SEQUEL", anilistId: 3 }]),
      anime(3, "Attack on Titan Final Season", 400),
      anime(4, "Chainsaw Man", 800),
    ]);
    expect(map.get(1)).toBe("attack-on-titan");
    expect(map.get(3)).toBe("attack-on-titan");
    expect(map.get(4)).toBe("chainsaw-man");
  });

  it("ignores unrelated relation types and unknown anime", () => {
    const map = groupFranchises([
      anime(1, "A", 1, [
        { type: "CHARACTER", anilistId: 2 },
        { type: "SEQUEL", anilistId: 99 },
      ]),
      anime(2, "B", 1),
    ]);
    expect(map.get(1)).toBe("a");
    expect(map.get(2)).toBe("b");
  });

  it("applies slug overrides", () => {
    const map = groupFranchises(
      [anime(1, "Shingeki", 1, [{ type: "SEQUEL", anilistId: 2 }]), anime(2, "X", 2)],
      {
        1: "attack-on-titan",
      },
    );
    expect(map.get(2)).toBe("attack-on-titan");
  });
});
