import { inkBlot } from "./ink";

const W = 1280;
const H = 900;
const X = 1231;
const Y = 33;
const frames = inkBlot(X, Y, W, H, 42);

/** The front only: the first closed path of a frame. */
const front = (frame: string) =>
  (frame.split("M")[1] ?? "")
    .replace("Z", "")
    .split("L")
    .map((p) => p.split(" ").map(Number) as [number, number]);
const radii = (frame: string) => front(frame).map(([px, py]) => Math.hypot(px - X, py - Y));

function covers(frame: string, x: number, y: number): boolean {
  const points = front(frame);
  let inside = false;
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length] as [number, number];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

describe("inkBlot", () => {
  it("draws every frame with the same commands, so the browser blends them", () => {
    const shape = (f: string) => f.replace(/-?[\d.]+/g, "n");
    expect(new Set(frames.map(shape)).size).toBe(1);
  });

  it("starts at the button and ends over the whole window", () => {
    expect(Math.max(...radii(frames[0] as string))).toBeLessThan(0.2);
    const last = frames.at(-1) as string;
    for (const [x, y] of [
      [1, 1],
      [W - 1, 1],
      [1, H - 1],
      [W - 1, H - 1],
    ] as const)
      expect(covers(last, x, y)).toBe(true);
  });

  it("never draws back", () => {
    frames.slice(1).forEach((frame, i) => {
      const before = radii(frames[i] as string);
      radii(frame).forEach((r, k) => {
        expect(r).toBeGreaterThanOrEqual((before[k] as number) - 0.2);
      });
    });
  });

  it("is uneven, and changes with the seed", () => {
    const mid = radii(frames[8] as string);
    expect(Math.max(...mid) - Math.min(...mid)).toBeGreaterThan(100);
    expect(inkBlot(X, Y, W, H, 43)[8]).not.toBe(frames[8]);
  });
});
