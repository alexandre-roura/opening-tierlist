import { describe, expect, it } from "vitest";
import { deletedTiers, type JournalRow, latestByTheme, type ThemeRow, type TierRow } from "./journal";

const row = (action: string, at: number, tier: string | null, o: Partial<ThemeRow> = {}): ThemeRow => ({
  id: `${action}-0`,
  action,
  at,
  kind: "rank",
  themeId: "x",
  from: null,
  to: tier === null ? null : { tier, order: "a0", placedAt: at },
  ...o,
});
const undo = (action: string, at: number, undoes?: string, o: Partial<ThemeRow> = {}): ThemeRow =>
  row(action, at, null, { kind: "undo", ...(undoes ? { undoes } : {}), ...o });
const tierOf = (rows: JournalRow[]) => latestByTheme(rows).get("x")?.to?.tier;

describe("latestByTheme", () => {
  it("the most recent action wins, whatever the order of the rows", () => {
    const rows = [row("a", 1, "S"), row("c", 3, "C"), row("b", 2, "B")];
    expect(tierOf(rows)).toBe("C");
    expect(tierOf([...rows].reverse())).toBe("C");
  });

  it("same date: both devices pick the same one", () => {
    const [a, b] = [row("a", 1, "S"), row("b", 1, "B")];
    expect(tierOf([a, b])).toBe("B");
    expect(tierOf([b, a])).toBe("B");
  });

  it("an undone action leaves the one before it", () => {
    expect(tierOf([row("a", 1, "S"), row("b", 2, "B"), undo("c", 3, "b")])).toBe("S");
  });

  it("an undo never erases what the other device did before it", () => {
    expect(tierOf([row("theirs", 1, "A"), row("mine", 2, "D"), undo("oops", 3, "mine")])).toBe("A");
  });

  it("only undone actions: the journal says nothing of this opening", () => {
    expect(latestByTheme([row("a", 1, "S"), undo("b", 2, "a")]).size).toBe(0);
  });

  it("the undo of an action older than the journal counts by itself", () => {
    const back = undo("b", 2, undefined, { to: { tier: "C", order: "a0" } });
    expect(tierOf([back])).toBe("C");
  });

  it("a skip is an action like the others", () => {
    const r = latestByTheme([row("a", 1, null, { kind: "skip" })]).get("x");
    expect([r?.kind, r?.to]).toEqual(["skip", null]);
  });
});

describe("deletedTiers", () => {
  const tier = { id: "A", label: "A", color: "orange", order: "a1" } as const;
  const del: TierRow = { id: "d-0", action: "d", at: 1, kind: "tier-delete", tier, into: "B" };

  it("a deletion holds until it is undone", () => {
    expect(deletedTiers([del]).get("A")?.into).toBe("B");
    const back: TierRow = { id: "u-0", action: "u", at: 2, kind: "undo", undoes: "d", tier };
    expect(deletedTiers([del, back]).size).toBe(0);
    const { undoes: _, ...orphan } = back;
    expect(deletedTiers([orphan]).size).toBe(0);
  });
});
