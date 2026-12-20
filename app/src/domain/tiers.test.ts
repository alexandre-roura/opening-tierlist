import { cleanLabel, DEFAULT_TIERS, graphemeCount, type TierDef, tierFromKey, tierShortcuts } from "./tiers";

const def = (id: string, label: string, order: string): TierDef => ({ id, label, color: "red", order });

describe("tierShortcuts", () => {
  it("default tiers: the digit of the position, then the letter", () => {
    expect(DEFAULT_TIERS.map((_, i) => tierShortcuts(DEFAULT_TIERS, i))).toEqual([
      "1 S",
      "2 A",
      "3 B",
      "4 C",
      "5 D",
    ]);
  });

  it("only keys tierFromKey maps to that tier: no letter for long, ambiguous or player labels", () => {
    const tiers = [
      def("S", "God", "a0"),
      def("t1", "Z", "a1"),
      def("t2", "z", "a2"),
      def("t3", "N", "a3"),
      def("t4", "x", "a4"),
      def("t5", "1", "a5"),
    ];
    expect(tiers.map((_, i) => tierShortcuts(tiers, i))).toEqual(["1", "2", "3", "4", "5 X", "6"]);
  });

  it("no digit past 9", () => {
    const tiers = Array.from({ length: 10 }, (_, i) => def(`t${i}`, `L${i}`, `a${i}`));
    expect(tierShortcuts(tiers, 8)).toBe("9");
    expect(tierShortcuts(tiers, 9)).toBeUndefined();
  });
});

describe("tierFromKey", () => {
  it("maps digits and letters on the default tiers", () => {
    expect(tierFromKey("3", DEFAULT_TIERS)).toBe("B");
    expect(tierFromKey("a", DEFAULT_TIERS)).toBe("A");
    expect(tierFromKey("S", DEFAULT_TIERS)).toBe("S");
    expect(tierFromKey("5", DEFAULT_TIERS)).toBe("D");
    expect(tierFromKey("x", DEFAULT_TIERS)).toBeNull();
    expect(tierFromKey("6", DEFAULT_TIERS)).toBeNull();
  });

  it("digits follow position; letters match a unique label, case ignored", () => {
    const tiers = [def("S", "God", "a0"), def("A", "a", "a1"), def("t1", "Z", "a2"), def("B", "z", "a3")];
    expect(tierFromKey("1", tiers)).toBe("S");
    expect(tierFromKey("3", tiers)).toBe("t1");
    expect(tierFromKey("5", tiers)).toBeNull();
    expect(tierFromKey("A", tiers)).toBe("A");
    // "s" no longer names a tier once S is renamed
    expect(tierFromKey("s", tiers)).toBeNull();
    expect(tierFromKey("g", tiers)).toBeNull();
    // two tiers labelled z/Z: ambiguous, no letter shortcut
    expect(tierFromKey("z", tiers)).toBeNull();
  });

  it.each(["M", "J", "L"])("a tier labelled %s keeps its digit, the letter is the player's", (label) => {
    const tiers = [def("t1", "S", "a0"), def("t2", label, "a1")];
    expect(tierFromKey(label, tiers)).toBeNull();
    expect(tierFromKey(label.toLowerCase(), tiers)).toBeNull();
    expect(tierFromKey("2", tiers)).toBe("t2");
    expect(tierShortcuts(tiers, 1)).toBe("2");
  });

  it("F, I, N and R are player keys: never a tier letter", () => {
    const tiers = [
      def("t1", "F", "a0"),
      def("t2", "I", "a1"),
      def("t3", "x", "a2"),
      def("t4", "R", "a3"),
      def("t5", "N", "a4"),
    ];
    expect(tierFromKey("f", tiers)).toBeNull();
    expect(tierFromKey("I", tiers)).toBeNull();
    expect(tierFromKey("r", tiers)).toBeNull();
    expect(tierFromKey("n", tiers)).toBeNull();
    expect(tierFromKey("x", tiers)).toBe("t3");
    expect(tierFromKey("2", tiers)).toBe("t2");
  });

  it("digits go up to 9", () => {
    const tiers = Array.from({ length: 10 }, (_, i) => def(`t${i}`, `L${i}`, `a${i}`));
    expect(tierFromKey("9", tiers)).toBe("t8");
    expect(tierFromKey("0", tiers)).toBeNull();
  });

  it("DEFAULT_TIERS: S A B C D, coloured red → blue, ordered", () => {
    expect(DEFAULT_TIERS.map((t) => [t.id, t.label, t.color])).toEqual([
      ["S", "S", "red"],
      ["A", "A", "orange"],
      ["B", "B", "yellow"],
      ["C", "C", "green"],
      ["D", "D", "blue"],
    ]);
    const orders = DEFAULT_TIERS.map((t) => t.order);
    expect([...orders].sort()).toEqual(orders);
  });
});

describe("cleanLabel", () => {
  it("counts graphemes, not UTF-16 units: 12 emoji fit, 13 do not", () => {
    const family = "👨‍👩‍👧";
    expect(graphemeCount(family)).toBe(1);
    expect(graphemeCount("Pépites")).toBe(7);
    expect(cleanLabel(family.repeat(12))).toBe(family.repeat(12));
    expect(cleanLabel(family.repeat(13))).toBeNull();
    expect(cleanLabel("  GOAT ")).toBe("GOAT");
    expect(cleanLabel("   ")).toBeNull();
  });
});
