import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import catalog from "../../catalog/catalog.json" with { type: "json" };

// The next opening is fetched ahead, and nothing on the page tells which one. Silent clip for every video, ?mute.
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

const MIRROR = "https://mirror.test/media/";

/** Opens the game; resolves to the files requested so far, in order (kept up to date). `mirror`: as once deployed. */
async function setup(page: Page, mirror = true): Promise<string[]> {
  const files: string[] = [];
  if (mirror)
    await page.route("**/src/game/usePlayer.ts*", async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace("import.meta.env.VITE_MEDIA_BASE", () => `"${MIRROR}"`);
      return route.fulfill({ response: res, body });
    });
  await page.route(/^https:\/\/(v\.animethemes\.moe|mirror\.test)\//, (route) => {
    const url = route.request().url();
    if (!files.includes(url)) files.push(url);
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? "");
    const start = Number(range?.[1] ?? 0);
    const end = range?.[2] ? Math.min(Number(range[2]), CLIP.length - 1) : CLIP.length - 1;
    return route.fulfill({
      status: range ? 206 : 200,
      headers: {
        "content-type": "video/webm",
        "accept-ranges": "bytes",
        ...(range ? { "content-range": `bytes ${start}-${end}/${CLIP.length}` } : {}),
      },
      body: CLIP.subarray(start, end + 1),
    });
  });
  await page.route(/^https:\/\/(a\.animethemes\.moe|www\.youtube(-nocookie)?\.com)\//, (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.route("https://s4.anilist.co/**", (route) =>
    route.fulfill({ status: 200, headers: { "content-type": "image/png" }, body: PIXEL }),
  );
  // Always the same draw (the queue's seed), so a title never matches by chance.
  await page.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = ((a: Uint32Array<ArrayBuffer>) =>
      a instanceof Uint32Array && a.length === 1 ? a.fill(7) : random(a)) as typeof crypto.getRandomValues;
  });
  await page.goto("partie?mute");
  await expect(page.locator("[data-drag-handle] h1")).toBeVisible();
  return files;
}

const shown = (page: Page) =>
  page.locator("[data-drag-handle] video").evaluate((v: HTMLVideoElement) => v.currentSrc);
const themeOf = (url: string) => {
  const theme = catalog.themes.find((t) => `${MIRROR}${encodeURIComponent(t.id)}.webm` === url);
  if (!theme) throw new Error(`not in the catalog: ${url}`);
  return theme;
};

test.describe("desktop", { tag: "@desktop" }, () => {
  test("the next opening is fetched ahead, and the page does not give it away", async ({ page }) => {
    const files = await setup(page);
    for (const key of ["1", "ArrowRight"]) {
      const now = await shown(page);
      await expect.poll(() => files.at(-1), { timeout: 15_000 }).not.toBe(now);
      const next = files.at(-1) as string;
      const theme = themeOf(next);

      await expect(page.locator("video")).toHaveCount(1);
      const html = await page.content();
      for (const clue of [next, theme.id, theme.thumb, theme.anime.cover]) expect(html).not.toContain(clue);
      await expect(page.locator("body")).not.toContainText(theme.song.title);

      await page.keyboard.press(key);
      await expect.poll(() => shown(page)).not.toBe(now);
      expect(files.slice(0, files.indexOf(next) + 1)).toContain(await shown(page));
    }
  });

  test("without the mirror, nothing is asked of AnimeThemes ahead", async ({ page }) => {
    const files = await setup(page, false);
    await expect.poll(() => files.length).toBeGreaterThan(0);
    await page.waitForTimeout(4000);
    expect(files).toEqual([await shown(page)]);
  });

  test("a replay fetches nothing ahead", async ({ page }) => {
    const files = await setup(page);
    await page.keyboard.press("1");
    const tile = page.locator('[data-tier="S"] [data-theme-id]');
    await expect(tile).toHaveCount(1);
    // at its size: before, the board cuts its edges and Playwright scrolls to it
    await expect(tile).not.toHaveClass(/fresh/);
    await tile.click();
    await expect(page.getByText("Réécoute · classé en")).toBeVisible();
    const before = files.length;
    await page.waitForTimeout(3000);
    expect(files.length).toBe(before);
  });
});
