import { describe, expect, it } from "vitest";
import { poolFilter } from "./pool";
import type { Theme } from "./types";

const theme = (id: string, extra: Partial<Theme> = {}) => ({ id, ...extra }) as Theme;
const themes = [
  theme("Seen-OP1", { franchiseSeenBy: ["Yanik"] }),
  theme("Classic-OP1", { classic: true }),
  theme("Unseen-OP1"),
];
const kept = (unseen: "all" | "classics", list = themes) =>
  list.filter(poolFilter(list, unseen)).map((t) => t.id);

describe("poolFilter", () => {
  it("« Toutes » keeps everything", () => {
    expect(kept("all")).toEqual(["Seen-OP1", "Classic-OP1", "Unseen-OP1"]);
  });

  it("« Classiques seulement » keeps a series one of them saw, or a classic", () => {
    expect(kept("classics")).toEqual(["Seen-OP1", "Classic-OP1"]);
  });

  it("a catalog that does not say who saw what keeps everything", () => {
    expect(kept("classics", [theme("A-OP1"), theme("B-OP1")])).toEqual(["A-OP1", "B-OP1"]);
  });
});
