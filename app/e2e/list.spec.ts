import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// No real network, no sound: every video gets a silent clip, and media elements stay muted (in-app links lose ?mute).
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));

async function setup(page: Page) {
  await page.addInitScript(() => {
    const proto = HTMLMediaElement.prototype;
    const muted = Object.getOwnPropertyDescriptor(proto, "muted");
    if (!muted?.get || !muted.set) return;
    const { get, set } = muted;
    Object.defineProperty(proto, "muted", {
      configurable: true,
      get() {
        return get.call(this);
      },
      set() {
        set.call(this, true);
      },
    });
    const play = proto.play;
    proto.play = function (this: HTMLMediaElement) {
      set.call(this, true);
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
const rows = (page: Page) => page.locator("li[data-theme-id]");
const openList = (page: Page) => page.getByRole("link", { name: "Liste", exact: true }).click();
/** The row being played, then the game. */
const toGame = (page: Page) => page.getByRole("button", { name: "Ouvrir dans la partie" });
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
/** The song of a row: « Song · Artist » under the anime. */
const songOf = async (page: Page, n: number) =>
  (
    (await rows(page).nth(n).locator("button > span").nth(1).locator("> span").nth(1).textContent()) ?? ""
  ).split(" · ")[0] as string;

test.describe("desktop", { tag: "@desktop" }, () => {
  test("play in the list, rank, undo, move on to another row", async ({ page }) => {
    await setup(page);
    await openList(page);
    const row = rows(page).nth(8);
    const song = await songOf(page, 8);
    await row.getByRole("button").click();
    await expect(page).toHaveURL(/\/liste$/);
    await expect(row.getByRole("heading", { level: 2 })).toHaveText(song);
    const video = row.locator("video");
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
    await page.keyboard.press("Space");
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);

    await row.getByRole("button", { name: "Classer en A" }).click();
    await expect(toast(page)).toContainText(`« ${song} » en A`);
    await expect(row.getByRole("button", { name: "Classer en A" })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(row.getByRole("button", { name: "Classer en A" })).toHaveAttribute("aria-pressed", "false");

    // The notes open in view, whatever the place of the row on the screen.
    await row.getByRole("button", { name: "Noter" }).click();
    await expect(page.getByRole("dialog", { name: "Notes" })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");

    // The next row opens where it was clicked, though a player closes above it.
    const next = rows(page).nth(9);
    await next.scrollIntoViewIfNeeded();
    await next.getByRole("button").click();
    await expect(page.locator("video")).toHaveCount(1);
    await expect(next.locator("article")).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(page.locator("video")).toHaveCount(0);
    await expect(next.getByRole("button")).toBeFocused();
  });

  test("play a row now, undo it, and back finds the list as it was", async ({ page }) => {
    await setup(page);
    const was = (await title(page).textContent()) ?? "";
    await openList(page);
    await page.getByRole("button", { name: "À classer", exact: true }).click();
    await page.getByRole("combobox", { name: "Tri" }).selectOption("anime");
    const song = await songOf(page, 120);
    await rows(page).nth(120).scrollIntoViewIfNeeded();
    await rows(page).nth(120).getByRole("button").click();
    await expect(toGame(page)).toBeInViewport();
    const y = await scrollY(page);
    expect(y).toBeGreaterThan(1000);
    await toGame(page).click();

    await expect(page).toHaveURL(/\/partie$/);
    await expect(title(page)).toHaveText(song);
    expect(await scrollY(page)).toBe(0);
    await expect(toast(page)).toContainText(`« ${song} » en cours`);

    await page.goBack();
    await expect(page.getByRole("button", { name: "À classer", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("combobox", { name: "Tri" })).toHaveValue("anime");
    await expect.poll(async () => Math.abs((await scrollY(page)) - y)).toBeLessThanOrEqual(1);
    await expect(rows(page).nth(120)).toContainText("En cours");

    // The opening chosen survives a reload of the game, and Ctrl+Z puts the previous one back.
    await page.goForward();
    await page.reload();
    await expect(title(page)).toHaveText(song);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(title(page)).toHaveText(was);
  });

  test("replay a ranked row with the keyboard; a reload goes back to the game", async ({ page }) => {
    await setup(page);
    const ranked = (await title(page).textContent()) ?? "";
    await page.getByRole("button", { name: "Classer en A" }).click();
    await expect(title(page)).not.toHaveText(ranked);
    const current = (await title(page).textContent()) ?? "";
    await openList(page);
    await page.getByRole("button", { name: "Classés", exact: true }).click();
    await expect(rows(page)).toHaveCount(1);
    const row = page.getByRole("button", { name: /^Réécouter/ });
    await row.focus();
    await page.keyboard.press("Enter");
    await toGame(page).click();
    await expect(page.getByText(/^Réécoute · classé en/)).toBeVisible();
    await expect(title(page)).toHaveText(ranked);

    await page.goBack();
    await expect(rows(page)).toHaveCount(1);
    await expect(row).toBeFocused();
    await page.keyboard.press("Enter");
    await toGame(page).click();
    await expect(title(page)).toHaveText(ranked);

    await page.reload();
    await expect(title(page)).toHaveText(current);
    await expect(page.getByText(/^Réécoute · classé en/)).toHaveCount(0);
  });
});

test.describe("mobile", { tag: "@mobile" }, () => {
  test("a row is one finger-sized button that fits, and plays its opening", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setup(page);
    // The dev-only reset button (absent from the build) is what makes the header wider than 390 px.
    await page.addStyleTag({ content: "header button { display: none }" });
    await openList(page);
    const button = rows(page).nth(3).getByRole("button");
    const box = await button.boundingBox();
    if (!box) throw new Error("row not visible");
    expect(box.height).toBeGreaterThanOrEqual(37.5);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    const song = await songOf(page, 3);
    await button.tap();
    const player = await rows(page).nth(3).locator("article").boundingBox();
    expect((player?.x ?? 0) + (player?.width ?? 999)).toBeLessThanOrEqual(390);
    await toGame(page).tap();
    await expect(title(page)).toHaveText(song);
    await toast(page).getByRole("button", { name: "Annuler" }).tap();
    await expect(toast(page)).toContainText("Annulé");
  });
});
