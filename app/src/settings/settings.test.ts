import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../db/db";
import { readSettings, saveSetting } from "./settings";

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("readSettings", () => {
  it("defaults when empty", () => {
    expect(readSettings([])).toEqual({ clipLen: 25, startMode: "clip" });
  });

  it("keeps valid values", () => {
    expect(
      readSettings([
        { key: "clipLen", value: 15 },
        { key: "startMode", value: "intro" },
      ]),
    ).toEqual({ clipLen: 15, startMode: "intro" });
  });

  it("invalid values fall back", () => {
    expect(
      readSettings([
        { key: "clipLen", value: 17 },
        { key: "startMode", value: "loud" },
        { key: "other", value: 1 },
      ]),
    ).toEqual({ clipLen: 25, startMode: "clip" });
  });
});

describe("saveSetting", () => {
  it("persists", async () => {
    await saveSetting("clipLen", 30);
    expect(readSettings(await db.settings.toArray()).clipLen).toBe(30);
  });
});
