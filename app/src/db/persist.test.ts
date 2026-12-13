import { afterEach, describe, expect, it, vi } from "vitest";
import { askPersistentStorage, resetPersistAsk } from "./persist";

afterEach(() => {
  resetPersistAsk();
  vi.unstubAllGlobals();
});

describe("askPersistentStorage", () => {
  it("asks once, only when the storage is not persistent yet", async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    const persisted = vi.fn(() => Promise.resolve(false));
    vi.stubGlobal("navigator", { storage: { persist, persisted } });
    await askPersistentStorage();
    await askPersistentStorage();
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("does nothing when already persistent", async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal("navigator", { storage: { persist, persisted: () => Promise.resolve(true) } });
    await askPersistentStorage();
    expect(persist).not.toHaveBeenCalled();
  });

  it("is harmless without the Storage API or when it throws", async () => {
    vi.stubGlobal("navigator", {});
    await expect(askPersistentStorage()).resolves.toBeUndefined();
    resetPersistAsk();
    vi.stubGlobal("navigator", { storage: { persisted: () => Promise.reject(new Error("x")) } });
    await expect(askPersistentStorage()).resolves.toBeUndefined();
  });
});
