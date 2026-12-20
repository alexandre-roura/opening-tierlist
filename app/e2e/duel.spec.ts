import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// Same isolation as game.spec.ts: a silent local clip for every video, a 1×1 PNG for every cover, no YouTube,
// and the page always runs with ?mute.
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

async function setup(page: Page) {
  await page.route("https://v.animethemes.moe/**", (route) => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? "");
    if (!range) {
      return route.fulfill({
        status: 200,
        headers: { "content-type": "video/webm", "accept-ranges": "bytes" },
        body: CLIP,
      });
    }
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), CLIP.length - 1) : CLIP.length - 1;
    return route.fulfill({
      status: 206,
      headers: {
        "content-type": "video/webm",
        "accept-ranges": "bytes",
        "content-range": `bytes ${start}-${end}/${CLIP.length}`,
      },
      body: CLIP.subarray(start, end + 1),
    });
  });
  await page.route("https://a.animethemes.moe/**", (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/^https:\/\/www\.youtube(-nocookie)?\.com\//, (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.route("https://s4.anilist.co/**", (route) =>
    route.fulfill({ status: 200, headers: { "content-type": "image/png" }, body: PIXEL }),
  );
  await page.goto("partie?mute");
  await expect(gameTitle(page)).toBeVisible();
}

const gameTitle = (page: Page) => page.locator("[data-drag-handle] h1");
const tiles = (page: Page) => page.locator('main [data-tier="S"] [data-theme-id]');
const duels = (page: Page) => page.getByRole("dialog", { name: "Duel S" });
const songs = (page: Page) => duels(page).getByRole("heading", { level: 3 });
const toast = (page: Page) => page.locator('[role="status"]:not([id^="DndLiveRegion"])');

const titlesOf = (page: Page) => tiles(page).locator("span").allTextContents();

/** Ranks `n` openings in S. */
async function rankInS(page: Page, n: number) {
  for (let i = 1; i <= n; i++) {
    const before = (await gameTitle(page).textContent()) ?? "";
    await page.getByRole("button", { name: "Classer en S" }).click();
    await expect(tiles(page)).toHaveCount(i);
    await expect(gameTitle(page)).not.toHaveText(before);
  }
}

async function openDuels(page: Page) {
  await page.getByRole("button", { name: "Duel", exact: true }).click();
  await page.getByRole("menuitem", { name: "S" }).click();
  await expect(songs(page)).toHaveCount(2);
}

/** Every video of the page that plays: [the game's, the left one, the right one]. */
const playing = (page: Page) =>
  page.evaluate(() =>
    ["[data-drag-handle] video", "[data-side=left] video", "[data-side=right] video"].map((s) => {
      const v = document.querySelector<HTMLVideoElement>(s);
      return v !== null && !v.paused;
    }),
  );

test.describe("desktop", { tag: "@desktop" }, () => {
  test("puts a tier in order with ← and →, then takes it back", async ({ page }) => {
    await setup(page);
    await rankInS(page, 4);
    const before = await titlesOf(page);
    const gameTime = () =>
      page.evaluate(
        () => document.querySelector<HTMLVideoElement>("[data-drag-handle] video")?.currentTime ?? 0,
      );
    await expect.poll(() => playing(page)).toEqual([true, false, false]);
    // At its clip already, not still loading: opening the duel then leaves its time alone. An element that has loaded
    // nothing yet already answers the time asked for, so its frames are looked at too.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const v = document.querySelector<HTMLVideoElement>("[data-drag-handle] video");
          return v !== null && v.readyState >= 2 && !v.seeking && v.currentTime > 0;
        }),
      )
      .toBe(true);
    await openDuels(page);
    await expect.poll(() => playing(page)).toEqual([false, true, false]);
    const stopped = await gameTime();

    // The other video: one click, and only one plays.
    await duels(page)
      .locator('[data-side="right"]')
      .getByRole("button", { name: /^Lecture/ })
      .click();
    await expect.poll(() => playing(page)).toEqual([false, false, true]);

    // The titles in alphabetical order, or the reverse when the draw already has it: the order must change.
    const az = [...before].sort((a, b) => a.localeCompare(b));
    const sorted = az.join() === before.join() ? az.reverse() : az;
    const wins = (a: string, b: string) => sorted.indexOf(a) < sorted.indexOf(b);
    for (let n = 0; n < 6; n++) {
      if ((await songs(page).count()) === 0) break;
      const [l, r] = (await songs(page).allTextContents()) as [string, string];
      await page.keyboard.press(wins(l, r) ? "ArrowLeft" : "ArrowRight");
      await expect.poll(() => songs(page).allTextContents()).not.toEqual([l, r]);
    }
    await expect(duels(page).locator("[data-theme-id] span")).toHaveText(sorted);
    expect(await gameTime()).toBe(stopped);

    await page.keyboard.press("Escape");
    await expect(duels(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Duel", exact: true })).toBeFocused();
    await expect(tiles(page).locator("span")).toHaveText(sorted);
    await expect.poll(() => playing(page)).toEqual([true, false, false]);

    await expect(toast(page)).toContainText("Tier « S » ordonné");
    await toast(page).getByRole("button", { name: "Annuler" }).click();
    await expect(tiles(page).locator("span")).toHaveText(before);
  });

  test("Escape keeps the progress, across a reload", async ({ page }) => {
    await setup(page);
    await rankInS(page, 4);
    await openDuels(page);
    const first = await songs(page).allTextContents();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => songs(page).allTextContents()).not.toEqual(first);
    const second = await songs(page).allTextContents();
    const progress = await duels(page).getByRole("progressbar").getAttribute("aria-valuenow");
    await page.keyboard.press("Escape");
    await expect(duels(page)).toHaveCount(0);
    await expect(tiles(page)).toHaveCount(4);

    await page.reload();
    await expect(tiles(page)).toHaveCount(4);
    await openDuels(page);
    expect(await songs(page).allTextContents()).toEqual(second);
    await expect(duels(page).getByRole("progressbar")).toHaveAttribute("aria-valuenow", progress ?? "");
  });
});

test.describe("mobile", { tag: "@mobile" }, () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("both openings fit on the screen, one tap to listen, one to choose", async ({ page }) => {
    await setup(page);
    // Only on the dev server, where it makes the page wider than a phone (414 px): the app itself is measured.
    await page.getByRole("button", { name: "Réinitialiser (dev)" }).evaluate((b) => {
      b.style.display = "none";
    });
    await rankInS(page, 2);
    await openDuels(page);
    const fits = () =>
      duels(page).evaluate((d) => d.scrollHeight <= d.clientHeight && d.scrollWidth <= d.clientWidth);
    expect(await fits()).toBe(true);
    const [top, bottom] = [
      await duels(page).locator('[data-side="left"]').boundingBox(),
      await duels(page).locator('[data-side="right"]').boundingBox(),
    ];
    expect(top && bottom && top.y + top.height <= bottom.y && bottom.y + bottom.height <= 844).toBe(true);

    await duels(page)
      .locator('[data-side="right"]')
      .getByRole("button", { name: /^Lecture/ })
      .tap();
    await expect.poll(() => playing(page)).toEqual([false, false, true]);
    const winner = await songs(page).nth(1).textContent();
    await duels(page)
      .getByRole("button", { name: `Choisir ${winner}` })
      .tap();
    await expect(duels(page).locator("[data-theme-id] span").first()).toHaveText(winner ?? "");
    expect(await fits()).toBe(true);
    await duels(page).getByRole("button", { name: "Retour à la partie" }).tap();
    await expect(tiles(page).locator("span").first()).toHaveText(winner ?? "");
    // The smallest phones, with the browser's bars.
    await page.setViewportSize({ width: 360, height: 600 });
    await page.getByRole("button", { name: "Duel", exact: true }).tap();
    await expect(page.getByRole("menuitem", { name: "S" })).toBeVisible();
    // Nothing of the page, the menu included, is wider than the screen.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await page.getByRole("menuitem", { name: "S" }).tap();
    await duels(page).getByRole("button", { name: "Recommencer" }).tap();
    await expect(songs(page)).toHaveCount(2);
    expect(await fits()).toBe(true);
  });
});
