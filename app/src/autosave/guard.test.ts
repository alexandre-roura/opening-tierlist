import { describe, expect, it } from "vitest";
import type { Backup } from "../db/backup";
import { judge, lostRows } from "./guard";

const tiers: Backup["tiers"] = [{ id: "S", label: "S", order: "a0", color: "red" }];

function backup(ids: string[], more: Partial<Backup> & Record<string, unknown> = {}): Backup {
  return {
    app: "opening-tierlist",
    schemaVersion: 1,
    exportedAt: "2026-12-19T20:00:00.000Z",
    tiers,
    placements: ids.map((themeId) => ({
      themeId,
      tier: "S",
      order: "a0",
      snapshot: { song: themeId, anime: "x", thumb: "t" },
    })),
    history: [],
    skipped: [],
    queue: null,
    settings: [],
    highlightOverrides: [],
    ratings: [],
    ...more,
  };
}

const many = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);
const LATER = "2026-12-19T21:00:00.000Z";
const text = (b: Backup) => JSON.stringify(b, null, 2);
const ours = (file: Backup, next: Backup) =>
  judge(text(file), { ...next, exportedAt: LATER }, file.exportedAt);
const foreign = (file: Backup, next: Backup) => judge(text(file), { ...next, exportedAt: LATER }, null);

describe("lostRows", () => {
  it("counts the rows of the file that are gone, by key", () => {
    expect(lostRows(backup(["a", "b"]), backup(["b", "c"]))).toBe(1);
  });

  it("ignores the undo history and the skipped openings, which shrink on their own", () => {
    const file = backup([], { skipped: [{ themeId: "a", atRanked: 1 }], history: [{ id: 1 } as never] });
    expect(lostRows(file, backup([]))).toBe(0);
  });

  it("covers a table added later, without naming it", () => {
    expect(lostRows(backup([], { flags: [{ themeId: "a", at: 1 }] }), backup([], { flags: [] }))).toBe(1);
    expect(lostRows(backup([], { journal: [{ id: "1" } as never, { id: "2" } as never] }), backup([]))).toBe(
      2,
    );
  });
});

describe("judge", () => {
  it("an empty file is written", () => {
    expect(judge("", backup([]), null)).toEqual({ kind: "write" });
  });

  it("the same data at another time is not rewritten", () => {
    const b = backup(["a"]);
    expect(ours(b, b)).toEqual({ kind: "same", exportedAt: b.exportedAt });
  });

  it("play goes on: more openings, or an undo or two", () => {
    expect(ours(backup(["a"]), backup(["a", "b"])).kind).toBe("write");
    expect(ours(backup(many(10)), backup(many(8))).kind).toBe("write");
    expect(ours(backup(["a"]), backup([])).kind).toBe("write");
  });

  it("an emptied tier list does not replace a filled file", () => {
    expect(ours(backup(many(42)), backup([]))).toMatchObject({ kind: "fuller", inFile: 42, here: 0 });
    expect(ours(backup(many(2)), backup([])).kind).toBe("fuller");
  });

  it("an import with other openings does not replace the file either, even with as many", () => {
    expect(ours(backup(many(6)), backup(["u", "v", "w", "x", "y", "z"])).kind).toBe("fuller");
  });

  it("a file this app did not write last (another browser, a file just chosen) may not lose a single row", () => {
    expect(foreign(backup(["a", "b"]), backup(["a"])).kind).toBe("fuller");
    expect(foreign(backup(["a"]), backup(["a", "b"])).kind).toBe("write");
  });

  it("something else than a backup is never replaced", () => {
    expect(judge("pas du json", backup([]), null)).toEqual({ kind: "unknown" });
    expect(judge('{"app":"autre"}', backup([]), null)).toEqual({ kind: "unknown" });
  });
});
