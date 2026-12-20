import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// Same rules as game.spec.ts: no real video nor cover, and always ?mute.
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

async function setup(page: Page) {
  await page.route("https://v.animethemes.moe/**", (route) =>
    route.fulfill({ status: 200, headers: { "content-type": "video/webm" }, body: CLIP }),
  );
  await page.route("https://a.animethemes.moe/**", (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/^https:\/\/www\.youtube(-nocookie)?\.com\//, (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.route("https://s4.anilist.co/**", (route) =>
    route.fulfill({ status: 200, headers: { "content-type": "image/png" }, body: PIXEL }),
  );
  await page.goto("partie?mute");
  await expect(title(page)).toBeVisible();
}

const title = (page: Page) => page.locator("[data-drag-handle] h1");
const field = (page: Page) => page.getByRole("combobox", { name: "Rechercher un opening classé" });
const options = (page: Page) => page.getByRole("option");

/** Ranks the opening on screen and returns its song. */
async function rankOne(page: Page, tier: string) {
  const song = (await title(page).textContent()) ?? "";
  await page.getByRole("button", { name: `Classer en ${tier}` }).click();
  await expect(page.locator(`[data-tier="${tier}"] [data-theme-id]`)).toHaveCount(1);
  await expect(title(page)).not.toHaveText(song);
  return song;
}

test.describe("desktop", { tag: "@desktop" }, () => {
  test("/ finds a ranked opening and Enter replays it, the video going on meanwhile", async ({ page }) => {
    await setup(page);
    const first = await rankOne(page, "A");
    const current = (await title(page).textContent()) ?? "";

    await page.keyboard.press("/");
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue("");
    // The opening on screen is not ranked: the search does not know it.
    const ranked = await page.locator("[data-theme-id]").getAttribute("data-theme-id");
    await page.keyboard.type(current);
    await expect(field(page)).toHaveValue(current);
    await expect(page.locator(`[data-found]:not([data-found="${ranked}"])`)).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("zzzz");
    await expect(page.getByText("Aucun résultat")).toBeVisible();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(first.toUpperCase());
    await expect(options(page)).toHaveCount(1);
    await expect(options(page)).toContainText(first);
    await expect(page.locator("[data-theme-id]")).toHaveCount(1);
    expect(await page.locator("video").evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);

    await page.keyboard.press("Enter");
    await expect(field(page)).toHaveCount(0);
    await expect(title(page)).toHaveText(first);
    await page.keyboard.press("Escape");
    await expect(title(page)).toHaveText(current);
  });

  test("scrolled down, the search opens in view; a press outside closes it", async ({ page }) => {
    await setup(page);
    await rankOne(page, "S");
    await page.addStyleTag({ content: "main { padding-bottom: 1500px; }" });
    await page.evaluate(() => scrollTo(0, 900));
    await page.keyboard.press("/");
    await expect(field(page)).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => scrollY)).toBe(900);
    await page.mouse.click(40, 600);
    await expect(field(page)).toHaveCount(0);
  });
});

test.describe("mobile", { tag: "@mobile" }, () => {
  test("the magnifier opens it, the results stay above the virtual keyboard, a tap replays", async ({
    page,
  }) => {
    await setup(page);
    const songs = [];
    for (const tier of ["S", "A", "B", "C", "D"]) songs.push(await rankOne(page, tier));
    await page.getByRole("button", { name: "Rechercher" }).tap();
    await expect(field(page)).toBeFocused();
    // Playwright has no virtual keyboard: the visual viewport shrinks as it would.
    await page.evaluate(() => {
      const vv = window.visualViewport as VisualViewport;
      Object.defineProperty(vv, "height", { get: () => 300 });
      vv.dispatchEvent(new Event("resize"));
    });
    await field(page).fill("a");
    await expect(options(page).first()).toBeVisible();
    const box = await page.locator("search").boundingBox();
    if (!box) throw new Error("not visible");
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
    expect(box.y + box.height).toBeLessThanOrEqual(300);

    await field(page).fill(songs[2] ?? "");
    await options(page).first().tap();
    await expect(field(page)).toHaveCount(0);
    await expect(title(page)).toHaveText(songs[2] ?? "");
  });
});
