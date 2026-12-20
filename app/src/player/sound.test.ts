import { describe, expect, it } from "vitest";
import { DEFAULT_SOUND, readSound, soundAt, stepLevel } from "./sound";

describe("readSound", () => {
  it("keeps a valid sound", () => {
    expect(readSound({ volume: 0.35, muted: true })).toEqual({ volume: 0.35, muted: true });
  });

  it.each([undefined, null, "loud", 0.5, [], {}])("falls back to the default for %j", (value) => {
    expect(readSound(value)).toEqual(DEFAULT_SOUND);
  });

  it.each([0, -0.2, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "0.5", null])(
    "volume %j falls back alone, the mute stays",
    (volume) => {
      expect(readSound({ volume, muted: true })).toEqual({ volume: 1, muted: true });
    },
  );

  it("an invalid mute falls back alone", () => {
    expect(readSound({ volume: 0.4, muted: "yes" })).toEqual({ volume: 0.4, muted: false });
  });
});

describe("soundAt", () => {
  it("a level is a volume, and unmutes", () => {
    expect(soundAt(0.4, 0.8)).toEqual({ volume: 0.4, muted: false });
    expect(soundAt(1.2, 0.8)).toEqual({ volume: 1, muted: false });
  });

  it("zero mutes and keeps the volume from before", () => {
    expect(soundAt(0, 0.8)).toEqual({ volume: 0.8, muted: true });
    expect(soundAt(-0.1, 0.8)).toEqual({ volume: 0.8, muted: true });
  });
});

describe("stepLevel", () => {
  it("goes through every round value, both ways, and stops at the ends", () => {
    const walk = (from: number, dir: 1 | -1) => {
      const seen = [from];
      for (let i = 0; i < 11; i++) seen.push(stepLevel(seen[i] as number, dir));
      return seen;
    };
    expect(walk(0, 1)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1]);
    expect(walk(1, -1)).toEqual([1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0, 0]);
  });

  it("from a level between two steps, stops on the next round one", () => {
    expect(stepLevel(0.35, 1)).toBe(0.4);
    expect(stepLevel(0.35, -1)).toBe(0.3);
    expect(stepLevel(0.05, -1)).toBe(0);
    expect(stepLevel(0.1 + 0.2, 1)).toBe(0.4);
    expect(stepLevel(0.1 + 0.2, -1)).toBe(0.2);
  });
});
