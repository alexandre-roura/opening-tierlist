import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Backup } from "../db/backup";
import type { FileHandle, SaveResult } from "./file";
import { createSaver, RETRY_MS, type Status, WRITE_DELAY_MS } from "./saver";

/** The data is one number; a save takes 100 ms and logs the number it wrote. */
function setup() {
  const s = {
    data: 0,
    chosen: true,
    result: "ok" as SaveResult["kind"],
    written: [] as number[],
    running: 0,
    overlap: false,
    marked: [] as string[],
    status: [] as Status["kind"][],
  };
  const saver = createSaver({
    target: async () => (s.chosen ? { pick: "p", handle: {} as FileHandle, exportedAt: null } : undefined),
    read: async () => ({ exportedAt: String(s.data) }) as Backup,
    save: async (_h, next) => {
      s.overlap ||= s.running > 0;
      s.running++;
      await new Promise((r) => setTimeout(r, 100));
      s.running--;
      if (s.result !== "ok") return { kind: s.result } as SaveResult;
      s.written.push(Number(next.exportedAt));
      return { kind: "ok", exportedAt: next.exportedAt };
    },
    markSaved: async (_p, at) => void s.marked.push(at),
    lock: (fn) => fn(),
    onStatus: (x) => s.status.push(x.kind),
  });
  const change = () => {
    s.data++;
    saver.changed();
  };
  return { s, saver, change, last: () => s.status.at(-1) };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("createSaver", () => {
  it("groups the changes in one write, at most WRITE_DELAY_MS after the first", async () => {
    const { s, change, last } = setup();
    change();
    await wait(WRITE_DELAY_MS - 100);
    change();
    change();
    expect(last()).toBe("pending");
    expect(s.written).toEqual([]);
    await wait(200);
    expect(s.written).toEqual([3]);
    expect(s.marked).toEqual(["3"]);
    expect(last()).toBe("ok");
  });

  it("a change made during a write is written next, never at the same time", async () => {
    const { s, saver, change, last } = setup();
    change();
    void saver.flush();
    await wait(50);
    change();
    saver.hurry();
    await wait(60);
    expect(s.written).toEqual([1]);
    await wait(200);
    expect(s.written).toEqual([1, 2]);
    expect(s.overlap).toBe(false);
    expect(last()).toBe("ok");
  });

  it("is not « ok » while a later change waits", async () => {
    const { saver, change, last } = setup();
    const saving = saver.flush();
    await wait(50);
    change();
    await wait(60);
    await saving;
    expect(last()).toBe("pending");
    await wait(WRITE_DELAY_MS + 200);
    expect(last()).toBe("ok");
  });

  it("a short failure stays unseen, a lasting one shows, then it recovers alone", async () => {
    const { s, change, last } = setup();
    s.result = "failed";
    change();
    await wait(WRITE_DELAY_MS + 100);
    expect(last()).toBe("pending");
    await wait(RETRY_MS[0] + 100);
    expect(last()).toBe("failed");
    s.result = "ok";
    await wait(RETRY_MS[1] + 100);
    expect(s.written).toEqual([1]);
    expect(last()).toBe("ok");
  });

  it("a pause stays shown while the game goes on, and ends at the next check", async () => {
    const { s, saver, change, last } = setup();
    s.result = "permission";
    await Promise.all([saver.flush(), wait(100)]);
    expect(last()).toBe("permission");
    s.status.length = 0;
    change();
    await wait(WRITE_DELAY_MS + 100);
    expect(s.status).toEqual(["permission"]);
    s.result = "ok";
    saver.recheck();
    await wait(100);
    expect(s.written).toEqual([1]);
    expect(last()).toBe("ok");
  });

  it("no file: nothing is written", async () => {
    const { s, saver, last } = setup();
    s.chosen = false;
    await Promise.all([saver.flush(), wait(100)]);
    expect(s.written).toEqual([]);
    expect(last()).toBe("off");
  });
});
