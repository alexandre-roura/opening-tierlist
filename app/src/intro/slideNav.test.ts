import { describe, expect, it } from "vitest";
import { slideNav } from "./slideNav";
import { INTRO_SLIDES } from "./slides";

describe("slideNav", () => {
  it("next, prev and to are bounded; next past the last is done", () => {
    expect(slideNav(0, "next", 7)).toBe(1);
    expect(slideNav(6, "next", 7)).toBe("done");
    expect(slideNav(0, "prev", 7)).toBe(0);
    expect(slideNav(3, "prev", 7)).toBe(2);
    expect(slideNav(3, { to: 9 }, 7)).toBe(6);
    expect(slideNav(3, { to: -1 }, 7)).toBe(0);
  });
});

describe("slides", () => {
  it("seven slides with exact copy", () => {
    expect(INTRO_SLIDES).toHaveLength(7);
    const first = INTRO_SLIDES[0];
    expect(first).toEqual({
      kind: "bullets",
      title: "Tier list Openings",
      bullets: [
        "5 tiers : S, A, B, C, D, réglables.",
        "Touchez une lettre ou glissez la carte pour classer.",
        "Les openings arrivent de manière aléatoire.",
        "Il peut y avoir plusieurs openings d'un même anime.",
        "Environ 500 openings prévus.",
        "Quelques critères de notation existent, mais peuvent être omis si nécessaire.",
      ],
    });
    expect(INTRO_SLIDES.slice(1, 6).map((s) => (s.kind === "criterion" ? s.criterion.n : null))).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(INTRO_SLIDES[6]).toEqual({ kind: "end", title: "C'est parti !! 🥳🥳🤪" });
  });
});
