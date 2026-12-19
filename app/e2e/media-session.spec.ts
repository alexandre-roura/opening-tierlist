import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// Headless Chromium receives no real media key: the page's own handlers are recorded, then called.
// Same silent clip as game.spec.ts; nothing real is fetched, and the page runs with ?mute.
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));

type Recorded = Window & { mediaHandlers: Record<string, MediaSessionActionHandler> };

async function record(page: Page) {
  await page.addInitScript(() => {
    const handlers: Record<string, MediaSessionActionHandler> = {};
    (window as unknown as Recorded).mediaHandlers = handlers;
    const real = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
    navigator.mediaSession.setActionHandler = (action, handler) => {
      real(action, handler);
      if (handler) handlers[action] = handler;
      else delete handlers[action];
    };
  });
}

async function setup(page: Page, { video = true } = {}) {
  await page.route(/^https:\/\/(a\.animethemes\.moe|www\.youtube(-nocookie)?\.com)\//, (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.route("https://s4.anilist.co/**", (route) => route.fulfill({ status: 404, body: "" }));
  await page.route("https://v.animethemes.moe/**", (route) => {
    if (!video) return route.fulfill({ status: 404, body: "" });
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
  await page.goto("partie?mute");
  await expect(title(page)).toBeVisible();
}

const card = (page: Page) => page.locator("[data-drag-handle]");
const title = (page: Page) => card(page).locator("h1");
const actions = (page: Page) =>
  page.evaluate(() => Object.keys((window as unknown as Recorded).mediaHandlers).sort());
const press = (page: Page, action: MediaSessionAction, seekTime?: number) =>
  page.evaluate(([a, t]) => (window as unknown as Recorded).mediaHandlers[a]?.({ action: a, seekTime: t }), [
    action,
    seekTime,
  ] as const);
const state = (page: Page) => page.evaluate(() => navigator.mediaSession.playbackState);
const shown = (page: Page) =>
  page.evaluate(() => {
    const m = navigator.mediaSession.metadata;
    return m && { title: m.title, artist: m.artist, artwork: m.artwork.map((a) => a.src) };
  });
const now = (page: Page) => page.getByRole("slider").getAttribute("aria-valuenow").then(Number);

const ALL = ["nexttrack", "pause", "play", "seekbackward", "seekforward", "seekto"];

test.describe("media session", { tag: "@desktop" }, () => {
  test("media keys pause, play, seek and skip", async ({ page }) => {
    await record(page);
    await setup(page);
    expect(await actions(page)).toEqual(ALL);
    await expect.poll(() => state(page)).toBe("playing");

    await press(page, "pause");
    await expect(card(page).getByRole("button", { name: "Lecture" })).toBeVisible();
    await expect.poll(() => state(page)).toBe("paused");
    // Said twice, still paused.
    await press(page, "pause");
    await expect.poll(() => state(page)).toBe("paused");

    await press(page, "seekto", 10);
    await expect.poll(() => now(page)).toBe(10);
    await press(page, "seekforward");
    await expect.poll(() => now(page)).toBe(15);
    await press(page, "seekbackward");
    await expect.poll(() => now(page)).toBe(10);

    await press(page, "play");
    await expect(card(page).getByRole("button", { name: "Pause" })).toBeVisible();
    await expect.poll(() => state(page)).toBe("playing");

    const first = (await title(page).textContent()) ?? "";
    await press(page, "nexttrack");
    await expect(title(page)).not.toHaveText(first);
    await expect(page.locator('[role="status"]:not([id^="DndLiveRegion"])')).toContainText(
      `« ${first} » passé`,
    );
  });

  test("shows the opening on screen only, then nothing off the page", async ({ page }) => {
    await record(page);
    await setup(page);
    const onScreen = async () => ({
      title: await title(page).textContent(),
      artist: await card(page).locator("h1 + p").textContent(),
    });
    await expect.poll(() => shown(page)).toMatchObject(await onScreen());
    for (const src of (await shown(page))?.artwork ?? []) {
      expect(src).toMatch(/^(data:|http:\/\/localhost:)/);
    }

    const ranked = await onScreen();
    await page.getByRole("button", { name: "Classer en A" }).click();
    await expect(title(page)).not.toHaveText(ranked.title ?? "");
    const current = await onScreen();
    await expect.poll(() => shown(page)).toMatchObject(current);

    // Replay: that opening, and no next track.
    await page.locator('[data-tier="A"] [data-theme-id]').first().click();
    await expect(title(page)).toHaveText(ranked.title ?? "");
    await expect.poll(() => shown(page)).toMatchObject(ranked);
    expect(await actions(page)).toEqual(ALL.filter((a) => a !== "nexttrack"));
    await page.keyboard.press("Escape");
    await expect(title(page)).toHaveText(current.title ?? "");
    await expect.poll(() => shown(page)).toMatchObject(current);
    expect(await actions(page)).toEqual(ALL);

    await page.getByRole("button", { name: "Modifier les tiers" }).click();
    await expect.poll(() => actions(page)).toEqual(ALL.filter((a) => a !== "nexttrack"));
    await page.getByRole("button", { name: "Terminé" }).click();
    await expect.poll(() => actions(page)).toEqual(ALL);

    await page.getByRole("link", { name: "Liste" }).click();
    await expect(title(page)).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(await shown(page)).toBeNull();
    expect(await state(page)).toBe("none");
  });

  test("unavailable video keeps only the next track", async ({ page }) => {
    await record(page);
    await setup(page, { video: false });
    await expect(card(page).getByText("Vidéo indisponible")).toBeVisible();
    await expect.poll(() => actions(page)).toEqual(["nexttrack"]);
    expect(await state(page)).toBe("none");
  });

  test("plays without Media Session", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "mediaSession", { value: undefined });
    });
    await setup(page);
    const first = (await title(page).textContent()) ?? "";
    await card(page).getByRole("button", { name: "Passer" }).click();
    await expect(title(page)).not.toHaveText(first);
    expect(errors).toEqual([]);
  });
});
