import { expect, type Page, test } from "@playwright/test";

// No video nor image is needed here: everything off localhost is aborted.
async function open(page: Page, path: string) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.goto(path);
}

const title = (page: Page) => page.locator("[data-drag-handle] h1");
const tiles = (page: Page, tier: string) => page.locator(`[data-tier="${tier}"] [data-theme-id]`);
const rows = (page: Page) => page.getByRole("main").getByRole("listitem");

/** Ranks the current opening; resolves to its id. */
async function rankIn(page: Page, tier: string): Promise<string> {
  const before = await title(page).textContent();
  await page.getByRole("button", { name: `Classer en ${tier}` }).click();
  await expect(tiles(page, tier)).toHaveCount(1);
  await expect(title(page)).not.toHaveText(before ?? "");
  return (await tiles(page, tier).getAttribute("data-theme-id")) ?? "";
}

const journal = (page: Page) =>
  page.evaluate(async () => {
    const open = indexedDB.open("opening-tierlist");
    const db = await new Promise<IDBDatabase>((resolve) => {
      open.onsuccess = () => resolve(open.result);
    });
    const all = db.transaction("journal").objectStore("journal").index("at").getAll();
    const kinds = await new Promise<string[]>((resolve) => {
      all.onsuccess = () => resolve(all.result.map((r: { kind: string }) => r.kind));
    });
    db.close();
    return kinds;
  });

async function recentFirst(page: Page) {
  await open(page, "partie?mute");
  await expect(title(page)).toBeVisible();
  const first = await rankIn(page, "S");
  const second = await rankIn(page, "B");
  await rankIn(page, "D");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(tiles(page, "D")).toHaveCount(0);

  await page.getByRole("link", { name: "Liste" }).click();
  await page.getByRole("combobox", { name: "Tri" }).selectOption("Récents");
  await expect(rows(page).nth(0)).toHaveAttribute("data-theme-id", second);
  await expect(rows(page).nth(1)).toHaveAttribute("data-theme-id", first);
  await expect(page.locator("time")).toHaveCount(2);
  return { first, second };
}

test("the list shows when each opening was ranked, and the file carries it", {
  tag: "@desktop",
}, async ({ page }) => {
  const { first, second } = await recentFirst(page);
  expect(await journal(page)).toEqual(["rank", "rank", "rank", "undo"]);

  await page.getByRole("link", { name: "Paramètres" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exporter" }).click(),
  ]);
  const file = await download.path();
  await page.getByRole("button", { name: "Tout effacer" }).click();
  await expect(page.getByText("Tier list effacée")).toBeVisible();
  expect(await journal(page)).toEqual([]);

  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.getByText("Sauvegarde importée")).toBeVisible();
  expect(await journal(page)).toEqual(["rank", "rank", "rank", "undo"]);
  await page.getByRole("link", { name: "Liste" }).click();
  await page.getByRole("combobox", { name: "Tri" }).selectOption("Récents");
  await expect(rows(page).nth(0)).toHaveAttribute("data-theme-id", second);
  await expect(rows(page).nth(1)).toHaveAttribute("data-theme-id", first);
  await expect(page.locator("time")).toHaveCount(2);
});

test("on a phone the date sits under the tier, nothing overflows", { tag: "@mobile" }, async ({ page }) => {
  await recentFirst(page);
  const date = await rows(page).nth(0).locator("time").boundingBox();
  const tier = await rows(page).nth(0).getByText("B", { exact: true }).boundingBox();
  if (!date || !tier) throw new Error("row not visible");
  expect(date.y).toBeGreaterThanOrEqual(tier.y + tier.height);
  expect(Math.abs(date.x + date.width - tier.x - tier.width)).toBeLessThanOrEqual(1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
