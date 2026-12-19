import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// No real network: every remote media request is answered here. Videos get a silent 90 s clip, images a 1×1 PNG,
// the YouTube embed an empty page and its IFrame API script an empty script. Anything else off localhost is aborted.
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

async function setup(page: Page, { media = "ok" }: { media?: "ok" | "fail" } = {}) {
  const fail = media === "fail";
  // Flows that reach /partie through in-app links lose ?mute: every media element is kept muted, as ?mute would.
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
  // Registered first so the specific routes below take precedence.
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.route("https://v.animethemes.moe/**", (route) => {
    if (fail) return route.fulfill({ status: 404, body: "" });
    // Honour Range requests so the media element can seek.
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
  const png = (route: Parameters<Parameters<Page["route"]>[1]>[0]) =>
    route.fulfill({ status: 200, headers: { "content-type": "image/png" }, body: PIXEL });
  await page.route("https://s4.anilist.co/**", png);
  await page.route(/^https:\/\/[^/]*tenor\.com\//, (route) =>
    fail ? route.fulfill({ status: 404, body: "" }) : png(route),
  );
  // The criteria's media, served by the app itself.
  if (fail) {
    await page.route(/\/content\/assets\/[^?]+\.(webp|webm)$/, (route) =>
      route.fulfill({ status: 404, body: "" }),
    );
  }
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    fail
      ? route.fulfill({ status: 404, body: "" })
      : route.fulfill({
          status: 200,
          headers: { "content-type": "text/html" },
          body: "<!doctype html><title>yt</title>",
        }),
  );
  await page.route("https://www.youtube.com/iframe_api", (route) =>
    fail
      ? route.fulfill({ status: 404, body: "" })
      : route.fulfill({ status: 200, headers: { "content-type": "text/javascript" }, body: "" }),
  );
}

const homeTitle = (page: Page) => page.getByRole("heading", { level: 1, name: "Tier list Openings" });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Avez-vous déjà joué avant ?" });
const status = (page: Page) => page.getByText(/^Diapositive \d sur 7$/);
const slideTitle = (page: Page) => page.locator("article[aria-hidden='false'] h2");
const tiles = (page: Page, tier: string) => page.locator(`[data-tier="${tier}"] [data-theme-id]`);
const gameCard = (page: Page) => page.locator("[data-drag-handle]");
/** The undo toast's live region (dnd-kit has its own role=status region for announcements). */
const toast = (page: Page) => page.locator('[role="status"]:not([id^="DndLiveRegion"])');

async function openGame(page: Page) {
  await page.goto("partie?mute");
  await expect(gameCard(page).locator("h1")).toBeVisible();
}

test.describe("desktop", { tag: "@desktop" }, () => {
  test("never played: dialog then intro then game", async ({ page }) => {
    await setup(page);
    await page.goto("");
    await page.getByRole("button", { name: "Commencer la Tier list" }).click();
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole("button", { name: "Je n'ai jamais joué" }).click();

    await expect(page).toHaveURL(/\/intro$/);
    await expect(status(page)).toHaveText("Diapositive 1 sur 7");
    for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
    await expect(status(page)).toHaveText("Diapositive 7 sur 7");
    await expect(slideTitle(page)).toHaveText("C'est parti !! 🥳🥳🤪");
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(/\/partie$/);
  });

  test("already played goes straight to game", async ({ page }) => {
    await setup(page);
    await page.goto("");
    await page.getByRole("button", { name: "Commencer la Tier list" }).click();
    await dialog(page).getByRole("button", { name: "J'ai déjà joué à ce jeu avant" }).click();
    await expect(page).toHaveURL(/\/partie$/);
    await expect(gameCard(page)).toBeVisible();
    // Reached by a link, without ?mute: the game's video is muted all the same.
    const video = gameCard(page).locator("video");
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
  });

  test("Fermer closes the dialog", async ({ page }) => {
    await setup(page);
    await page.goto("");
    await page.getByRole("button", { name: "Commencer la Tier list" }).click();
    await dialog(page).getByRole("button", { name: "Fermer" }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Commencer la Tier list" })).toBeFocused();
  });

  test("skip and Escape leave the intro", async ({ page }) => {
    await setup(page);
    await page.goto("intro");
    await page.getByRole("button", { name: "Passer l'intro" }).click();
    await expect(page).toHaveURL(/\/partie$/);

    await page.goto("intro");
    await expect(status(page)).toHaveText("Diapositive 1 sur 7");
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/partie$/);
  });

  test("intro still works when media fail", async ({ page }) => {
    await setup(page, { media: "fail" });
    await page.goto("intro");
    await expect(status(page)).toHaveText("Diapositive 1 sur 7");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(status(page)).toHaveText("Diapositive 3 sur 7");

    // Amendment 1: no visible caption. The empty frame stays (labelled for screen readers), the image is gone.
    const frame = page.getByRole("img", { name: "Zidane, « c'est les émotions »" });
    await expect(frame).toBeVisible();
    await expect(frame.locator("img")).toHaveCount(0);
    await expect(page.getByText("Zidane, « c'est les émotions »", { exact: true })).toHaveCount(0);

    await page.keyboard.press("ArrowRight");
    await expect(status(page)).toHaveText("Diapositive 4 sur 7");
  });

  test("reduced motion uses a fade", async ({ page }) => {
    await setup(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("intro");
    await expect(status(page)).toHaveText("Diapositive 1 sur 7");
    await page.keyboard.press("ArrowRight");
    await expect(status(page)).toHaveText("Diapositive 2 sur 7");
    const name = await page
      .locator("article[aria-hidden='false']")
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(name).toContain("fadein");
    expect(name).not.toContain("rebond");
  });

  test("clip length and start version apply in game", async ({ page }) => {
    await setup(page);
    await page.goto("parametres");
    const clip = page.getByRole("group", { name: "Durée de l'extrait" });
    await clip.getByRole("button", { name: "15 s" }).click();
    await expect(clip.getByRole("button", { name: "15 s" })).toHaveAttribute("aria-pressed", "true");
    const start = page.getByRole("group", { name: "Version au lancement" });
    await start.getByRole("button", { name: "Intro" }).click();
    await expect(start.getByRole("button", { name: "Intro" })).toHaveAttribute("aria-pressed", "true");

    await openGame(page);
    const version = gameCard(page).getByRole("group", { name: "Version" });
    await expect(version.getByRole("button", { name: "Intro" })).toHaveAttribute("aria-pressed", "true");
    await version.getByRole("button", { name: "Extrait" }).click();
    // No visible time (DESIGN.md, Barre de lecture): the clip's length is on the slider.
    const slider = page.getByRole("slider");
    await expect(slider).toHaveAttribute("aria-valuemax", "15");
    await expect(slider).toHaveAttribute("aria-valuetext", / sur 0:15$/);
  });

  test("export, wipe, import round trip", async ({ page }) => {
    await setup(page);
    await openGame(page);
    await page.keyboard.press("2");
    await expect(tiles(page, "A")).toHaveCount(1);

    await page.goto("parametres");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exporter" }).click(),
    ]);
    const file = await download.path();

    await page.getByRole("button", { name: "Tout effacer" }).click();
    await expect(toast(page)).toContainText("Tier list effacée");
    // Amendment 1: the home shows no « classé » count, ever; the board tells instead.
    await page.goto("");
    await expect(homeTitle(page)).toBeVisible();
    await expect(page.getByText(/classé/)).toHaveCount(0);
    await openGame(page);
    await expect(tiles(page, "A")).toHaveCount(0);

    await page.goto("parametres");
    await page.locator('input[type="file"]').setInputFiles(file);
    await expect(toast(page)).toContainText("Sauvegarde importée");
    await openGame(page);
    await expect(tiles(page, "A")).toHaveCount(1);
  });

  test("the same menu on every app page, the game included", async ({ page }) => {
    await setup(page);
    for (const path of ["partie", "liste", "criteres", "parametres"]) {
      await page.goto(path);
      const menu = page.getByRole("banner").getByRole("navigation", { name: "Menu principal" });
      await expect(menu).toBeVisible();
      for (const link of ["Partie", "Liste", "Critères", "Paramètres"])
        await expect(menu.getByRole("link", { name: link })).toBeVisible();
    }
    await page.goto("./");
    await expect(
      page.getByRole("navigation", { name: "Menu principal" }).getByRole("link", { name: "Liste" }),
    ).toBeVisible();
  });

  test("the wipe's toast follows in-app navigation, once, then expires", async ({ page }) => {
    await setup(page);
    await page.goto("parametres");
    await page.getByRole("button", { name: "Tout effacer" }).click();
    await expect(toast(page)).toContainText("Tier list effacée");
    const menu = page.getByRole("navigation", { name: "Menu principal" });
    for (const link of ["Critères", "Partie"]) {
      await menu.getByRole("link", { name: link }).click();
      await expect(toast(page)).toHaveCount(1);
      await expect(toast(page).getByRole("button", { name: "Annuler" })).toBeInViewport();
    }
    await expect(toast(page)).toBeEmpty({ timeout: 12_000 });
  });

  test("Modifier les tiers opens the editor", async ({ page }) => {
    await setup(page);
    await page.goto("parametres");
    await page.getByRole("link", { name: "Modifier les tiers" }).click();
    await expect(page).toHaveURL(/\/partie$/);
    await expect(page.getByRole("button", { name: "Terminé" })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: "Modifier les tiers" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Terminé" })).toHaveCount(0);
  });

  test("brand goes home", async ({ page }) => {
    await setup(page);
    await openGame(page);
    await page.getByRole("link", { name: "Openings", exact: true }).click();
    await expect(homeTitle(page)).toBeVisible();
  });
});

test.describe("mobile", { tag: "@mobile" }, () => {
  test("home, dialog and intro fit the screen", async ({ page }) => {
    await setup(page);
    await page.goto("");
    await page.getByRole("button", { name: "Commencer la Tier list" }).tap();
    const first = await dialog(page).getByRole("button", { name: "Je n'ai jamais joué" }).boundingBox();
    const second = await dialog(page)
      .getByRole("button", { name: "J'ai déjà joué à ce jeu avant" })
      .boundingBox();
    if (!first || !second) throw new Error("choices not visible");
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);

    await page.goto("intro");
    const width = page.viewportSize()?.width ?? 0;
    const box = await page.locator("article[aria-hidden='false']").boundingBox();
    if (!box) throw new Error("slide not visible");
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);

    await page.getByRole("button", { name: "Suivant" }).tap();
    await expect(slideTitle(page)).toHaveText("1. La musicalité");
  });
});
