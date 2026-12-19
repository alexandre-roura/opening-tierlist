import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { putReport, toggleReport } from "./reports";

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("reports", () => {
  it("keeps one report per opening and type, the latest", async () => {
    await putReport({ themeId: "a", type: "video", at: 1, auto: false });
    await putReport({ themeId: "a", type: "video", at: 2, auto: true, source: "x" });
    await putReport({ themeId: "a", type: "clip", at: 3, auto: false });
    await putReport({ themeId: "b", type: "video", at: 4, auto: false });
    expect(await db.reports.count()).toBe(3);
    expect(await db.reports.get(["a", "video"])).toEqual({
      themeId: "a",
      type: "video",
      at: 2,
      auto: true,
      source: "x",
    });
  });

  it("toggleReport reports, then takes it back; each way can be undone", async () => {
    const on = await toggleReport("a", "version", "youtube:abc", 5);
    const row = { themeId: "a", type: "version", at: 5, auto: false, source: "youtube:abc" };
    expect(on.on).toBe(true);
    expect(await db.reports.toArray()).toEqual([row]);
    await on.undo();
    expect(await db.reports.count()).toBe(0);

    await toggleReport("a", "version", "youtube:abc", 5);
    const off = await toggleReport("a", "version");
    expect(off.on).toBe(false);
    expect(await db.reports.count()).toBe(0);
    await off.undo();
    expect(await db.reports.toArray()).toEqual([row]);
  });

  it("without a known source, the field is absent", async () => {
    await toggleReport("a", "clip", undefined, 1);
    expect(await db.reports.toArray()).toEqual([{ themeId: "a", type: "clip", at: 1, auto: false }]);
  });
});
