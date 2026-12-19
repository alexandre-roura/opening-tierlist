import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const { themes } = JSON.parse(
  readFileSync(new URL("../../catalog/catalog.json", import.meta.url), "utf8"),
) as { themes: { id: string }[] };

/** Une tier list de `n` openings, écrite dans la base une fois que l'app l'a créée. */
async function seed(page: Page, n: number) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.goto("liste?mute");
  await expect(page.getByRole("button", { name: "D 0" })).toBeVisible();
  const rows = themes.slice(0, n).map((t, i) => ({
    themeId: t.id,
    tier: "SABCD"[(i * 7) % 5],
    order: `a${i}`,
    snapshot: { song: "", anime: "", thumb: "" },
  }));
  await page.evaluate(async (rows) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("opening-tierlist");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction("placements", "readwrite");
    for (const row of rows) tx.objectStore("placements").put(row);
    await new Promise((resolve) => {
      tx.oncomplete = resolve;
    });
    db.close();
  }, rows);
  await page.reload();
}

const section = (page: Page, name: string) =>
  page.locator("section").filter({ has: page.getByRole("heading", { level: 2, name }) });

test("desktop: from the Liste to the stats", { tag: "@desktop" }, async ({ page }) => {
  await seed(page, 200);
  await page.getByRole("main").getByRole("link", { name: "Stats" }).click();
  await expect(page).toHaveURL(/\/stats$/);
  await expect(page.getByRole("heading", { level: 1, name: "Stats" })).toBeVisible();
  await expect(section(page, "200 openings classés").getByRole("listitem")).toHaveCount(5);

  const gaps = section(page, "À contre-courant de la popularité");
  await expect(gaps.getByRole("heading", { level: 3 })).toHaveText(["Classés plus haut", "Classés plus bas"]);
  await expect(gaps.getByRole("listitem")).toHaveCount(10);

  const franchises = section(page, "Tier moyen par franchise");
  await expect(franchises.getByRole("listitem")).toHaveCount(8);
  await franchises.getByRole("button", { name: /franchises$/ }).press("Enter");
  expect(await franchises.getByRole("listitem").count()).toBeGreaterThan(8);
  await expect(franchises.getByRole("button", { name: "Réduire" })).toBeFocused();
});

test("desktop: nothing ranked leads to the game", { tag: "@desktop" }, async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.goto("stats?mute");
  await expect(page.getByText("Aucun opening classé")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Lancer la partie" })).toHaveAttribute("href", /\/partie$/);
});

test("mobile: the stats fit the screen", { tag: "@mobile" }, async ({ page }) => {
  await seed(page, 200);
  await page.getByRole("main").getByRole("link", { name: "Stats" }).tap();
  const main = page.getByRole("main");
  await expect(section(page, "Artistes les mieux classés")).toBeVisible();
  const width = page.viewportSize()?.width ?? 0;
  const overflow = await main.evaluate(
    (el, w) => [...el.querySelectorAll("*")].filter((n) => n.getBoundingClientRect().right > w + 0.5).length,
    width,
  );
  expect(overflow).toBe(0);
  const more = await page.getByRole("button", { name: /^Les \d+ franchises$/ }).boundingBox();
  expect(more?.height).toBeGreaterThanOrEqual(37.5);
});
