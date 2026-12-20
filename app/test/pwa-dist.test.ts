import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let out = "";

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), "openings-dist-"));
  // Le script JS de Vite lancé par Node : marche aussi sous Windows (pas de .bin/vite exécutable).
  execFileSync(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "build", "--outDir", out, "--emptyOutDir"],
    {
      stdio: "pipe",
    },
  );
}, 60_000);

afterAll(() => {
  if (out) rmSync(out, { recursive: true, force: true });
});

describe("build PWA", () => {
  it("expose un manifeste complet", () => {
    const m = JSON.parse(readFileSync(join(out, "manifest.webmanifest"), "utf8"));
    expect(m.name).toBe("Tier list Openings");
    expect(m.start_url).toBe("/opening-tierlist/");
    expect(m.scope).toBe("/opening-tierlist/");
    expect(m.icons).toHaveLength(3);
    expect(m.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
    for (const i of m.icons) expect(existsSync(join(out, i.src))).toBe(true);
  });

  it("génère le service worker", () => {
    expect(existsSync(join(out, "sw.js"))).toBe(true);
  });

  it("une nouvelle version prend la main et recharge la page d'elle-même", () => {
    const sw = readFileSync(join(out, "sw.js"), "utf8");
    expect(sw).toMatch(/skipWaiting/);
    expect(sw).toMatch(/clientsClaim/);
    const js = readdirSync(join(out, "assets"))
      .filter((f) => f.endsWith(".js"))
      .map((f) => readFileSync(join(out, "assets", f), "utf8"))
      .join("\n");
    // registerSW du module virtuel : recharge à l'activation du nouveau service worker (controlling)
    expect(js).toMatch(/controlling/);
  });

  it("copie index.html vers 404.html", () => {
    expect(readFileSync(join(out, "404.html"), "utf8")).toBe(readFileSync(join(out, "index.html"), "utf8"));
  });

  it("ne précache aucune vidéo, et n'en livre qu'une : l'extrait du critère Visuel", () => {
    const sw = readFileSync(join(out, "sw.js"), "utf8");
    expect(sw).not.toMatch(/\.(webm|mp4)\b/);
    const files = readdirSync(out, { recursive: true }).map(String);
    const videos = files.filter((f) => /\.(webm|mp4)$/.test(f));
    expect(videos.sort()).toEqual([
      expect.stringMatching(/^assets[\\/]coherence-[\w-]+\.mp4$/),
      expect.stringMatching(/^assets[\\/]visuel-[\w-]+\.webm$/),
    ]);
  });
});
