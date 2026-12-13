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
  await expect(title(page)).toBeVisible();
}

const card = (page: Page) => page.locator("[data-drag-handle]");
const title = (page: Page) => card(page).locator("h1");
const tiles = (page: Page, tier: string) => page.locator(`[data-tier="${tier}"] [data-theme-id]`);
const notes = (page: Page) => page.getByRole("dialog", { name: "Notes" });
const score = (page: Page, criterion: string, n: number) =>
  notes(page)
    .getByRole("radiogroup", { name: criterion })
    .getByRole("radio", { name: String(n) });
/** Waits for the popover's entrance (0.2s): a click during it may make Playwright scroll the page. */
const settled = (page: Page) =>
  notes(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)).then(() => true));
const video = (page: Page) => card(page).locator("video");
const playing = (page: Page) => video(page).evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0);

test.describe("desktop", { tag: "@desktop" }, () => {
  test("« Classer en X » in the notes ranks the opening there; Annuler takes it back", async ({ page }) => {
    await setup(page);
    const first = (await title(page).textContent()) ?? "";
    await page.getByRole("button", { name: "Noter" }).click();
    await settled(page);
    await score(page, "La musicalité", 2).click();
    await expect(page.locator("[data-tier] [data-theme-id]")).toHaveCount(0);

    await notes(page).getByRole("button", { name: "Classer en C", exact: true }).click();
    await expect(notes(page)).toHaveCount(0);
    await expect(tiles(page, "C")).toHaveCount(1);
    await expect(page.locator("[data-tier] [data-theme-id]")).toHaveCount(1);
    await expect(title(page)).not.toHaveText(first);

    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(page.locator("[data-tier] [data-theme-id]")).toHaveCount(0);
    await expect(title(page)).toHaveText(first);
  });

  test("rate an opening, see the suggestion, rank it, find the notes again on replay", async ({ page }) => {
    await setup(page);
    const first = (await title(page).textContent()) ?? "";
    // Muted and playing: the notes must not stop it.
    await expect.poll(() => playing(page)).toBe(true);

    await page.getByRole("button", { name: "Noter" }).click();
    await expect(notes(page)).toBeVisible();
    await settled(page);
    // Below the card, right-aligned: the tier letters (left of the board) stay clickable.
    const pop = await notes(page).boundingBox();
    const letter = await page.getByRole("button", { name: "Classer en S" }).boundingBox();
    if (!pop || !letter) throw new Error("not visible");
    expect(letter.x + letter.width).toBeLessThan(pop.x);

    for (const [criterion, n] of [
      ["La musicalité", 5],
      ["Les émotions", 4],
      ["Le trigger, l'intro", 4],
      ["Le visuel", 3],
      ["La cohérence avec son anime", 4],
    ] as const) {
      await score(page, criterion, n).click();
    }
    await expect(notes(page).getByRole("status")).toContainText("4,0");
    await expect(notes(page).locator("[data-suggested-tier]")).toHaveText(/A$/);
    await expect(page.getByRole("button", { name: "Classer en A (suggéré)" })).toBeVisible();
    expect(await playing(page)).toBe(true);
    // The five notes only point to A (its letter pulses once): nothing lands on the board.
    await expect(page.locator("[data-tier] [data-theme-id]")).toHaveCount(0);

    // Escape closes it; the suggestion stays on the board.
    await page.keyboard.press("Escape");
    await expect(notes(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Noter" })).toBeFocused();
    await expect(page.getByRole("button", { name: "Classer en A (suggéré)" })).toBeVisible();

    // Ranked elsewhere than suggested: no constraint. The next opening has no notes yet.
    await page.getByRole("button", { name: "Classer en S" }).click();
    await expect(tiles(page, "S")).toHaveCount(1);
    await expect(title(page)).not.toHaveText(first);
    await expect(page.getByRole("button", { name: /suggéré/ })).toHaveCount(0);

    // Kept in IndexedDB: after a reload, a replay of the ranked opening shows its notes and its suggestion.
    await page.reload();
    await tiles(page, "S").first().click();
    await expect(title(page)).toHaveText(first);
    await expect(page.getByRole("button", { name: "Déplacer en A (suggéré)" })).toBeVisible();
    await page.keyboard.press("n");
    await expect(score(page, "La musicalité", 5)).toHaveAttribute("aria-checked", "true");
    await expect(score(page, "Le visuel", 3)).toHaveAttribute("aria-checked", "true");
    // The first Escape closes the notes, the second ends the replay.
    await page.keyboard.press("Escape");
    await expect(notes(page)).toHaveCount(0);
    await expect(page.getByText(/^Réécoute/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText(/^Réécoute/)).toHaveCount(0);
  });

  test("keyboard only: N, digits, Tab to the next criterion", async ({ page }) => {
    await setup(page);
    await page.keyboard.press("n");
    await expect(score(page, "La musicalité", 1)).toBeFocused();
    await page.keyboard.press("Digit2");
    await expect(score(page, "La musicalité", 2)).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Tab");
    await expect(score(page, "Les émotions", 1)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(score(page, "Les émotions", 2)).toHaveAttribute("aria-checked", "true");
    // Nothing was ranked by those digits.
    await expect(page.locator("[data-theme-id]")).toHaveCount(0);
    await page.keyboard.press("n");
    await expect(notes(page)).toHaveCount(0);
  });
});

test.describe("floating", { tag: "@desktop" }, () => {
  test("the notes stay open above the floating card", async ({ page }) => {
    await setup(page);
    await page.getByRole("button", { name: "Noter" }).click();
    await settled(page);
    await score(page, "La musicalité", 2).click();
    // Scrolled down to the board as a full board would let: the card floats, the notes follow it.
    await page.addStyleTag({ content: "main { padding-bottom: 1500px; }" });
    const board = await page.locator('[data-tier="S"]').boundingBox();
    await page.evaluate((top) => scrollTo(0, top), (board?.y ?? 0) - 16);
    await expect
      .poll(() => card(page).evaluate((el) => getComputedStyle(el.parentElement as HTMLElement).position))
      .toBe("fixed");
    await expect(notes(page)).toBeVisible();
    const vp = page.viewportSize();
    const box = await notes(page).boundingBox();
    const floating = await card(page).boundingBox();
    if (!vp || !box || !floating) throw new Error("not visible");
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(floating.y);
    await expect(score(page, "La musicalité", 2)).toHaveAttribute("aria-checked", "true");
  });
});

test.describe("mobile", { tag: "@mobile" }, () => {
  test("the notes fit on the screen, under the video", async ({ page }) => {
    await setup(page);
    await page.getByRole("button", { name: "Noter" }).click();
    await expect(notes(page)).toBeVisible();
    await settled(page);
    const vp = page.viewportSize();
    const box = await notes(page).boundingBox();
    const screen = await video(page).boundingBox();
    if (!vp || !box || !screen) throw new Error("not visible");
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
    expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
    // The video stays in view above the sheet.
    expect(screen.y + screen.height).toBeLessThanOrEqual(box.y);
    // Every score button is on screen and at least 2.5rem (37.5 px) wide.
    for (const radio of await notes(page).getByRole("radio").all()) {
      const r = await radio.boundingBox();
      if (!r) throw new Error("radio not visible");
      expect(r.x + r.width).toBeLessThanOrEqual(vp.width);
      expect(r.width).toBeGreaterThanOrEqual(37);
    }
    await score(page, "Le visuel", 1).tap();
    await expect(page.getByRole("button", { name: "Classer en D (suggéré)" })).toBeAttached();
    // A tap outside closes it.
    await title(page).tap();
    await expect(notes(page)).toHaveCount(0);
  });
});
