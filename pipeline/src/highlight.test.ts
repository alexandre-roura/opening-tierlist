import { defaultHighlight, resolveHighlight } from "./highlight.ts";

describe("highlight", () => {
  it("defaults to 45 s", () => {
    expect(defaultHighlight()).toBe(45);
    expect(defaultHighlight(90)).toBe(45);
  });

  it("clamps so a 30 s clip fits", () => {
    expect(defaultHighlight(60)).toBe(30);
    expect(defaultHighlight(20)).toBe(0);
  });

  it("manual value wins", () => {
    expect(resolveHighlight(12, 90)).toEqual({ start: 12, source: "manual" });
    expect(resolveHighlight(undefined, 90)).toEqual({ start: 45, source: "default" });
  });
});
