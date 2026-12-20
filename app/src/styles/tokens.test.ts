import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { TIER_COLORS } from "../domain/tiers";

// Read from disk: Vitest stubs CSS imports (even `?raw`) to an empty string.
const tokens = readFileSync(resolve(import.meta.dirname, "tokens.css"), "utf8");

/** OKLCH → linear sRGB (Björn Ottosson's OKLab matrices). */
function oklchToLinearSrgb(L: number, C: number, h: number): [number, number, number] {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** WCAG relative luminance (channels clipped to the sRGB gamut, as the browser displays them). */
function luminance(value: string): number {
  const match = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(value.trim());
  if (!match) throw new Error(`not an oklch() colour: ${value}`);
  const [r, g, b] = oklchToLinearSrgb(Number(match[1]), Number(match[2]), Number(match[3])).map((c) =>
    Math.min(1, Math.max(0, c)),
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (x: string, y: string) => {
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const [day = "", night = ""] = tokens.split(':root[data-theme="dark"]');

function token(name: string, css = day): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  if (!match?.[1]) throw new Error(`missing token --${name}`);
  return match[1];
}

describe("tier palette", () => {
  it("defines a --tier-{color} token for each of the 10 colours", () => {
    expect(TIER_COLORS).toHaveLength(10);
    for (const color of TIER_COLORS) expect(token(`tier-${color}`)).toMatch(/^oklch\(/);
  });

  it.each([...TIER_COLORS])("tier ink on %s passes AA (≥ 4.5:1)", (color) => {
    expect(contrast(token("color-tier-ink"), token(`tier-${color}`))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([...TIER_COLORS])("tier ink on %s passes AA at night too", (color) => {
    expect(contrast(token("color-tier-ink"), token(`tier-${color}`, night))).toBeGreaterThanOrEqual(4.5);
  });

  it("sanity: black on white is 21:1", () => {
    expect(contrast("oklch(0 0 0)", "oklch(1 0 0)")).toBeCloseTo(21, 1);
  });
});

describe("night", () => {
  it.each(["paper", "card", "row", "row-over"])("ink on %s passes AAA (≥ 7:1)", (surface) => {
    expect(contrast(token("color-ink", night), token(`color-${surface}`, night))).toBeGreaterThanOrEqual(7);
  });

  it.each(["paper", "card"])("muted text on %s passes AA (≥ 4.5:1)", (surface) => {
    expect(contrast(token("color-mute", night), token(`color-${surface}`, night))).toBeGreaterThanOrEqual(
      4.5,
    );
  });
});
