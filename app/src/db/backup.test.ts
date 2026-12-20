import { beforeEach, describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { saveSetting } from "../settings/settings";
import { ensureCurrent, rank, renameTier, setCatalog } from "./actions";
import {
  backupFileName,
  exportBackup,
  parseBackup,
  replaceWithBackup,
  restoreBackup,
  restoreProgress,
  wipeProgress,
} from "./backup";
import { db } from "./db";

function theme(id: string): Theme {
  return {
    id,
    kind: "OP",
    anime: { title: `Anime ${id}`, titleFr: `Anime FR ${id}`, anilistId: 1, franchise: id, cover: "c" },
    song: { title: `Song ${id}`, artists: ["x"] },
    sequence: 1,
    year: 2000,
    video: { url: "v" },
    highlight: { start: 0, source: "default" },
    thumb: `thumb-${id}`,
    popularity: { anilist: 1, score: 1 },
    wave: 1,
  };
}

const fixture = (): Catalog => ({
  schemaVersion: 1,
  generatedAt: "x",
  waves: [1],
  aliases: {},
  themes: Array.from({ length: 6 }, (_, i) => theme(`T0${i}-OP1`)),
});

const byKey = <T>(rows: T[], key: keyof T) => [...rows].sort((a, b) => (a[key] < b[key] ? -1 : 1));

async function valid(): Promise<Record<string, unknown>> {
  const cur = (await ensureCurrent()) as string;
  await rank(cur, "S");
  return JSON.parse(JSON.stringify(await exportBackup()));
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  setCatalog(loadCatalog(fixture()));
});

describe("exportBackup", () => {
  it("round trip", async () => {
    const cur = (await ensureCurrent()) as string;
    await rank(cur, "S");
    await renameTier("A", "Top");
    await saveSetting("clipLen", 15);
    const before = {
      placements: await db.placements.toArray(),
      tiers: byKey(await db.tiers.toArray(), "id"),
      settings: await db.settings.toArray(),
    };
    const parsed = parseBackup(JSON.stringify(await exportBackup()));
    expect(parsed).not.toBeNull();
    await db.delete();
    await db.open();
    await restoreBackup(parsed as NonNullable<typeof parsed>);
    expect(await db.placements.toArray()).toEqual(before.placements);
    expect(byKey(await db.tiers.toArray(), "id")).toEqual(before.tiers);
    expect(await db.settings.toArray()).toEqual(before.settings);
  });

  it("carries the ratings; an older backup without them is still valid and keeps the current notes", async () => {
    await db.ratings.put({ themeId: "T01-OP1", scores: { 1: 5, 4: 2 } });
    const b = await exportBackup();
    expect(b.ratings).toEqual([{ themeId: "T01-OP1", scores: { 1: 5, 4: 2 } }]);
    await db.ratings.clear();
    await restoreBackup(b);
    expect(await db.ratings.get("T01-OP1")).toEqual({ themeId: "T01-OP1", scores: { 1: 5, 4: 2 } });

    const old = JSON.parse(JSON.stringify(b));
    delete old.ratings;
    const parsed = parseBackup(JSON.stringify(old));
    expect(parsed).not.toBeNull();
    await restoreBackup(parsed as NonNullable<typeof parsed>);
    expect(await db.ratings.get("T01-OP1")).toEqual({ themeId: "T01-OP1", scores: { 1: 5, 4: 2 } });

    // A backup that has ratings (even none) replaces them, like every other table.
    await restoreBackup({ ...b, ratings: [] });
    expect(await db.ratings.count()).toBe(0);
  });

  it("carries the reports; an older backup without them is still valid and keeps the current ones", async () => {
    const report = { themeId: "T01-OP1", type: "video", at: 5, auto: true, source: "u" } as const;
    await db.reports.put(report);
    const b = await exportBackup();
    expect(b.reports).toEqual([report]);
    await db.reports.clear();
    const parsed = parseBackup(JSON.stringify(b));
    await restoreBackup(parsed as NonNullable<typeof parsed>);
    expect(await db.reports.toArray()).toEqual([report]);

    const { reports: _, ...old } = b;
    const parsedOld = parseBackup(JSON.stringify(old));
    expect(parsedOld).not.toBeNull();
    await restoreBackup(parsedOld as NonNullable<typeof parsedOld>);
    expect(await db.reports.toArray()).toEqual([report]);

    await restoreBackup({ ...b, reports: [] });
    expect(await db.reports.count()).toBe(0);
  });

  it("has the header fields", async () => {
    const b = await exportBackup(new Date("2026-12-03T10:00:00Z"));
    expect(b.app).toBe("opening-tierlist");
    expect(b.schemaVersion).toBe(1);
    expect(b.exportedAt).toBe("2026-12-03T10:00:00.000Z");
    expect(b.queue).toBeNull();
  });
});

describe("backupFileName", () => {
  it("uses the local date", () => {
    expect(backupFileName(new Date(2026, 11, 3))).toBe("opening-tierlist-2026-12-03.json");
  });
});

describe("parseBackup", () => {
  it("accepts a valid export", async () => {
    expect(parseBackup(JSON.stringify(await valid()))).not.toBeNull();
  });

  it("rejects", async () => {
    const ok = await valid();
    const placements = ok.placements as Record<string, unknown>[];
    expect(parseBackup("")).toBeNull();
    expect(parseBackup("{")).toBeNull();
    expect(parseBackup(JSON.stringify({ ...ok, app: "autre" }))).toBeNull();
    expect(parseBackup(JSON.stringify({ ...ok, schemaVersion: 2 }))).toBeNull();
    expect(
      parseBackup(JSON.stringify({ ...ok, placements: placements.map((p) => ({ ...p, tier: "Z" })) })),
    ).toBeNull();
  });

  it("rejects missing arrays, empty or too many tiers, bad placements", async () => {
    const ok = await valid();
    const tiers = ok.tiers as Record<string, unknown>[];
    const placements = ok.placements as Record<string, unknown>[];
    for (const key of ["tiers", "placements", "history", "skipped", "settings", "highlightOverrides"]) {
      expect(parseBackup(JSON.stringify({ ...ok, [key]: undefined }))).toBeNull();
    }
    expect(parseBackup(JSON.stringify({ ...ok, tiers: [] }))).toBeNull();
    const eleven = Array.from({ length: 11 }, (_, i) => ({ ...tiers[0], id: `t${i}` }));
    expect(parseBackup(JSON.stringify({ ...ok, tiers: eleven }))).toBeNull();
    expect(
      parseBackup(JSON.stringify({ ...ok, tiers: [{ ...tiers[0], label: 1 }, ...tiers.slice(1)] })),
    ).toBeNull();
    expect(
      parseBackup(
        JSON.stringify({ ...ok, placements: placements.map((p) => ({ ...p, snapshot: undefined })) }),
      ),
    ).toBeNull();
    expect(
      parseBackup(
        JSON.stringify({
          ...ok,
          placements: placements.map((p) => ({ ...p, snapshot: { song: "s", anime: "a" } })),
        }),
      ),
    ).toBeNull();
    expect(parseBackup("null")).toBeNull();
    expect(parseBackup("[]")).toBeNull();
  });

  it("rejects a bad tier colour", async () => {
    const ok = await valid();
    const tiers = ok.tiers as Record<string, unknown>[];
    expect(
      parseBackup(JSON.stringify({ ...ok, tiers: [{ ...tiers[0], color: "gold" }, ...tiers.slice(1)] })),
    ).toBeNull();
  });

  it("rejects skipped, settings and highlight override rows without their key fields", async () => {
    const ok = await valid();
    const bad = (patch: Record<string, unknown>) => parseBackup(JSON.stringify({ ...ok, ...patch }));
    expect(bad({ skipped: [{ themeId: "T01-OP1", atRanked: 1 }] })).not.toBeNull();
    expect(bad({ skipped: [{ atRanked: 1 }] })).toBeNull();
    expect(bad({ skipped: [{ themeId: "T01-OP1", atRanked: "1" }] })).toBeNull();
    expect(bad({ skipped: [null] })).toBeNull();
    expect(bad({ settings: [{ key: "clipLen", value: 15 }] })).not.toBeNull();
    expect(bad({ settings: [{ value: 15 }] })).toBeNull();
    expect(bad({ settings: [{ key: 3, value: 15 }] })).toBeNull();
    expect(bad({ highlightOverrides: [{ themeId: "T01-OP1", start: 12 }] })).not.toBeNull();
    expect(bad({ highlightOverrides: [{ start: 12 }] })).toBeNull();
    expect(bad({ highlightOverrides: [{ themeId: "T01-OP1", start: "12" }] })).toBeNull();
    expect(bad({ ratings: [{ themeId: "T01-OP1", scores: { 2: 3 } }] })).not.toBeNull();
    expect(bad({ ratings: [{ scores: { 2: 3 } }] })).toBeNull();
    expect(bad({ ratings: [{ themeId: "T01-OP1", scores: { 2: 7 } }] })).toBeNull();
    expect(bad({ ratings: {} })).toBeNull();
    const report = { themeId: "T01-OP1", type: "clip", at: 1, auto: false };
    expect(bad({ reports: [report] })).not.toBeNull();
    expect(bad({ reports: [{ ...report, source: "youtube:x" }] })).not.toBeNull();
    expect(bad({ reports: [{ ...report, type: "autre" }] })).toBeNull();
    expect(bad({ reports: [{ ...report, at: "1" }] })).toBeNull();
    expect(bad({ reports: [{ ...report, auto: undefined }] })).toBeNull();
    expect(bad({ reports: [{ ...report, source: 1 }] })).toBeNull();
    expect(bad({ reports: {} })).toBeNull();
  });

  it("rejects history entries that undo could not read", async () => {
    const ok = await valid();
    const entry = (ok.history as Record<string, unknown>[])[0] as Record<string, unknown>;
    const tier = (ok.tiers as Record<string, unknown>[])[0];
    const placement = (ok.placements as Record<string, unknown>[])[0];
    const bad = (e: unknown) => parseBackup(JSON.stringify({ ...ok, history: [e] }));
    expect(entry.kind).toBe("rank");
    expect(bad({ ...entry, kind: "move" })).not.toBeNull();
    expect(bad({ ...entry, kind: undefined })).toBeNull();
    expect(bad({ ...entry, kind: "autre" })).toBeNull();
    expect(bad({ ...entry, themeId: undefined })).toBeNull();
    expect(bad({ ...entry, queueBefore: undefined })).toBeNull();
    expect(bad({ ...entry, queueBefore: { seed: 1 } })).toBeNull();
    expect(bad({ ...entry, before: undefined })).toBeNull();
    expect(bad({ ...entry, after: { themeId: "x" } })).toBeNull();
    expect(bad({ ...entry, skippedBefore: { themeId: 1 } })).toBeNull();
    expect(bad({ ...entry, id: "1" })).toBeNull();
    expect(bad("rank")).toBeNull();
    const del = { id: 2, at: 1, kind: "tier-delete", tier, moved: [placement] };
    expect(bad(del)).not.toBeNull();
    expect(bad({ ...del, tier: { id: "S" } })).toBeNull();
    expect(bad({ ...del, moved: undefined })).toBeNull();
    expect(bad({ ...del, moved: [{ themeId: "x" }] })).toBeNull();
  });

  it("queue: null or a queue state, nothing else", async () => {
    const ok = await valid();
    const queue = ok.queue as Record<string, unknown>;
    expect(parseBackup(JSON.stringify({ ...ok, queue: null }))).not.toBeNull();
    for (const bad of [undefined, 3, "q", [], {}, { ...queue, seed: "1" }, { ...queue, current: 4 }]) {
      expect(parseBackup(JSON.stringify({ ...ok, queue: bad }))).toBeNull();
    }
  });
});

describe("restoreProgress", () => {
  it("puts back the progress only; a tier its placements need comes back", async () => {
    const cur = (await ensureCurrent()) as string;
    await rank(cur, "B");
    const snap = await wipeProgress();
    await saveSetting("clipLen", 15);
    await renameTier("S", "Dieu");
    await db.tiers.delete("B");
    await restoreProgress(snap);
    expect((await db.placements.get(cur))?.tier).toBe("B");
    expect(await db.history.count()).toBe(1);
    expect(await db.meta.get("queue")).toBeDefined();
    expect((await db.tiers.get("B"))?.label).toBe("B");
    expect((await db.tiers.get("S"))?.label).toBe("Dieu");
    expect((await db.settings.get("clipLen"))?.value).toBe(15);
  });
});

describe("replaceWithBackup", () => {
  it("replaces everything and resolves to the state before", async () => {
    const cur = (await ensureCurrent()) as string;
    await rank(cur, "A");
    const before = await exportBackup();
    const other = { ...before, placements: before.placements.map((p) => ({ ...p, tier: "S" })) };
    const returned = await replaceWithBackup(other);
    expect((await db.placements.get(cur))?.tier).toBe("S");
    expect(returned.placements).toEqual(before.placements);
  });
});

describe("wipeProgress", () => {
  it("keeps tiers and settings", async () => {
    const cur = (await ensureCurrent()) as string;
    await rank(cur, "S");
    await renameTier("A", "Top");
    await saveSetting("clipLen", 15);
    const tiers = await db.tiers.toArray();
    const settings = await db.settings.toArray();
    await wipeProgress();
    expect(await db.placements.count()).toBe(0);
    expect(await db.history.count()).toBe(0);
    expect(await db.skipped.count()).toBe(0);
    expect(await db.meta.count()).toBe(0);
    expect(await db.tiers.toArray()).toEqual(tiers);
    expect(await db.settings.toArray()).toEqual(settings);
  });

  it("keeps the ratings: they belong to the openings, not to the tier list", async () => {
    await db.ratings.put({ themeId: "T01-OP1", scores: { 1: 3 } });
    await wipeProgress();
    expect(await db.ratings.count()).toBe(1);
  });

  it("the « à revoir » marks go with the tier list, and come back with it", async () => {
    await db.flags.put({ themeId: "T01-OP1", at: 5 });
    const before = await wipeProgress();
    expect(await db.flags.count()).toBe(0);
    await restoreProgress(before);
    expect(await db.flags.toArray()).toEqual([{ themeId: "T01-OP1", at: 5 }]);
  });

  it("carries the marks; an older backup without them keeps the current ones; a bad one is refused", async () => {
    const data = await valid();
    await db.flags.put({ themeId: "T01-OP1", at: 5 });
    expect((await exportBackup()).flags).toEqual([{ themeId: "T01-OP1", at: 5 }]);
    delete data.flags;
    const old = parseBackup(JSON.stringify(data));
    if (!old) throw new Error("refused");
    await restoreBackup(old);
    expect(await db.flags.count()).toBe(1);
    await restoreBackup({ ...old, flags: [] });
    expect(await db.flags.count()).toBe(0);
    for (const flags of [{}, [{ themeId: "x" }], [{ at: 1 }]])
      expect(parseBackup(JSON.stringify({ ...data, flags }))).toBeNull();
  });

  it("keeps the reports", async () => {
    await db.reports.put({ themeId: "T01-OP1", type: "version", at: 1, auto: false });
    await wipeProgress();
    expect(await db.reports.count()).toBe(1);
  });

  it("restore brings back placements, queue and history", async () => {
    const cur = (await ensureCurrent()) as string;
    await rank(cur, "S");
    const before = {
      placements: await db.placements.toArray(),
      queue: await db.meta.get("queue"),
      history: await db.history.toArray(),
    };
    const snap = await wipeProgress();
    await restoreBackup(snap);
    expect(await db.placements.toArray()).toEqual(before.placements);
    expect(await db.meta.get("queue")).toEqual(before.queue);
    expect(await db.history.toArray()).toEqual(before.history);
  });
});
