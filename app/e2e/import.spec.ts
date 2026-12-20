import { expect, type Page, test } from "@playwright/test";

// No video nor image is needed here: everything off localhost is aborted.
async function open(page: Page, path: string) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.goto(path);
}

const title = (page: Page) => page.locator("[data-drag-handle] h1");
const tiles = (page: Page, tier: string) => page.locator(`[data-tier="${tier}"] [data-theme-id]`);
const toast = (page: Page) => page.locator('[role="status"]:not([id^="DndLiveRegion"])');
const dialog = (page: Page) => page.getByRole("dialog", { name: /^Sauvegarde du / });

/** A backup with one opening per entry, as an older version of the app made them (no journal). */
const backup = (placed: Record<string, string>) => ({
  name: "sauvegarde.json",
  mimeType: "application/json",
  buffer: Buffer.from(
    JSON.stringify({
      app: "opening-tierlist",
      schemaVersion: 1,
      exportedAt: "2026-12-12T20:00:00.000Z",
      tiers: ["S", "A", "B", "C", "D"].map((id, i) => ({ id, label: id, color: "grey", order: `a${i}` })),
      placements: Object.entries(placed).map(([themeId, tier], i) => ({
        themeId,
        tier,
        order: `a${i}`,
        snapshot: { song: themeId, anime: themeId, thumb: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" },
      })),
      history: [],
      skipped: [],
      queue: null,
      settings: [],
      highlightOverrides: [],
    }),
  ),
});

/** Ranks the current opening in S, then goes to the settings; resolves to its id. */
async function rankOne(page: Page): Promise<string> {
  await open(page, "partie?mute");
  const before = await title(page).textContent();
  await page.getByRole("button", { name: "Classer en S" }).click();
  await expect(title(page)).not.toHaveText(before ?? "");
  const id = (await tiles(page, "S").getAttribute("data-theme-id")) ?? "";
  await page.goto("parametres");
  return id;
}

const choose = (page: Page, file: ReturnType<typeof backup>) =>
  page.locator('input[type="file"]').setInputFiles(file);

test("Fusionner keeps both sides, Annuler gives the list back", { tag: "@desktop" }, async ({ page }) => {
  const mine = await rankOne(page);
  await choose(page, backup({ [mine]: "D", "Old-OP1": "S", "Old-OP2": "B" }));
  await dialog(page).getByRole("button", { name: "Fusionner" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(toast(page)).toContainText("2 openings ajoutés");

  // Followed by in-app links: the toast and its « Annuler » come along.
  const menu = page.getByRole("navigation", { name: "Menu principal" });
  await menu.getByRole("link", { name: "Partie" }).click();
  await expect(tiles(page, "S")).toHaveCount(2);
  await expect(tiles(page, "S").first()).toHaveAttribute("data-theme-id", mine);
  await expect(tiles(page, "B")).toHaveCount(1);
  await toast(page).getByRole("button", { name: "Annuler" }).click();
  await expect(tiles(page, "S")).toHaveCount(1);
  await expect(tiles(page, "B")).toHaveCount(0);
});

test("after a merge, Ctrl+Z undoes nothing from before it", { tag: "@desktop" }, async ({ page }) => {
  await rankOne(page);
  await choose(page, backup({ "Old-OP1": "B" }));
  await dialog(page).getByRole("button", { name: "Fusionner" }).click();
  await expect(toast(page)).toContainText("1 opening ajouté");
  await open(page, "partie?mute");
  await expect(tiles(page, "B")).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await page.reload();
  await expect(tiles(page, "S")).toHaveCount(1);
  await expect(tiles(page, "B")).toHaveCount(1);
});

test("Remplacer, Échap and a backup already there", { tag: "@desktop" }, async ({ page }) => {
  await rankOne(page);
  const file = backup({ "Old-OP1": "B" });
  await page.getByRole("button", { name: "Importer" }).focus();
  await choose(page, file);
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Importer" })).toBeFocused();

  await choose(page, file);
  await dialog(page).getByRole("button", { name: "Remplacer" }).click();
  await expect(toast(page)).toContainText("Sauvegarde importée");
  await choose(page, file);
  await dialog(page).getByRole("button", { name: "Fusionner" }).click();
  await expect(toast(page)).toContainText("Rien de nouveau");
  await open(page, "partie?mute");
  await expect(tiles(page, "B")).toHaveCount(1);
  await expect(tiles(page, "S")).toHaveCount(0);
});

test("the choice fits a phone, at thumb size", { tag: "@mobile" }, async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await rankOne(page);
  // The dev-only reset button, absent from the build, makes the page wider than the phone.
  await page.addStyleTag({ content: "header button { display: none !important; }" });
  await choose(page, backup({ "Old-OP1": "B" }));
  // Measured once landed: the entrance scales it.
  await dialog(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const buttons = dialog(page).getByRole("button");
  await expect(buttons).toHaveCount(3);
  for (const button of await buttons.all()) {
    const box = await button.boundingBox();
    if (!box) throw new Error("button not visible");
    expect(box.height).toBeGreaterThanOrEqual(37);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
  }
  await dialog(page).getByRole("button", { name: "Fusionner" }).tap();
  await expect(toast(page)).toContainText("1 opening ajouté");
});
