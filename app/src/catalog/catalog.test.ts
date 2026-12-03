import { loadCatalog, resolveId } from "./catalog";

describe("loadCatalog", () => {
  it("indexes themes by id", () => {
    const { byId } = loadCatalog();
    expect(byId.get("TokyoGhoul-OP1")?.song.title).toBe("unravel");
  });

  it("every theme has unique id and wave in waves", () => {
    const raw = loadCatalog();
    const ids = raw.themes.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(raw.themes).toHaveLength(6);
    for (const t of raw.themes) expect([1]).toContain(t.wave);
  });
});

describe("resolveId", () => {
  it("follows alias chain", () => {
    expect(resolveId("a", { a: "b", b: "c" })).toBe("c");
  });

  it("stops on cycle", () => {
    expect(["a", "b"]).toContain(resolveId("a", { a: "b", b: "a" }));
  });
});
