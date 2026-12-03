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

  it("queue: null or a queue state, nothing else", async () => {
    const ok = await valid();
    const queue = ok.queue as Record<string, unknown>;
    expect(parseBackup(JSON.stringify({ ...ok, queue: null }))).not.toBeNull();
    for (const bad of [undefined, 3, "q", [], {}, { ...queue, seed: "1" }, { ...queue, current: 4 }]) {
      expect(parseBackup(JSON.stringify({ ...ok, queue: bad }))).toBeNull();
    }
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
