import { readFileSync } from "node:fs";
import { type CDPSession, expect, type Locator, type Page, test } from "@playwright/test";

// The real videos and covers are never fetched: every video request gets a silent 90 s clip, every AniList
// image a 1×1 PNG, and the page always runs with ?mute.
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

async function setup(page: Page, { video = "ok" }: { video?: "ok" | "404" } = {}) {
  await page.route("https://v.animethemes.moe/**", (route) => {
    if (video === "404") return route.fulfill({ status: 404, body: "" });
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
  // Aucun secours réel pendant les tests : ni piste audio ni lecteur YouTube.
  await page.route("https://a.animethemes.moe/**", (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/^https:\/\/www\.youtube(-nocookie)?\.com\//, (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.route("https://s4.anilist.co/**", (route) =>
    route.fulfill({ status: 200, headers: { "content-type": "image/png" }, body: PIXEL }),
  );
  await page.goto("partie?mute");
  await expect(title(page)).toBeVisible();
}

const card = (page: Page) => page.locator("[data-drag-handle]");
const title = (page: Page) => card(page).locator("h1");
const tiles = (page: Page, tier: string) => page.locator(`[data-tier="${tier}"] [data-theme-id]`);
const zone = (page: Page, tier: string) => page.locator(`[data-tier="${tier}"] [data-tiles]`);
/** The undo toast's live region (dnd-kit has its own role=status region for announcements). */
const toast = (page: Page) => page.locator('[role="status"]:not([id^="DndLiveRegion"])');
/** The draggable frame around the card: `position: fixed` while the card floats. */
const isFloating = (page: Page) =>
  card(page).evaluate((el) => getComputedStyle(el.parentElement as HTMLElement).position === "fixed");

async function center(loc: Locator) {
  const box = await loc.boundingBox();
  if (!box) throw new Error("element not visible");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The drag ghost settles (0.28 s transition) at one tile, ±1 px, in both dimensions. */
async function expectGhostSize(page: Page, px: number) {
  const ghost = page.locator("[data-ghost]");
  const off = async () => {
    const box = await ghost.boundingBox();
    return box ? Math.max(Math.abs(box.width - px), Math.abs(box.height - px)) : Number.POSITIVE_INFINITY;
  };
  await expect.poll(off).toBeLessThanOrEqual(1);
}

/** Mouse drag: press, 10 px to start the drag, then glide to the target; released by the caller. */
async function dragTo(page: Page, from: Locator, to: Locator) {
  const a = await center(from);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 10, a.y + 10, { steps: 3 });
  const b = await center(to);
  await page.mouse.move(b.x, b.y, { steps: 12 });
}

test.describe("desktop", { tag: "@desktop" }, () => {
  test("drag card into B then undo", async ({ page }) => {
    await setup(page);
    await dragTo(page, title(page), zone(page, "B"));

    // While hovering a row: the ghost has shrunk to a tile and the hole is shown.
    await expectGhostSize(page, 82.5);
    await expect(page.locator('[data-tier="B"] [data-hole]')).toBeVisible();

    await page.mouse.up();
    await expect(tiles(page, "B")).toHaveCount(1);
    await expect(toast(page)).toContainText("en B");

    await toast(page).getByRole("button", { name: "Annuler" }).click();
    await expect(tiles(page, "B")).toHaveCount(0);
    await expect(toast(page)).toContainText("Annulé");

    // The keyboard shortcut undoes too.
    await page.getByRole("button", { name: "Classer en S" }).click();
    await expect(tiles(page, "S")).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(tiles(page, "S")).toHaveCount(0);
  });

  test("reload keeps current opening and ranks", async ({ page }) => {
    await setup(page);
    const first = (await title(page).textContent()) ?? "";
    await page.getByRole("button", { name: "Classer en A" }).click();
    await expect(tiles(page, "A")).toHaveCount(1);
    await expect(title(page)).not.toHaveText(first);
    const before = (await title(page).textContent()) ?? "";

    await page.reload();
    await expect(tiles(page, "A")).toHaveCount(1);
    await expect(title(page)).toHaveText(before);
  });

  test("move tile between tiers", async ({ page }) => {
    await setup(page);
    await page.getByRole("button", { name: "Classer en A" }).click();
    await expect(tiles(page, "A")).toHaveCount(1);

    await dragTo(page, tiles(page, "A").first(), zone(page, "S"));
    await expect(page.locator('[data-tier="S"] [data-hole]')).toBeVisible();
    await page.mouse.up();
    await expect(tiles(page, "S")).toHaveCount(1);
    await expect(tiles(page, "A")).toHaveCount(0);
    await expect(toast(page)).toContainText("déplacé en S");
  });

  test("a ranked tile's ghost follows the pointer", async ({ page }) => {
    await setup(page);
    await page.getByRole("button", { name: "Classer en A" }).click();
    // the next opening must be drawn before ranking it
    await expect(tiles(page, "A")).toHaveCount(1);
    await expect(page.locator("[data-theme-id]").first()).toBeAttached();
    await expect(async () => {
      await page.getByRole("button", { name: "Classer en S" }).click();
      await expect(tiles(page, "S")).toHaveCount(1, { timeout: 500 });
    }).toPass();

    const ghostCenter = async () => {
      const box = await page.locator("[data-ghost]").boundingBox();
      return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
    };
    const near = async (x: number, y: number) => {
      const c = await ghostCenter();
      return c ? Math.max(Math.abs(c.x - x), Math.abs(c.y - y)) : Number.POSITIVE_INFINITY;
    };
    const a = await center(tiles(page, "A").first());
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 10, a.y + 10, { steps: 3 });
    await expect.poll(() => near(a.x + 10, a.y + 10)).toBeLessThanOrEqual(4);
    // Over another row (S: away from the bottom edge, which scrolls the page) the hole re-renders the rows: the ghost must stay under the pointer.
    const b = await center(zone(page, "S"));
    await page.mouse.move(b.x, b.y, { steps: 12 });
    await expect(page.locator('[data-tier="S"] [data-hole]')).toBeVisible();
    await expect.poll(() => near(b.x, b.y)).toBeLessThanOrEqual(4);
    await page.mouse.up();
    await expect(tiles(page, "S")).toHaveCount(2);
  });

  test("seek and mode keep position", async ({ page }) => {
    await setup(page);
    const video = card(page).locator("video");
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(1);
    const slider = page.getByRole("slider");
    await expect(slider).toHaveAttribute("aria-valuemax", "25");

    const box = await slider.boundingBox();
    if (!box) throw new Error("slider not visible");
    await slider.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect
      .poll(async () => Number(await slider.getAttribute("aria-valuenow")))
      .toBeGreaterThanOrEqual(12);

    const version = card(page).getByRole("group", { name: "Version" });
    await expect(version.getByRole("button", { name: "Extrait" })).toHaveAttribute("aria-pressed", "true");
    await version.getByRole("button", { name: "Complet" }).click();
    await expect(version.getByRole("button", { name: "Complet" })).toHaveAttribute("aria-pressed", "true");
    await version.getByRole("button", { name: "Extrait" }).click();
    await expect(version.getByRole("button", { name: "Extrait" })).toHaveAttribute("aria-pressed", "true");

    await expect(slider).toHaveAttribute("aria-valuemax", "25");
    const now = Number(await slider.getAttribute("aria-valuenow"));
    expect(now).toBeGreaterThanOrEqual(12);
    expect(now).toBeLessThanOrEqual(25);
    await expect(slider).not.toHaveAttribute("aria-valuetext", /^0:00 /);
  });

  test("replay a ranked opening then return", async ({ page }) => {
    await setup(page);
    const ranked = (await title(page).textContent()) ?? "";
    await page.getByRole("button", { name: "Classer en A" }).click();
    await expect(tiles(page, "A")).toHaveCount(1);
    await expect(title(page)).not.toHaveText(ranked);
    const current = (await title(page).textContent()) ?? "";

    // the current opening, in Complet, around 0:45
    const video = card(page).locator("video");
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(1);
    const version = card(page).getByRole("group", { name: "Version" });
    await version.getByRole("button", { name: "Complet" }).click();
    const slider = page.getByRole("slider");
    const box = await slider.boundingBox();
    if (!box) throw new Error("slider not visible");
    await slider.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(40);
    const before = await video.evaluate((v: HTMLVideoElement) => v.currentTime);

    await tiles(page, "A").first().click();
    await expect(title(page)).toHaveText(ranked);
    const banner = card(page).locator("p", { hasText: "Réécoute · classé en" });
    // Both card states, whatever the viewport: floating (scrolled down) has no banner and « Retour » in place
    // of Passer; at the top, the banner.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => isFloating(page)).toBe(true);
    await expect(banner).toHaveCount(0);
    await expect(card(page).getByRole("button", { name: "Retour", exact: true })).toBeVisible();
    await expect(card(page).getByRole("button", { name: "Passer" })).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => isFloating(page)).toBe(false);
    await expect(banner).toHaveText(/^Réécoute · classé en A/);
    await expect(version.getByRole("button", { name: "Extrait" })).toHaveAttribute("aria-pressed", "true");
    await expect(tiles(page, "A").first()).toHaveAttribute("data-replaying");
    await expect(card(page).getByRole("button", { name: "Passer" })).toHaveCount(0);

    await page.keyboard.press("1");
    await expect(tiles(page, "S")).toHaveCount(1);
    await expect(tiles(page, "A")).toHaveCount(0);
    await expect(toast(page)).toContainText("déplacé en S");
    await expect(banner).toHaveText(/^Réécoute · classé en S/);
    await expect(title(page)).toHaveText(ranked);

    await banner.getByRole("button", { name: "Retour à la partie" }).click();
    await expect(title(page)).toHaveText(current);
    await expect(banner).toHaveCount(0);
    await expect(version.getByRole("button", { name: "Complet" })).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
      .toBeGreaterThanOrEqual(before - 0.5);
    expect(await video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeLessThan(before + 10);
    await expect(page.locator("[data-theme-id]")).toHaveCount(1);
    await expect(card(page).getByRole("button", { name: "Passer" })).toBeVisible();
  });

  test("intro button plays 0:00–0:10", async ({ page }) => {
    await setup(page);
    const video = card(page).locator("video");
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(1);
    await card(page).getByRole("button", { name: "Intro" }).click();
    const slider = page.getByRole("slider");
    await expect(slider).toHaveAttribute("aria-valuemin", "0");
    await expect(slider).toHaveAttribute("aria-valuemax", "10");
    await expect(slider).toHaveAttribute("aria-valuetext", /^0:0\d sur 0:10$/);
  });

  test("unavailable video still lets you skip", async ({ page }) => {
    await setup(page, { video: "404" });
    await expect(card(page).getByText("Vidéo indisponible")).toBeVisible();
    const first = (await title(page).textContent()) ?? "";
    await card(page).getByRole("button", { name: "Passer" }).click();
    await expect(toast(page)).toContainText("passé");
    await expect(title(page)).not.toHaveText(first);
  });

  test("rename and add a tier then rank into it", async ({ page }) => {
    await setup(page);
    await page.getByRole("button", { name: "Modifier les tiers" }).click();
    const s = page.getByRole("textbox", { name: "Nom du tier S" });
    await s.fill("GOAT");
    await s.press("Enter");
    await expect(page.getByRole("textbox", { name: "Nom du tier GOAT" })).toHaveValue("GOAT");

    await page.getByRole("button", { name: "Ajouter un tier" }).click();
    const added = page.getByRole("textbox", { name: "Nom du tier Nouveau" });
    await expect(added).toBeFocused();
    // the field's text is selected: typing replaces it
    await page.keyboard.type("Pépites");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Nom du tier Pépites" })).toBeVisible();
    await page.getByRole("button", { name: "Terminé" }).click();

    const label = page.getByRole("button", { name: "Classer en Pépites" });
    await expect(label).toBeVisible();
    await expect(page.getByRole("button", { name: "Classer en GOAT" })).toBeVisible();
    const id = await page.locator("[data-tier]").filter({ has: label }).getAttribute("data-tier");
    expect(id).toBeTruthy();
    const song = (await title(page).textContent()) ?? "";
    await page.keyboard.press("6");
    await expect(tiles(page, id as string)).toHaveCount(1);
    await expect(toast(page)).toContainText(`« ${song} » en Pépites`);
  });

  test("player floats bottom-right while scrolled and comes back at the top", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await setup(page);
    expect(await isFloating(page)).toBe(false);
    // With 6 openings and an empty board the page is shorter than 1000 px: pad it as a full board would.
    await page.addStyleTag({ content: "main { padding-bottom: 1500px; }" });

    const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    let y = 0;
    while (!(await isFloating(page))) {
      y += 10;
      if (y > max) throw new Error(`never floated (max scroll ${max}px)`);
      await page.evaluate((top) => scrollTo(0, top), y);
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    const box = await card(page).boundingBox();
    if (!box) throw new Error("floating card not visible");
    // The page is the window less the place kept for the scrollbar.
    const width = await page.evaluate(() => document.documentElement.offsetWidth);
    expect(width - (box.x + box.width)).toBeLessThanOrEqual(20);
    expect(1000 - (box.y + box.height)).toBeLessThanOrEqual(20);
    expect(box.width).toBeLessThan(400);

    while (y > 0) {
      y = Math.max(0, y - 10);
      await page.evaluate((top) => scrollTo(0, top), y);
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    await expect.poll(() => isFloating(page)).toBe(false);
  });
});

// --- Mobile: real touch sequences through CDP (Playwright's touchscreen only taps) ---------------------------

type Pt = { x: number; y: number };

async function touch(cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", p?: Pt) {
  await cdp.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: p ? [{ x: Math.round(p.x), y: Math.round(p.y) }] : [],
  });
}

async function touchPath(cdp: CDPSession, from: Pt, to: Pt, steps: number) {
  for (let i = 1; i <= steps; i++) {
    await touch(cdp, "touchMove", {
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    });
  }
}

/** Resolves once the fling after a swipe is over: scrollY unchanged for 10 frames in a row. */
function scrollSettled(page: Page) {
  return page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = scrollY;
        let still = 0;
        const tick = () => {
          still = scrollY === last ? still + 1 : 0;
          last = scrollY;
          if (still >= 10) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}

test.describe("mobile", { tag: "@mobile" }, () => {
  test("long press drags, quick swipe scrolls", async ({ page }) => {
    await setup(page);
    const cdp = await page.context().newCDPSession(page);

    // Quick swipe on the card: the page scrolls, no drag starts, nothing is ranked. The page is padded so
    // the swipe has room to scroll (the 6-opening page only scrolls ~50 px); a drag would set
    // body[data-dragging], which the observer records.
    await page.addStyleTag({ content: "main { padding-bottom: 1500px; }" });
    await page.evaluate(() => {
      const w = window as unknown as { dragged: boolean };
      w.dragged = false;
      new MutationObserver(() => {
        if (document.body.hasAttribute("data-dragging")) w.dragged = true;
      }).observe(document.body, { attributes: true, attributeFilter: ["data-dragging"] });
    });
    const before = await page.evaluate(() => scrollY);
    const s = await center(title(page));
    await touch(cdp, "touchStart", s);
    await touchPath(cdp, s, { x: s.x, y: s.y - 300 }, 6);
    await touch(cdp, "touchEnd");
    await scrollSettled(page);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(before + 100);
    expect(await page.evaluate(() => (window as unknown as { dragged: boolean }).dragged)).toBe(false);
    await expect(page.locator("[data-theme-id]")).toHaveCount(0);
    await expect(toast(page)).toBeEmpty();

    // Long press (held until the drag activates, past the 250 ms delay) then move to C: ranked in C.
    // Scrolled 100 px: at the very top, C sits in the bottom 60 px where a drag auto-scrolls the page, so the
    // finger resting on C would end up over D. The card stays in the flow (not floating) at 100 px.
    await page.evaluate(() => scrollTo(0, 100));
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(100);
    // The card leaves its floating frame once back up: measured only then.
    await expect.poll(() => isFloating(page)).toBe(false);
    const a = await center(title(page));
    const b = await center(zone(page, "C"));
    expect(b.y).toBeLessThan((page.viewportSize()?.height ?? 0) - 60);
    await touch(cdp, "touchStart", a);
    await expect(page.locator("body[data-dragging]")).toHaveCount(1);
    await touchPath(cdp, a, b, 12);
    await expect(page.locator('[data-tier="C"] [data-hole]')).toBeVisible();
    await expectGhostSize(page, 60);
    await touch(cdp, "touchEnd");
    await expect(tiles(page, "C")).toHaveCount(1);
    await expect(toast(page)).toContainText("en C");
  });

  test("floating player", async ({ page }) => {
    await setup(page);
    expect(await isFloating(page)).toBe(false);
    // The 6-opening board fits under the card (the page scrolls ~50 px): pad it as a full board would.
    await page.addStyleTag({ content: "main { padding-bottom: 1500px; }" });
    const board = await page.locator('[data-tier="S"]').boundingBox();
    await page.evaluate((top) => scrollTo(0, top), (board?.y ?? 0) - 16);
    await expect.poll(() => isFloating(page)).toBe(true);
    const vw = page.viewportSize()?.width ?? 0;
    const box = await card(page).boundingBox();
    if (!box) throw new Error("floating card not visible");
    // Full width, less the 0.5rem inset on each side.
    expect(box.width).toBeGreaterThanOrEqual(vw - 16);
    expect(box.x).toBeLessThanOrEqual(8);
    await expect(card(page)).toBeInViewport();
  });
});
