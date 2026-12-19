import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// Nothing real is fetched, and the page always runs with ?mute: what is checked is the volume and the stored row.
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));

async function setup(page: Page) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.route("https://v.animethemes.moe/**", (route) =>
    route.fulfill({ status: 200, headers: { "content-type": "video/webm" }, body: CLIP }),
  );
  await page.goto("partie?mute");
  await expect(title(page)).toBeVisible();
}

const card = (page: Page) => page.locator("[data-drag-handle]");
const title = (page: Page) => card(page).locator("h1");
const slider = (page: Page) => page.getByRole("slider", { name: "Volume" });
const videoVolume = (page: Page) =>
  card(page)
    .locator("video")
    .evaluate((v: HTMLVideoElement) => v.volume);

async function enterFullscreen(page: Page) {
  await card(page).getByRole("button", { name: "Plein écran" }).click();
  await expect(slider(page)).toBeVisible();
}

/** Writes the stored sound directly, as an old or damaged database would hold it. */
const store = (page: Page, value: unknown) =>
  page.evaluate(
    (v) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("opening-tierlist");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("settings", "readwrite");
          tx.objectStore("settings").put({ key: "sound", value: v });
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    value,
  );

test.describe("remembered sound", { tag: "@desktop" }, () => {
  test("the volume survives an immediate reload and the next opening", async ({ page }) => {
    await setup(page);
    await enterFullscreen(page);
    await expect(slider(page)).toHaveValue("1");
    await slider(page).fill("0.35");
    // Left at once, well before the delayed write (`page.reload()` is slow enough to let it through).
    await Promise.all([page.waitForEvent("load"), page.evaluate(() => location.reload())]);

    await expect.poll(() => videoVolume(page)).toBe(0.35);
    const first = (await title(page).textContent()) ?? "";
    await card(page).getByRole("button", { name: "Passer" }).click();
    await expect(title(page)).not.toHaveText(first);
    await expect.poll(() => videoVolume(page)).toBe(0.35);
    await enterFullscreen(page);
    await expect(slider(page)).toHaveValue("0.35");
  });

  test("a mute survives leaving the page through a link", async ({ page }) => {
    await setup(page);
    await enterFullscreen(page);
    await slider(page).fill("0");
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.exitFullscreen().catch(() => {}));
    await page.getByRole("link", { name: "Liste" }).first().click();
    await expect(card(page)).toHaveCount(0);
    await page.goto("partie?mute");
    await enterFullscreen(page);
    await expect(slider(page)).toHaveValue("0");
  });

  test("a damaged value falls back to full volume", async ({ page }) => {
    await setup(page);
    await store(page, { volume: "fort", muted: 3 });
    await page.reload();
    await expect.poll(() => videoVolume(page)).toBe(1);
    await enterFullscreen(page);
    await expect(slider(page)).toHaveValue("1");
  });
});
