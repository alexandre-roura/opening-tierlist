import { afterEach, describe, expect, it } from "vitest";
import { insertionIndex, tilePx } from "./insertion";

const row = { left: 100, top: 200, width: 550 };
const T = 82.5;

describe("insertionIndex", () => {
  it("six tiles per line in a 550px row of 82.5px tiles", () => {
    // end of the first line: col clamps to perLine = 6
    expect(insertionIndex({ x: 100 + 549, y: 210 }, row, T, 20)).toBe(6);
  });

  it("middle of the 3rd tile of line 1 gives 2 or 3 by half", () => {
    const left = 100 + 2 * T;
    expect(insertionIndex({ x: left + T * 0.3, y: 210 }, row, T, 20)).toBe(2);
    expect(insertionIndex({ x: left + T * 0.7, y: 210 }, row, T, 20)).toBe(3);
  });

  it("2nd line, column 0, gives 6", () => {
    expect(insertionIndex({ x: 105, y: 200 + T + 10 }, row, T, 20)).toBe(6);
  });

  it("is capped at count", () => {
    expect(insertionIndex({ x: 105, y: 200 + T + 10 }, row, T, 4)).toBe(4);
    expect(insertionIndex({ x: 600, y: 210 }, row, T, 0)).toBe(0);
  });

  it("never negative above or left of the row", () => {
    expect(insertionIndex({ x: 0, y: 0 }, row, T, 5)).toBe(0);
  });
});

describe("tilePx", () => {
  afterEach(() => {
    document.documentElement.removeAttribute("style");
  });

  it("reads --tile in rem times the computed root font size", () => {
    document.documentElement.style.setProperty("--tile", "5.5rem");
    document.documentElement.style.fontSize = "15px";
    expect(tilePx()).toBe(82.5);
  });

  it("mobile tile is 60px", () => {
    document.documentElement.style.setProperty("--tile", "4rem");
    document.documentElement.style.fontSize = "15px";
    expect(tilePx()).toBe(60);
  });
});
