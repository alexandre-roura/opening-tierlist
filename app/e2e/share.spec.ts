import { type Browser, devices, expect, type Page, test } from "@playwright/test";

// No video nor image is needed here: everything off localhost is aborted.
async function open(page: Page, path: string) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.goto(path);
}
const tiles = (page: Page, tier: string) => page.locator(`[data-tier="${tier}"] [data-theme-id]`);
const toast = (page: Page) => page.locator('[role="status"]:not([id^="DndLiveRegion"])');
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Ranks the current opening, then resolves to the link « Envoyer » gives, on this server's own address. */
async function rankAndSend(page: Page, tier: string): Promise<string> {
  await open(page, "partie?mute");
  const title = page.locator("[data-drag-handle] h1");
  const before = await title.textContent();
  await button(page, `Classer en ${tier}`).click();
  await expect(title).not.toHaveText(before ?? "");
  return send(page);
}
async function send(page: Page): Promise<string> {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("parametres");
  await button(page, "Envoyer").click();
  await expect(page.getByRole("img", { name: "QR code" })).toBeVisible();
  await button(page, "Copier le lien").click();
  await expect(button(page, "Lien copié")).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  // Localhost means nothing to another device.
  expect(link).toMatch(/^https:\/\/alexandre-roura\.github\.io\/opening-tierlist\/recevoir#/);
  return `recevoir${new URL(link).hash}`;
}
const phone = async (browser: Browser) =>
  (await browser.newContext({ ...devices["Pixel 7"], baseURL: test.info().project.use.baseURL })).newPage();

test("from one device to another and back, nothing lost nor doubled", { tag: "@desktop" }, async ({
  page,
  browser,
}) => {
  const address = await rankAndSend(page, "S");
  const id = (await page.goto("partie?mute")) && (await tiles(page, "S").getAttribute("data-theme-id"));

  const other = await phone(browser);
  await open(other, address);
  await expect(other.getByRole("dialog", { name: /^Tier list du / })).toBeVisible();
  await button(other, "Fusionner").tap();
  await expect(toast(other)).toContainText("1 opening ajouté");
  await expect(other).toHaveURL(/\/partie$/);
  await expect(tiles(other, "S")).toHaveAttribute("data-theme-id", id ?? "");

  // The same code again, then the way back.
  await other.goto(address);
  await button(other, "Fusionner").tap();
  await expect(toast(other)).toContainText("Rien de nouveau");
  const back = await send(other);
  await page.goto(back);
  await button(page, "Fusionner").click();
  await expect(toast(page)).toContainText("Rien de nouveau");
  await expect(tiles(page, "S")).toHaveCount(1);
  await other.context().close();
});

test("Échap leaves without merging; a cut code says so", { tag: "@desktop" }, async ({ page, browser }) => {
  const address = await rankAndSend(page, "B");
  const other = await phone(browser);
  await open(other, address);
  await expect(button(other, "Fusionner")).toBeVisible();
  await other.keyboard.press("Escape");
  await expect(other).toHaveURL(/\/opening-tierlist\/$/);
  await other.goto(address.slice(0, -3));
  await expect(other.getByRole("dialog", { name: "Code illisible" })).toBeVisible();
  await button(other, "Fermer").last().tap();
  await expect(other.getByRole("dialog")).toBeHidden();
  await other.goto("partie?mute");
  await expect(tiles(other, "B")).toHaveCount(0);
  await other.context().close();
});

test("the code fits a phone, sharp and with its margin", { tag: "@mobile" }, async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await rankAndSend(page, "S");
  // The dev-only reset button, absent from the build, makes the page wider than the phone.
  await page.addStyleTag({ content: "header button { display: none !important; }" });
  const dialog = page.getByRole("dialog");
  await dialog.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const box = await page.getByRole("img", { name: "QR code" }).boundingBox();
  if (!box) throw new Error("code not visible");
  expect(box.width).toBe(box.height);
  expect(box.width).toBeGreaterThan(260);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(
    await dialog.evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight]),
  ).toEqual([0, 0]);
});
