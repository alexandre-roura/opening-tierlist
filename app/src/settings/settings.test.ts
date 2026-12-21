import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/db";
import { DEFAULT_SETTINGS, readSettings, saveSetting, saveSettingNow } from "./settings";

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("readSettings", () => {
  it("defaults when empty: unseen series, classics only", () => {
    expect(readSettings([])).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.unseen).toBe("classics");
  });

  it("keeps valid values", () => {
    expect(
      readSettings([
        { key: "clipLen", value: 15 },
        { key: "startMode", value: "intro" },
        { key: "unseen", value: "all" },
      ]),
    ).toEqual({ ...DEFAULT_SETTINGS, clipLen: 15, startMode: "intro", unseen: "all" });
  });

  it("invalid values fall back", () => {
    expect(
      readSettings([
        { key: "clipLen", value: 17 },
        { key: "startMode", value: "loud" },
        { key: "sound", value: { volume: 7, muted: 1 } },
        { key: "unseen", value: "some" },
        { key: "other", value: 1 },
      ]),
    ).toEqual(DEFAULT_SETTINGS);
  });
});

describe("saveSetting", () => {
  it("persists", async () => {
    await saveSetting("clipLen", 30);
    expect(readSettings(await db.settings.toArray()).clipLen).toBe(30);
  });

  it("persists the sound", async () => {
    await saveSetting("sound", { volume: 0.4, muted: true });
    expect(readSettings(await db.settings.toArray()).sound).toEqual({ volume: 0.4, muted: true });
  });
});

describe("saveSettingNow", () => {
  it("persists, committed before it returns", async () => {
    const commit = vi.spyOn(IDBTransaction.prototype, "commit");
    saveSettingNow("sound", { volume: 0.2, muted: false });
    expect(commit).toHaveBeenCalledOnce();
    commit.mockRestore();
    expect(readSettings(await db.settings.toArray()).sound).toEqual({ volume: 0.2, muted: false });
  });
});
