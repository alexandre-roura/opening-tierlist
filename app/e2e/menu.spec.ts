import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";

// No real network, no sound: every video gets a silent clip, on a page opened with ?mute.
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));

async function setup(page: Page) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.route("https://v.animethemes.moe/**", (route) =>
    route.fulfill({ status: 200, headers: { "content-type": "video/webm" }, body: CLIP }),
  );
  await page.goto("partie?mute");
  await expect(title(page)).toBeVisible();
  for (let n = 1; n <= 3; n++) {
    const song = (await title(page).textContent()) ?? "";
    await page.keyboard.press("a");
    await expect(tiles(page, "A")).toHaveCount(n);
    await expect(title(page)).not.toHaveText(song);
  }
  await landed(page);
}

const title = (page: Page) => page.locator("[data-drag-handle] h1");
const tiles = (page: Page, tier: string) => page.locator(`[data-tier="${tier}"] [data-theme-id]`);
/** The tile that just landed is at its size: before, the board cuts its edges and Playwright scrolls to it. */
const landed = (page: Page) => expect(page.locator('[data-theme-id][class*="fresh"]')).toHaveCount(0);
const idOf = (tile: Locator) => tile.getAttribute("data-theme-id");
const inside = (el: Locator) =>
  el.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  });

test.describe("desktop", { tag: "@desktop" }, () => {
  test("right click: move, reorder, rate, take out, undo", async ({ page }) => {
    await setup(page);
    const id = await idOf(tiles(page, "A").nth(2));
    const menu = page.getByRole("menu");
    await tiles(page, "A").nth(2).click({ button: "right" });
    await expect(menu).toBeVisible();
    expect(await inside(menu)).toBe(true);

    await menu.getByRole("menuitem", { name: "Monter d'une place" }).click();
    await expect.poll(() => idOf(tiles(page, "A").nth(1))).toBe(id);
    await menu.getByRole("menuitem", { name: "Monter d'une place" }).click();
    await expect.poll(() => idOf(tiles(page, "A").nth(0))).toBe(id);
    await menu.getByRole("menuitemradio", { name: "Déplacer en S" }).click();
    await expect(menu).toBeHidden();
    await expect(tiles(page, "S")).toHaveCount(1);
    await expect(tiles(page, "S").first()).toBeFocused();

    await page.keyboard.press("Shift+F10");
    await expect(menu).toBeVisible();
    await menu.getByRole("menuitem", { name: "Noter" }).click();
    const notes = page.getByRole("dialog", { name: /^Notes de/ });
    await expect(notes).toBeVisible();
    expect(await inside(notes)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(notes).toBeHidden();
    await landed(page);

    await tiles(page, "S").first().click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Retirer du classement" }).click();
    await expect(tiles(page, "S")).toHaveCount(0);
    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(tiles(page, "S")).toHaveCount(1);
  });

  test("on the player: over the video, in fullscreen too, then ranked from it", async ({ page }) => {
    await setup(page);
    const menu = page.getByRole("menu");
    const card = page.locator("[data-drag-handle]");
    const song = (await title(page).textContent()) ?? "";
    const video = await card.locator("video").first().boundingBox();
    if (!video) throw new Error("no video");
    await page.mouse.click(video.x + 200, video.y + 100, { button: "right" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem")).toHaveCount(await menu.getByText(/playlist|^Signaler/).count());
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    await page.getByRole("button", { name: "Plein écran", exact: true }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
    // A mouse move brings the controls back, not the button in the middle (the finger's).
    await page.mouse.move(500, 300);
    await page.mouse.move(520, 320);
    await expect(page.locator("[data-controls]").getByRole("button", { name: "Pause" })).toBeVisible();
    await expect(page.locator("[data-center]")).toHaveCount(0);
    await page.mouse.click(300, 250, { button: "right" });
    await expect(menu).toBeVisible();
    // Really on top of the fullscreen video, not only in the page under it.
    await menu.getByRole("menuitemradio", { name: "Classer en B" }).click();
    await expect(tiles(page, "B")).toHaveCount(1);
    await expect(title(page)).not.toHaveText(song);
  });

  test("a click elsewhere closes it; duels and replay start from it", async ({ page }) => {
    await setup(page);
    const menu = page.getByRole("menu");
    await tiles(page, "A").first().click({ button: "right" });
    await page.getByRole("heading", { name: "Tier list" }).click();
    await expect(menu).toBeHidden();
    await tiles(page, "A").first().click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Duels du tier A" }).click();
    await expect(page.locator("dialog[open]")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await tiles(page, "A").first().click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Réécouter" }).click();
    await expect(tiles(page, "A").first()).toHaveAttribute("data-replaying");
  });
});

test.describe("mobile", { tag: "@mobile" }, () => {
  test("a long press in place opens it; a long press and a move still drags", async ({ page }) => {
    await setup(page);
    const menu = page.getByRole("menu");
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const centre = async (el: Locator) => {
      await el.scrollIntoViewIfNeeded();
      const b = await el.boundingBox();
      if (!b) throw new Error("not on screen");
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const from = await centre(tiles(page, "A").first());
    await touch("touchStart", from.x, from.y);
    await expect(page.locator("body")).toHaveAttribute("data-dragging");
    await touch("touchEnd");
    await expect(menu).toBeVisible();
    expect(await inside(menu)).toBe(true);
    await expect(page.locator("[data-replaying]")).toHaveCount(0);
    await menu.getByRole("menuitemradio", { name: "Déplacer en B" }).tap();
    await expect(tiles(page, "B")).toHaveCount(1);
    await expect(menu).toBeHidden();

    // The card, held still, has its own.
    const head = await centre(title(page));
    await touch("touchStart", head.x, head.y);
    await expect(page.locator("body")).toHaveAttribute("data-dragging");
    await touch("touchEnd");
    await expect(menu.getByRole("menuitemradio", { name: "Classer en S" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    await landed(page);
    // Away from the edges of the screen, where a drag scrolls the page.
    await page
      .getByRole("heading", { name: "Tier list" })
      .evaluate((h) => h.scrollIntoView({ block: "start" }));
    const tile = await centre(tiles(page, "A").first());
    const row = await centre(page.locator('[data-tier="B"] [data-tiles]'));
    await touch("touchStart", tile.x, tile.y);
    await expect(page.locator("body")).toHaveAttribute("data-dragging");
    for (let i = 1; i <= 5; i++)
      await touch("touchMove", tile.x + ((row.x - tile.x) * i) / 5, tile.y + ((row.y - tile.y) * i) / 5);
    await touch("touchEnd");
    await expect(tiles(page, "B")).toHaveCount(2);
    await expect(menu).toBeHidden();
  });
});
