import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// No real network, no sound: every video gets a silent clip, media elements stay muted (in-app links lose ?mute).
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));

async function setup(page: Page) {
  await page.addInitScript(() => {
    const proto = HTMLMediaElement.prototype;
    const set = Object.getOwnPropertyDescriptor(proto, "muted")?.set;
    Object.defineProperty(proto, "muted", { configurable: true, get: () => true, set() {} });
    const play = proto.play;
    proto.play = function (this: HTMLMediaElement) {
      set?.call(this, true);
      return play.call(this);
    };
  });
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.route("https://v.animethemes.moe/**", (route) =>
    route.fulfill({ status: 200, headers: { "content-type": "video/webm" }, body: CLIP }),
  );
  await page.goto("partie?mute");
  await expect(title(page)).toBeVisible();
}

const title = (page: Page) => page.locator("[data-drag-handle] h1");
const toast = (page: Page) => page.locator('[role="status"]:not([id^="DndLiveRegion"])');
const tiles = (page: Page, tier: string) => page.locator(`[data-tier="${tier}"] [data-theme-id]`);
const marked = (page: Page) => page.locator("[data-flagged]");
const flag = (page: Page) => page.getByRole("button", { name: "À revoir", exact: true });
const banner = (page: Page) => page.getByText(/^À revoir · classé en/);

/** Marks the current opening with V and ranks it in B; resolves to its title. */
async function markInB(page: Page, n: number) {
  const song = (await title(page).textContent()) ?? "";
  await page.keyboard.press("v");
  await expect(flag(page)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("b");
  await expect(tiles(page, "B")).toHaveCount(n);
  await expect(title(page)).not.toHaveText(song);
  return song;
}

test.describe("desktop", { tag: "@desktop" }, () => {
  test("mark, then review from the Liste: pass, move, undo, keep, back to the game", async ({ page }) => {
    await setup(page);
    const songs = [await markInB(page, 1), await markInB(page, 2), await markInB(page, 3)];
    await expect(marked(page)).toHaveCount(3);
    const current = (await title(page).textContent()) ?? "";

    await page.getByRole("link", { name: "Liste", exact: true }).click();
    await page.getByRole("button", { name: "À revoir 3" }).click();
    await expect(page.locator("li[data-theme-id]")).toHaveCount(3);
    await page.getByRole("button", { name: "Réécouter à la suite" }).click();
    await expect(banner(page)).toBeVisible();

    // → keeps the mark.
    const first = (await title(page).textContent()) ?? "";
    expect(songs).toContain(first);
    await page.keyboard.press("ArrowRight");
    await expect(title(page)).not.toHaveText(first);
    await expect(marked(page)).toHaveCount(3);

    // Moving takes it off and goes on; Ctrl+Z brings the opening and its mark back.
    const second = (await title(page).textContent()) ?? "";
    await page.keyboard.press("s");
    await expect(title(page)).not.toHaveText(second);
    await expect(marked(page)).toHaveCount(2);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(title(page)).toHaveText(second);
    await expect(marked(page)).toHaveCount(3);
    await expect(tiles(page, "B")).toHaveCount(3);

    // « Garder », with the keyboard, for the last two: the game is back.
    await page.getByRole("button", { name: "Garder en B" }).focus();
    await page.keyboard.press("Enter");
    await expect(title(page)).not.toHaveText(second);
    await expect(toast(page)).toContainText(`« ${second} » gardé en B`);
    await page.keyboard.press("Enter");
    await expect(title(page)).toHaveText(current);
    await expect(banner(page)).toHaveCount(0);
    await expect(marked(page)).toHaveCount(1);
    await expect(tiles(page, "B")).toHaveCount(3);

    // The one left, from the game; Escape leaves it marked.
    await page.getByRole("button", { name: "Réécouter les openings à revoir" }).click();
    await expect(title(page)).toHaveText(first);
    await page.keyboard.press("Escape");
    await expect(title(page)).toHaveText(current);
    await page.reload();
    await expect(marked(page)).toHaveCount(1);
  });

  test("dropping the card moves the opening and goes on", async ({ page }) => {
    await setup(page);
    await markInB(page, 1);
    const second = await markInB(page, 2);
    await page.getByRole("button", { name: "Réécouter les openings à revoir" }).click();
    await expect(banner(page)).toBeVisible();
    const from = await title(page).boundingBox();
    const to = await page.locator('[data-tier="S"] [data-tiles]').boundingBox();
    if (!from || !to) throw new Error("not visible");
    await page.mouse.move(from.x + 10, from.y + 10);
    await page.mouse.down();
    await page.mouse.move(from.x + 25, from.y + 25, { steps: 3 });
    await page.mouse.move(to.x + 40, to.y + 30, { steps: 10 });
    await page.mouse.up();
    await expect(tiles(page, "S")).toHaveCount(1);
    await expect(tiles(page, "B")).toHaveCount(1);
    await expect(title(page)).toHaveText(second);
    await expect(marked(page)).toHaveCount(1);
  });

  test("fullscreen has the flag, and its own tier keeps the opening", async ({ page }) => {
    await setup(page);
    await markInB(page, 1);
    await page.getByRole("button", { name: "Réécouter les openings à revoir" }).click();
    await expect(banner(page)).toBeVisible();
    await page.locator("[data-drag-handle] video").hover();
    await page.getByRole("button", { name: "Plein écran" }).click();
    await page.mouse.move(400, 300);
    await page.mouse.move(420, 320);
    await expect(flag(page)).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Garder en B" }).last().click();
    await expect(marked(page)).toHaveCount(0);
  });
});

test.describe("mobile", { tag: "@mobile" }, () => {
  test("a touch on the hidden icons only shows them; the flag then marks, and stays in sight", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setup(page);
    // The dev-only reset button (absent from the build) is what makes the header wider than 390 px.
    await page.addStyleTag({ content: "header button { display: none }" });
    const box = await flag(page).boundingBox();
    if (!box) throw new Error("no flag");
    expect(box.width).toBeGreaterThanOrEqual(40);
    const tap = () => page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(flag(page)).toHaveCSS("opacity", "0");
    await tap();
    await expect(flag(page)).toHaveCSS("opacity", "1");
    await expect(flag(page)).toHaveAttribute("aria-pressed", "false");
    await tap();
    await expect(flag(page)).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "Classer en A" }).tap();
    await expect(marked(page)).toHaveCount(1);
    await page.getByRole("button", { name: "Réécouter les openings à revoir" }).tap();
    await expect(banner(page)).toBeVisible();
    await expect(flag(page)).toHaveCSS("opacity", "1");
    await page.getByRole("button", { name: "Garder en A" }).tap();
    await expect(banner(page)).toHaveCount(0);
    await expect(marked(page)).toHaveCount(0);
    await toast(page).getByRole("button", { name: "Annuler" }).tap();
    await expect(marked(page)).toHaveCount(1);
  });
});
