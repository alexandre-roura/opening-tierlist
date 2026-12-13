import { loadCatalog, resolveId, resolveThumb } from "./catalog";
import type { Catalog, Theme } from "./types";

describe("loadCatalog", () => {
  it("indexes themes by id", () => {
    const { byId } = loadCatalog();
    expect(byId.get("TokyoGhoul-OP1")?.song.title).toBe("unravel");
  });

  it("every theme has unique id and wave in waves", () => {
    const raw = loadCatalog();
    const ids = raw.themes.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(raw.themes.length).toBeGreaterThan(0);
    for (const t of raw.themes) {
      expect(t.wave).toBeGreaterThanOrEqual(1);
      expect(t.thumb).not.toBe("");
      expect(t.thumb.startsWith("thumbs/")).toBe(false);
    }
  });
});

describe("resolveThumb", () => {
  const theme = { thumb: "thumbs/A-OP1.webp", anime: { cover: "https://cover" } } as Theme;

  it("maps a pipeline thumb to its served url", () => {
    expect(resolveThumb(theme, { "../../../catalog/thumbs/A-OP1.webp": "/assets/A-OP1-x.webp" })).toBe(
      "/assets/A-OP1-x.webp",
    );
  });

  it("falls back to the cover when the file is missing", () => {
    expect(resolveThumb(theme, {})).toBe("https://cover");
  });

  it("keeps remote urls", () => {
    expect(resolveThumb({ ...theme, thumb: "https://x/y.jpg" } as Theme, {})).toBe("https://x/y.jpg");
  });

  it("loadCatalog resolves every thumb", () => {
    const raw: Catalog = {
      schemaVersion: 1,
      generatedAt: "",
      waves: [1],
      aliases: {},
      themes: [{ ...theme, id: "A-OP1" } as Theme],
    };
    expect(loadCatalog(raw, {}).byId.get("A-OP1")?.thumb).toBe("https://cover");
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
