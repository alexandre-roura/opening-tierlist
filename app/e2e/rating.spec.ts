import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// Same isolation as game.spec.ts: a silent local clip for every video, a 1×1 PNG for every cover, no YouTube,
// and the page always runs with ?mute.
const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

async function setup(page: Page) {
  await page.route("https://v.animethemes.moe/**", (route) => {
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
  await page.route("https://a.animethemes.moe/**", (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/^https:\/\/www\.youtube(-nocookie)?\.com\//, (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.route("https://s4.anilist.co/**", (route) =>
    route.fulfill({ status: 200, headers: { "content-type": "image/png" }, body: PIXEL }),
  );
  await page.route("https://media.tenor.com/**", (route) =>
    route.fulfill({ status: 200, headers: { "content-type": "image/png" }, body: PIXEL }),
  );
  await page.goto("partie?mute");
  await expect(title(page)).toBeVisible();
}

const card = (page: Page) => page.locator("[data-drag-handle]");
const title = (page: Page) => card(page).locator("h1");
const tiles = (page: Page, tier: string) => page.locator(`[data-tier="${tier}"] [data-theme-id]`);
const notes = (page: Page) => page.getByRole("dialog", { name: "Notes" });
const score = (page: Page, criterion: string, n: number) =>
  notes(page)
    .getByRole("radiogroup", { name: criterion })
    .getByRole("radio", { name: String(n) });
/** Waits for the entrance of the notes (0.2s): a click during it may make Playwright scroll the page. */
const settled = (page: Page) =>
  notes(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)).then(() => true));
const video = (page: Page) => card(page).locator("video");
const playing = (page: Page) => video(page).evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0);
const showNote = (page: Page) => notes(page).getByRole("button", { name: "Afficher la note" });
const radar = (page: Page) => notes(page).getByRole("img", { name: /^Musicalité .*Cohérence/ });

const SCORES = [
  ["Musicalité", 5],
  ["Émotions", 4],
  ["Trigger", 4],
  ["Visuel", 3],
  ["Cohérence", 4],
] as const;

test.describe("desktop", { tag: "@desktop" }, () => {
  test("« Classer en X » in the notes ranks the opening there; Annuler takes it back", async ({ page }) => {
    await setup(page);
    const first = (await title(page).textContent()) ?? "";
    await page.getByRole("button", { name: "Noter" }).click();
    await settled(page);
    await score(page, "Musicalité", 2).click();
    await expect(page.locator("[data-tier] [data-theme-id]")).toHaveCount(0);

    // One score: the note is hidden until asked for, on the board too.
    await expect(notes(page).getByRole("button", { name: /^Classer en/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /suggéré/ })).toHaveCount(0);
    await showNote(page).click();
    await notes(page).getByRole("button", { name: "Classer en C", exact: true }).click();
    await expect(notes(page)).toHaveCount(0);
    await expect(tiles(page, "C")).toHaveCount(1);
    await expect(page.locator("[data-tier] [data-theme-id]")).toHaveCount(1);
    await expect(title(page)).not.toHaveText(first);

    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(page.locator("[data-tier] [data-theme-id]")).toHaveCount(0);
    await expect(title(page)).toHaveText(first);
  });

  test("rate an opening, the note is revealed, rank it, find the notes again on replay", async ({ page }) => {
    await setup(page);
    const first = (await title(page).textContent()) ?? "";
    // Muted and playing: the notes must not stop it.
    await expect.poll(() => playing(page)).toBe(true);

    await page.getByRole("button", { name: "Noter" }).click();
    await expect(notes(page)).toBeVisible();
    await settled(page);
    // In the middle of the page: the tier letters (left of the board) stay clickable.
    const vp = page.viewportSize();
    const pop = await notes(page).boundingBox();
    const letter = await page.getByRole("button", { name: "Classer en S" }).boundingBox();
    if (!vp || !pop || !letter) throw new Error("not visible");
    const width = await page.evaluate(() => document.documentElement.offsetWidth);
    expect(pop.x + pop.width / 2).toBeCloseTo(width / 2, 0);
    expect(pop.y + pop.height / 2).toBeCloseTo(vp.height / 2, 0);
    expect(letter.x + letter.width).toBeLessThan(pop.x);

    for (const [criterion, n] of SCORES.slice(0, 4)) await score(page, criterion, n).click();
    await expect(radar(page)).toHaveAccessibleName(
      "Musicalité 5, Émotions 4, Trigger 4, Visuel 3, Cohérence –",
    );
    await expect(notes(page).getByRole("status")).toBeEmpty();
    await score(page, "Cohérence", 4).click();
    await expect(notes(page).getByRole("status")).toContainText("Moyenne 4,0, suggestion : A");
    await expect(notes(page).locator("[data-suggested-tier]")).toHaveText("A");
    await expect(page.getByRole("button", { name: "Classer en A (suggéré)" })).toBeVisible();
    // The card does not move when the note appears.
    expect(await notes(page).boundingBox()).toEqual(pop);
    expect(await playing(page)).toBe(true);
    // The five notes only point to A (its letter pulses once): nothing lands on the board.
    await expect(page.locator("[data-tier] [data-theme-id]")).toHaveCount(0);

    // Escape closes it; the suggestion stays on the board.
    await page.keyboard.press("Escape");
    await expect(notes(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Noter" })).toBeFocused();
    await expect(page.getByRole("button", { name: "Classer en A (suggéré)" })).toBeVisible();

    // Ranked elsewhere than suggested: no constraint. The next opening has no notes yet.
    await page.getByRole("button", { name: "Classer en S" }).click();
    await expect(tiles(page, "S")).toHaveCount(1);
    await expect(title(page)).not.toHaveText(first);
    await expect(page.getByRole("button", { name: /suggéré/ })).toHaveCount(0);

    // Kept in IndexedDB: after a reload, a replay of the ranked opening shows its notes and its suggestion.
    await page.reload();
    await tiles(page, "S").first().click();
    await expect(title(page)).toHaveText(first);
    await expect(page.getByRole("button", { name: "Déplacer en A (suggéré)" })).toBeVisible();
    await page.keyboard.press("n");
    await expect(score(page, "Musicalité", 5)).toHaveAttribute("aria-checked", "true");
    await expect(score(page, "Visuel", 3)).toHaveAttribute("aria-checked", "true");
    // The first Escape closes the notes, the second ends the replay.
    await page.keyboard.press("Escape");
    await expect(notes(page)).toHaveCount(0);
    await expect(page.getByText(/^Réécoute/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText(/^Réécoute/)).toHaveCount(0);
  });

  test("the board stays usable: a tier letter ranks while the notes are open", async ({ page }) => {
    await setup(page);
    await page.getByRole("button", { name: "Noter" }).click();
    await settled(page);
    await page.getByRole("button", { name: "Classer en A" }).click();
    await expect(tiles(page, "A")).toHaveCount(1);
    await expect(notes(page)).toHaveCount(0);
  });

  test("keyboard only: N, digits, Tab to the next criterion", async ({ page }) => {
    await setup(page);
    // The keys are heard once the game runs, a moment after the title shows.
    await expect.poll(() => playing(page)).toBe(true);
    await page.keyboard.press("n");
    await expect(score(page, "Musicalité", 1)).toBeFocused();
    await page.keyboard.press("Digit2");
    await expect(score(page, "Musicalité", 2)).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Tab");
    await expect(score(page, "Émotions", 1)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(score(page, "Émotions", 2)).toHaveAttribute("aria-checked", "true");
    // On a button of the notes too, a digit never ranks.
    await notes(page).getByRole("button", { name: "Fermer" }).focus();
    await page.keyboard.press("Digit1");
    await expect(page.locator("[data-theme-id]")).toHaveCount(0);
    await page.keyboard.press("n");
    await expect(notes(page)).toHaveCount(0);
  });

  test("fullscreen: the panel beside the video, the radar never moves, rank without leaving", async ({
    page,
  }) => {
    await setup(page);
    const first = (await title(page).textContent()) ?? "";
    await video(page).hover();
    await page.getByRole("button", { name: "Plein écran" }).click();
    const controls = card(page).locator("[data-controls]");
    await controls.getByRole("button", { name: "Noter" }).click();
    await settled(page);
    const before = await radar(page).boundingBox();
    const panel = await notes(page).boundingBox();
    const seek = await controls.getByRole("slider").first().boundingBox();
    if (!panel || !seek) throw new Error("not visible");
    expect(panel.y + panel.height).toBeLessThanOrEqual(seek.y);

    for (const [criterion, n] of SCORES) await score(page, criterion, n).click();
    await expect(notes(page).getByRole("status")).toContainText("Moyenne 4,0, suggestion : A");
    await expect(notes(page).getByRole("radio")).toHaveCount(0);
    expect(await radar(page).boundingBox()).toEqual(before);
    // No empty room: the panel closes up on the note, right under the radar, the buttons right under the note.
    await settled(page);
    const closed = await notes(page).boundingBox();
    const rank = await notes(page).getByRole("button", { name: "Classer en A", exact: true }).boundingBox();
    if (!before || !closed || !rank) throw new Error("not visible");
    expect(closed.y).toBe(panel.y);
    expect(closed.height).toBeLessThan(panel.height - 100);
    expect(rank.y - (before.y + before.height)).toBeLessThan(100);

    await notes(page).getByRole("button", { name: "Modifier" }).click();
    await score(page, "Musicalité", 1).click();
    await showNote(page).click();
    await expect(notes(page).getByRole("status")).toContainText("Moyenne 3,2, suggestion : B");
    expect(await radar(page).boundingBox()).toEqual(before);
    await notes(page).getByRole("button", { name: "Classer en B", exact: true }).click();
    await expect(notes(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(true);

    await expect(title(page)).not.toHaveText(first);
    await expect(tiles(page, "B")).toHaveCount(1);

    // N opens it, leaving fullscreen closes it.
    await page.keyboard.press("n");
    await expect(notes(page)).toBeVisible();
    await page.evaluate(() => document.exitFullscreen());
    await expect(notes(page)).toHaveCount(0);
  });

  test("reduced motion: the note only fades in", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await setup(page);
    await page.getByRole("button", { name: "Noter" }).click();
    await score(page, "Musicalité", 5).click();
    await showNote(page).click();
    const pastille = notes(page).locator("[data-suggested-tier]");
    const anim = await pastille.evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.animationDuration, getComputedStyle(el, "::after").display];
    });
    expect(anim).toEqual(["0.2s", "none"]);
    // No count either: the average is there at once.
    await expect(notes(page).getByText("5,0", { exact: true })).toBeVisible();
  });
});

test.describe("floating", { tag: "@desktop" }, () => {
  test("the notes stay in the middle of the window when the card floats", async ({ page }) => {
    await setup(page);
    await page.getByRole("button", { name: "Noter" }).click();
    await settled(page);
    await score(page, "Musicalité", 2).click();
    const before = await notes(page).boundingBox();
    // Scrolled down to the board as a full board would let: the card floats, the notes do not move.
    await page.addStyleTag({ content: "main { padding-bottom: 1500px; }" });
    const board = await page.locator('[data-tier="S"]').boundingBox();
    await page.evaluate((top) => scrollTo(0, top), (board?.y ?? 0) - 16);
    await expect
      .poll(() => card(page).evaluate((el) => getComputedStyle(el.parentElement as HTMLElement).position))
      .toBe("fixed");
    expect(await notes(page).boundingBox()).toEqual(before);
    await expect(score(page, "Musicalité", 2)).toHaveAttribute("aria-checked", "true");
  });
});

test("the notes move by hand, stay on screen and reopen where they were left", { tag: "@desktop" }, async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "Noter" }).click();
  await settled(page);
  const box = async () => (await notes(page).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const cursor = () => notes(page).evaluate((el) => getComputedStyle(el).cursor);
  const was = await box();
  expect(await cursor()).toBe("grab");

  const at = { x: was.x + 20, y: was.y + 20 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  expect(await cursor()).toBe("grabbing");
  await page.mouse.move(at.x + 120, at.y + 60, { steps: 4 });
  await page.mouse.up();
  expect(await cursor()).toBe("grab");
  const moved = await box();
  expect(moved.x - was.x).toBeCloseTo(120, 0);
  expect(moved.y - was.y).toBeCloseTo(60, 0);

  // A score is still one click, and does not move it.
  await score(page, "Musicalité", 2).click();
  await expect(score(page, "Musicalité", 2)).toHaveAttribute("aria-checked", "true");
  expect(await box()).toEqual(moved);

  // Thrown out of the window: it stops at the edge.
  await page.mouse.move(moved.x + 20, moved.y + 20);
  await page.mouse.down();
  await page.mouse.move(5000, 5000, { steps: 3 });
  await page.mouse.up();
  const corner = await box();
  expect(corner.x + corner.width).toBeLessThanOrEqual(1280);
  expect(corner.y + corner.height).toBeLessThanOrEqual(800);

  await page.keyboard.press("Escape");
  await expect(notes(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Noter" }).click();
  await settled(page);
  expect(await box()).toEqual(corner);
});

test.describe("mobile", { tag: "@mobile" }, () => {
  test("one criterion at a time in a sheet, then the note", async ({ page }) => {
    await setup(page);
    await page.getByRole("button", { name: "Noter" }).tap();
    await settled(page);
    const vp = page.viewportSize();
    const inside = async () => {
      const box = await notes(page).boundingBox();
      if (!vp || !box) throw new Error("not visible");
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
      expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
    };
    await inside();
    await expect(notes(page).getByRole("radiogroup")).toHaveCount(1);
    const button = await score(page, "Musicalité", 1).boundingBox();
    expect(button?.height).toBeCloseTo(56, 0);

    for (const [criterion, n] of SCORES) {
      await expect(notes(page).getByRole("heading", { name: criterion })).toBeVisible();
      await score(page, criterion, n).tap();
    }
    await expect(notes(page).getByRole("status")).toContainText("Moyenne 4,0, suggestion : A");
    await settled(page);
    await inside();
    await expect(page.locator("[data-tier] [data-theme-id]")).toHaveCount(0);
    await notes(page).getByRole("button", { name: "Classer en A", exact: true }).tap();
    await expect(notes(page)).toHaveCount(0);
    await expect(tiles(page, "A")).toHaveCount(1);
  });

  test("a swipe goes to the next criterion and back, the scores stay", async ({ page }) => {
    await setup(page);
    await page.getByRole("button", { name: "Noter" }).tap();
    await settled(page);
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (xDistance: number) => {
      const box = await notes(page).getByRole("heading").boundingBox();
      await cdp.send("Input.synthesizeScrollGesture", {
        x: 200,
        y: Math.round(box?.y ?? 0),
        xDistance,
        yDistance: 0,
        speed: 1200,
        gestureSourceType: "touch",
      });
    };
    const asks = (name: string) => expect(notes(page).getByRole("heading")).toHaveText(name);
    await score(page, "Musicalité", 4).tap();
    await asks("Émotions");
    await settled(page);
    await swipe(150);
    await asks("Musicalité");
    await expect(score(page, "Musicalité", 4)).toHaveAttribute("aria-checked", "true");
    await settled(page);
    // nothing before the first one: it springs back
    await swipe(150);
    await settled(page);
    await asks("Musicalité");
    // two in a row: the second one does not wait for the first slide to end
    await swipe(-150);
    await swipe(-150);
    await asks("Trigger");
    await swipe(150);
    await asks("Émotions");
    await expect(notes(page).locator("[data-step]")).toHaveCount(1);
    await score(page, "Émotions", 3).tap();
    await asks("Trigger");
  });

  test("« Sans note » up to the end: the note shows when asked for; a tap outside closes", async ({
    page,
  }) => {
    await setup(page);
    await page.getByRole("button", { name: "Noter" }).tap();
    await settled(page);
    await score(page, "Musicalité", 1).tap();
    for (const criterion of ["Émotions", "Trigger", "Visuel", "Cohérence"]) {
      await expect(notes(page).getByRole("heading", { name: criterion })).toBeVisible();
      await notes(page).getByRole("button", { name: "Sans note" }).tap();
    }
    await expect(notes(page).getByRole("status")).toBeEmpty();
    await showNote(page).tap();
    await expect(page.getByRole("button", { name: "Classer en D (suggéré)" })).toBeAttached();
    await page.touchscreen.tap(20, 20);
    await expect(notes(page)).toHaveCount(0);
  });
});
