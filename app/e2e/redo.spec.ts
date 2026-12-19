import { expect, type Page, test } from "@playwright/test";

// No video nor image is needed here: everything off localhost is aborted.
async function open(page: Page) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.goto("partie?mute");
  await expect(title(page)).toBeVisible();
}

const title = (page: Page) => page.locator("[data-drag-handle] h1");
const tiles = (page: Page, tier: string) => page.locator(`[data-tier="${tier}"] [data-theme-id]`);
const toast = (page: Page) => page.locator('[role="status"]:not([id^="DndLiveRegion"])');
const action = (page: Page, name: string) => toast(page).getByRole("button", { name });
/** « Annuler » and « Rétablir » ignore a double press (DOUBLE_PRESS_MS). */
const betweenPresses = (page: Page) => page.waitForTimeout(500);

async function rankIn(page: Page, tier: string): Promise<string> {
  const before = (await title(page).textContent()) ?? "";
  await page.getByRole("button", { name: `Classer en ${tier}` }).click();
  await expect(tiles(page, tier)).toHaveCount(1);
  await expect(title(page)).not.toHaveText(before);
  return before;
}

test.describe("desktop", { tag: "@desktop" }, () => {
  test("Ctrl+Shift+Z and Ctrl+Y bring back what Ctrl+Z took, even after a reload", async ({ page }) => {
    await open(page);
    const first = await rankIn(page, "S");
    const second = await rankIn(page, "B");
    const third = (await title(page).textContent()) ?? "";

    await page.keyboard.press("ControlOrMeta+z");
    await expect(title(page)).toHaveText(second);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(title(page)).toHaveText(first);
    await expect(toast(page)).toContainText("Annulé");

    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(toast(page)).toContainText("Rétabli");
    await expect(title(page)).toHaveText(second);
    await expect(tiles(page, "S")).toHaveCount(1);

    await page.reload();
    await expect(title(page)).toHaveText(second);
    await page.keyboard.press("Control+y");
    await expect(title(page)).toHaveText(third);
    await expect(tiles(page, "B")).toHaveCount(1);

    // A new action: what had been undone is gone for good.
    await page.keyboard.press("ControlOrMeta+z");
    await expect(title(page)).toHaveText(second);
    await page.getByRole("button", { name: "Classer en D" }).click();
    await expect(tiles(page, "D")).toHaveCount(1);
    await page.keyboard.press("Control+y");
    await expect(toast(page)).toContainText("en D");
    await expect(tiles(page, "B")).toHaveCount(0);
  });

  test("a tier deletion, undone then redone", async ({ page }) => {
    await open(page);
    await rankIn(page, "S");
    await page.getByRole("button", { name: "Modifier les tiers" }).click();
    await page
      .getByRole("button", { name: /^Supprimer/ })
      .first()
      .click();
    await expect(tiles(page, "A")).toHaveCount(1);
    await action(page, "Annuler").click();
    await expect(tiles(page, "S")).toHaveCount(1);
    await betweenPresses(page);
    await action(page, "Rétablir").click();
    await expect(page.locator('[data-tier="S"]')).toHaveCount(0);
    await expect(tiles(page, "A")).toHaveCount(1);
  });
});

test.describe("mobile", { tag: "@mobile" }, () => {
  test("by touch: Annuler, Rétablir, Annuler, then the toast goes away", async ({ page }) => {
    await open(page);
    const first = await rankIn(page, "S");
    const second = (await title(page).textContent()) ?? "";
    await action(page, "Annuler").tap();
    await expect(title(page)).toHaveText(first);
    await expect(toast(page)).toContainText("Annulé");
    await betweenPresses(page);

    // A press on the edge of the toast, beside the button, counts.
    const box = await toast(page).boundingBox();
    if (!box) throw new Error("toast not visible");
    expect(box.height).toBeGreaterThanOrEqual(37.5);
    await page.touchscreen.tap(box.x + box.width - 4, box.y + 4);
    await expect(toast(page)).toContainText("Rétabli");
    await expect(title(page)).toHaveText(second);
    await expect(tiles(page, "S")).toHaveCount(1);
    await betweenPresses(page);

    await action(page, "Annuler").tap();
    await expect(title(page)).toHaveText(first);
    await expect(toast(page)).toContainText("Annulé");
    await expect(toast(page)).toHaveText("", { timeout: 6000 });
  });
});
