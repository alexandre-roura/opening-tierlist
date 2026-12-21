import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// Same isolation as game.spec.ts: a silent local clip for every video, a 1×1 PNG for every cover, no YouTube,
// and the page always runs with ?mute.
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const THEMES = JSON.parse(readFileSync(new URL("../../catalog/catalog.json", import.meta.url), "utf8"))
  .themes as Array<{
  id: string;
  video: { url: string; alternates?: string[] };
  classic?: true;
  franchiseSeenBy?: string[];
}>;

/** `broken`: the only video file that answers 404. */
async function block(page: Page, broken?: string) {
  await page.route("https://v.animethemes.moe/**", (route) => {
    if (route.request().url() === broken) return route.fulfill({ status: 404, body: "" });
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? "");
    const start = Number(range?.[1] ?? 0);
    const end = range?.[2] ? Math.min(Number(range[2]), CLIP.length - 1) : CLIP.length - 1;
    return route.fulfill({
      status: range ? 206 : 200,
      headers: {
        "content-type": "video/webm",
        "accept-ranges": "bytes",
        ...(range ? { "content-range": `bytes ${start}-${end}/${CLIP.length}` } : {}),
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
}

const card = (page: Page) => page.locator("[data-drag-handle]");
const title = (page: Page) => card(page).locator("h1");
const video = (page: Page) => card(page).locator("video");
const toast = (page: Page) => page.locator('[role="status"]:not([id^="DndLiveRegion"])');
const trigger = (page: Page) =>
  card(page).getByRole("button", { name: /^(Signaler|Modifier le signalement)$/ });
const choice = (page: Page, name: string) => page.getByRole("menuitemcheckbox", { name });
const loaded = (page: Page) =>
  expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(1);
const paused = (page: Page) => video(page).evaluate((v: HTMLVideoElement) => v.paused);

/** The rows of a table, or one row written into it, straight from the page's IndexedDB. */
const idb = (page: Page, table: string, put?: unknown) =>
  page.evaluate(
    ([table, put]) =>
      new Promise<unknown[]>((ok, ko) => {
        const open = indexedDB.open("opening-tierlist");
        open.onerror = () => ko(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction(table as string, "readwrite");
          if (put) tx.objectStore(table as string).put(put);
          const all = tx.objectStore(table as string).getAll();
          tx.oncomplete = () => {
            open.result.close();
            ok(all.result);
          };
        };
      }),
    [table, put] as const,
  );

test.describe("desktop", { tag: "@desktop" }, () => {
  test("report the opening on screen, undo, report again, find it in the list", async ({ page }) => {
    await block(page);
    await page.goto("partie?mute");
    await expect(title(page)).toBeVisible();
    await loaded(page);
    const wasPaused = await paused(page);
    const song = (await title(page).textContent()) ?? "";

    await video(page).hover();
    await trigger(page).click();
    await choice(page, "Mauvaise version").click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(toast(page)).toContainText("Version signalée");
    expect(await idb(page, "reports")).toMatchObject([
      { type: "version", auto: false, source: expect.stringContaining("https://v.animethemes.moe/") },
    ]);
    await toast(page).getByRole("button", { name: "Annuler" }).click();
    await expect.poll(() => idb(page, "reports")).toEqual([]);

    // Keyboard: arrows stay in the menu (no skip, no rank), Escape comes back to the button.
    await trigger(page).focus();
    await page.keyboard.press("Enter");
    await expect(choice(page, "Mauvaise vidéo")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("s");
    await page.keyboard.press("ArrowDown");
    await expect(choice(page, "Mauvaise version")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect(toast(page)).toContainText("Vidéo signalée");
    await expect(title(page)).toHaveText(song);
    expect(await paused(page)).toBe(wasPaused);

    await page.getByRole("link", { name: "Liste" }).click();
    await page.getByRole("button", { name: "Filtres" }).click();
    await page.getByRole("combobox", { name: "Signalement" }).selectOption({ label: "Signalés" });
    await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(1);
    await expect(page.getByRole("img", { name: "Signalé : vidéo" })).toBeVisible();
  });

  test("report from fullscreen, the menu stays up with the controls", async ({ page }) => {
    await block(page);
    await page.goto("partie?mute");
    await loaded(page);
    await video(page).hover();
    await page.getByRole("button", { name: "Plein écran" }).click();
    await page.mouse.move(300, 300);
    await page.mouse.move(400, 350);
    await trigger(page).click();
    await expect(choice(page, "Mauvais extrait")).toBeVisible();
    // Longer than the delay that puts the controls away (2.5 s).
    await page.waitForTimeout(3000);
    await expect(page.locator("[data-idle]")).toHaveCount(0);
    await choice(page, "Mauvais extrait").click();
    await expect(toast(page)).toContainText("Extrait signalé");
    expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  });

  test("a broken file is reported on its own, silently", async ({ page }) => {
    // One the queue may draw with « Séries non vues : Classiques seulement », the default.
    const theme = THEMES.find((t) => t.video.alternates?.length && (t.classic || t.franchiseSeenBy?.length));
    if (!theme) throw new Error("aucun opening avec un autre fichier");
    await block(page, theme.video.url);
    await page.goto("parametres");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await idb(page, "meta", {
      key: "queue",
      value: { seed: 1, draws: 0, current: theme.id, lastFranchise: null },
    });
    await page.goto("partie?mute");
    await loaded(page);
    await expect
      .poll(() => idb(page, "reports"))
      .toMatchObject([{ themeId: theme.id, type: "video", auto: true, source: theme.video.url }]);
    await expect(toast(page)).toBeEmpty();
  });
});

test.describe("mobile", { tag: "@mobile" }, () => {
  test("report at the finger: the menu fits, the video does not pause", async ({ page }) => {
    await block(page);
    await page.goto("partie?mute");
    await loaded(page);
    const wasPaused = await paused(page);
    await video(page).tap();
    await trigger(page).tap();
    const box = await page.getByRole("menu").boundingBox();
    const size = page.viewportSize();
    if (!box || !size) throw new Error("menu invisible");
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    for (const item of await page.getByRole("menuitemcheckbox").all())
      expect((await item.boundingBox())?.height).toBeGreaterThanOrEqual(37.5);
    await choice(page, "Mauvaise vidéo").tap();
    await expect(toast(page)).toContainText("Vidéo signalée");
    expect(await paused(page)).toBe(wasPaused);
    // Chosen again: taken back.
    await video(page).tap();
    await trigger(page).tap();
    await expect(choice(page, "Mauvaise vidéo")).toHaveAttribute("aria-checked", "true");
    await choice(page, "Mauvaise vidéo").tap();
    await expect(toast(page)).toContainText("Signalement retiré");
    await expect.poll(() => idb(page, "reports")).toEqual([]);
  });
});
