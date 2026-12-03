import { tierFromKey } from "./tiers";

describe("tierFromKey", () => {
  it("maps digits and letters", () => {
    expect(tierFromKey("3")).toBe("B");
    expect(tierFromKey("a")).toBe("A");
    expect(tierFromKey("S")).toBe("S");
    expect(tierFromKey("5")).toBe("D");
    expect(tierFromKey("x")).toBeNull();
    expect(tierFromKey("6")).toBeNull();
  });
});
