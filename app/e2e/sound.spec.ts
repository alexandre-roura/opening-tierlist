import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// Nothing real is fetched, and the page always runs with ?mute: what is checked is the volume and the stored row.
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));

async function setup(page: Page) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  // Range requests honoured, so the media element can seek.
  await page.route("https://v.animethemes.moe/**", (route) => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? "");
    const start = Number(range?.[1] ?? 0);
    const end = Math.min(Number(range?.[2] || CLIP.length), CLIP.length - 1);
    return route.fulfill({
      status: range ? 206 : 200,
      headers: {
        "content-type": "video/webm",
        "accept-ranges": "bytes",
        ...(range && { "content-range": `bytes ${start}-${end}/${CLIP.length}` }),
      },
      body: CLIP.subarray(start, end + 1),
    });
  });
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

/** The level shown on the screen during the presses. */
const level = (page: Page) => page.locator("[data-volume-hint]");
const unmute = (page: Page) => page.getByRole("button", { name: "Rétablir le son" });

test.describe("sound and ±5 s keys", { tag: "@desktop" }, () => {
  test("up, down and M change the volume, show it and store it", async ({ page }) => {
    await setup(page);
    await page.keyboard.press("ArrowDown");
    await expect(level(page)).toHaveText("90 %");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(level(page)).toHaveText("70 %");
    await expect.poll(() => videoVolume(page)).toBe(0.7);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await expect(level(page)).toHaveCount(0);

    await page.keyboard.press("m");
    await expect(level(page)).toHaveText("0 %");
    await expect(unmute(page)).toBeVisible();
    await page.reload();
    await expect(unmute(page)).toBeVisible();
    await unmute(page).click();
    await expect(unmute(page)).toHaveCount(0);
    await expect(level(page)).toHaveText("70 %");
  });

  test("once the player floats, the arrows scroll the page again", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 560 });
    await setup(page);
    await page.keyboard.press("End");
    const floats = () =>
      card(page).evaluate((el) => getComputedStyle(el.parentElement as HTMLElement).position === "fixed");
    await expect.poll(floats).toBe(true);
    const y = () => page.evaluate(() => scrollY);
    await page.waitForTimeout(300);
    const before = await y();
    await page.keyboard.press("ArrowUp");
    await expect.poll(y).toBeLessThan(before);
    await expect(level(page)).toHaveCount(0);
    await page.keyboard.press("m");
    await expect(unmute(page)).toBeVisible();
  });

  test("in fullscreen, the keys work from the volume slider too, and the mute stays in sight", async ({
    page,
  }) => {
    await setup(page);
    await enterFullscreen(page);
    await slider(page).fill("0.35");
    await slider(page).focus();
    await page.keyboard.press("ArrowUp");
    await expect(slider(page)).toHaveValue("0.4");
    await expect(level(page)).toHaveText("40 %");
    await page.keyboard.press("m");
    await expect(slider(page)).toHaveValue("0");
    await expect(unmute(page)).toBeVisible();
    await page.keyboard.press("m");
    await expect(slider(page)).toHaveValue("0.4");
  });

  test("J and L move 5 s whatever has the focus, and never rank", async ({ page }) => {
    await setup(page);
    const first = (await title(page).textContent()) ?? "";
    await page.getByRole("button", { name: "Complet" }).click();
    const time = () =>
      card(page)
        .locator("video")
        .evaluate((v: HTMLVideoElement) => v.currentTime);
    await expect.poll(time).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    const bar = page.getByRole("slider", { name: "Position dans la vidéo" });
    await bar.focus();
    const before = Number(await bar.getAttribute("aria-valuenow"));
    await page.keyboard.press("l");
    await page.keyboard.press("l");
    await expect(card(page)).toContainText("+10 s");
    await expect(bar).toHaveAttribute("aria-valuenow", String(before + 10));
    await page.keyboard.press("j");
    await expect(card(page)).toContainText("−5 s");
    await expect(bar).toHaveAttribute("aria-valuenow", String(before + 5));
    await expect(title(page)).toHaveText(first);
  });
});

test("a stored mute shows on the phone, and a tap lifts it", { tag: "@mobile" }, async ({ page }) => {
  await setup(page);
  await store(page, { volume: 0.6, muted: true });
  await page.reload();
  const box = await unmute(page).boundingBox();
  expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(40);
  await unmute(page).tap();
  await expect(level(page)).toHaveText("60 %");
  await expect(unmute(page)).toHaveCount(0);
});
