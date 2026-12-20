import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Backup, parseBackup } from "../db/backup";
import { canAutosave, type FileHandle, saveTo } from "./file";

const data = (n: number, exportedAt = "2026-12-19T20:00:00.000Z"): Backup => ({
  app: "opening-tierlist",
  schemaVersion: 1,
  exportedAt,
  tiers: [{ id: "S", label: "S", order: "a0", color: "red" }],
  placements: Array.from({ length: n }, (_, i) => ({
    themeId: `é${i}`,
    tier: "S",
    order: "a0",
    snapshot: { song: "é", anime: "x", thumb: "t" },
  })),
  history: [],
  skipped: [],
  queue: null,
  settings: [],
  highlightOverrides: [],
});

const boom = (name: string) => Object.assign(new Error(name), { name });

/** A file whose content changes at `close()` only, as the real one. */
function fakeFile(content = "") {
  const state = {
    content,
    permission: "granted" as PermissionState,
    missing: false,
    failAt: null as null | "create" | "write" | "close",
    error: "QuotaExceededError",
    aborted: 0,
  };
  const step = (at: typeof state.failAt) => {
    if (state.failAt === at) throw boom(state.error);
  };
  const handle = {
    name: "a.json",
    queryPermission: async () => state.permission,
    getFile: async () => {
      if (state.missing) throw boom("NotFoundError");
      return { size: new TextEncoder().encode(state.content).length, text: async () => state.content };
    },
    createWritable: async () => {
      step("create");
      let next = "";
      return {
        write: async (b: Blob) => {
          step("write");
          next = await b.text();
        },
        close: async () => {
          step("close");
          state.content = next;
        },
        abort: async () => {
          state.aborted++;
        },
      };
    },
  } as unknown as FileHandle;
  return { state, handle };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  return () => vi.restoreAllMocks();
});

describe("saveTo", () => {
  it("writes the same text as the export, which the import reads back", async () => {
    const { state, handle } = fakeFile();
    expect(await saveTo(handle, data(3), null)).toEqual({ kind: "ok", exportedAt: data(3).exportedAt });
    expect(state.content).toBe(JSON.stringify(data(3), null, 2));
    expect(parseBackup(state.content)).toEqual(data(3));
  });

  it("without the permission, nothing is read nor written", async () => {
    const { state, handle } = fakeFile("avant");
    state.permission = "prompt";
    expect(await saveTo(handle, data(3), null, true)).toEqual({ kind: "permission" });
    expect(state.content).toBe("avant");
  });

  it.each(["create", "write", "close"] as const)("an error at %s keeps the good file", async (failAt) => {
    const good = JSON.stringify(data(3), null, 2);
    const { state, handle } = fakeFile(good);
    state.failAt = failAt;
    expect(await saveTo(handle, data(4), data(3).exportedAt)).toEqual({ kind: "failed" });
    expect(state.content).toBe(good);
    expect(state.aborted).toBe(failAt === "create" ? 0 : 1);
  });

  it("a deleted or moved file is missing, not saved", async () => {
    const { state, handle } = fakeFile();
    state.missing = true;
    expect(await saveTo(handle, data(1), null)).toEqual({ kind: "missing" });
  });

  it("a fuller file is kept, unless forced", async () => {
    const full = JSON.stringify(data(42), null, 2);
    const { state, handle } = fakeFile(full);
    expect(await saveTo(handle, data(0), data(42).exportedAt)).toEqual({
      kind: "fuller",
      inFile: 42,
      here: 0,
    });
    expect(state.content).toBe(full);
    expect((await saveTo(handle, data(0), null, true)).kind).toBe("ok");
    expect(parseBackup(state.content)?.placements).toEqual([]);
  });
});

describe("canAutosave", () => {
  beforeEach(() => () => vi.unstubAllGlobals());

  it("needs the API, and a computer", () => {
    expect(canAutosave()).toBe(false);
    vi.stubGlobal("showSaveFilePicker", () => {});
    expect(canAutosave()).toBe(true);
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Linux; Android 16; Pixel 7) Chrome/145 Mobile" });
    expect(canAutosave()).toBe(false);
  });
});
