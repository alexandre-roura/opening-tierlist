import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));

// The browser's real rule: no sound before a gesture on the page (its output stays muted, and the clip is silent).
test.use({
  launchOptions: { args: ["--mute-audio", "--autoplay-policy=document-user-activation-required"] },
});

/** Everything off localhost is aborted, except the videos: a silent clip. Resolves to the videos asked for. */
async function setup(page: Page): Promise<string[]> {
  const videos: string[] = [];
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.route("https://v.animethemes.moe/**", (route) => {
    videos.push(route.request().url());
    return route.fulfill({ status: 200, headers: { "content-type": "video/webm" }, body: CLIP });
  });
  return videos;
}

const resume = (page: Page) => page.getByRole("button", { name: "Reprendre" });
const card = (page: Page) => page.locator("[data-drag-handle]");
const title = (page: Page) => card(page).locator("h1");

/** Ranks `n` openings, then makes the whole evening `hours` older. Ends on the Liste. */
async function pastEvening(page: Page, n: number, hours = 20) {
  await page.goto("partie?mute");
  for (let i = 0; i < n; i++) {
    await expect(title(page)).toBeVisible();
    const before = (await title(page).textContent()) ?? "";
    await page.getByRole("button", { name: `Classer en ${"SABCD"[i % 5]}` }).click();
    await expect(page.locator("[data-tier] [data-theme-id]")).toHaveCount(i + 1);
    await expect(title(page)).not.toHaveText(before);
  }
  const waiting = (await title(page).textContent()) ?? "";
  await page.getByRole("link", { name: "Liste" }).click();
  await expect(page.getByRole("heading", { name: "Liste" })).toBeVisible();
  await page.evaluate(async (ms) => {
    localStorage.clear();
    const open = indexedDB.open("opening-tierlist");
    const db = await new Promise<IDBDatabase>((resolve) => {
      open.onsuccess = () => resolve(open.result);
    });
    const tx = db.transaction(["journal", "history", "placements"], "readwrite");
    for (const [store, date] of [
      ["journal", "at"],
      ["history", "at"],
      ["placements", "placedAt"],
    ] as const) {
      const all = tx.objectStore(store).getAll();
      all.onsuccess = () => {
        for (const row of all.result) tx.objectStore(store).put({ ...row, [date]: row[date] - ms });
      };
    }
    await new Promise((resolve) => {
      tx.oncomplete = resolve;
    });
    db.close();
  }, hours * 3600_000);
  return waiting;
}

/** The resume card sits in the middle of the room under the header. */
async function expectCentred(page: Page) {
  const card = await page.locator("[data-resume]").boundingBox();
  const header = await page.getByRole("banner").boundingBox();
  const { height } = page.viewportSize() ?? { height: 0 };
  const width = await page.evaluate(() => document.documentElement.offsetWidth);
  if (!card || !header) throw new Error("not visible");
  expect(Math.abs(card.x * 2 + card.width - width)).toBeLessThanOrEqual(2);
  const above = card.y - header.y - header.height;
  expect(Math.abs(above - (height - card.y - card.height))).toBeLessThanOrEqual(24);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(
    0,
  );
}

test("a new evening starts on the last ranked openings", {
  tag: "@desktop",
}, async ({ page }) => {
  const videos = await setup(page);
  const waiting = await pastEvening(page, 6);
  videos.length = 0;
  await page.goto("partie?mute");
  await expect(resume(page)).toBeVisible();
  await expect(page.locator("[data-resume] [data-theme-id]")).toHaveCount(6);
  await expect(page.locator("video")).toHaveCount(0);
  await expect(page.getByText(waiting, { exact: true })).toHaveCount(0);
  await expectCentred(page);

  // None of the game's keys works here.
  for (const key of ["1", "s", "ArrowRight", "ControlOrMeta+z"]) await page.keyboard.press(key);
  await expect(resume(page)).toBeVisible();
  expect(videos).toEqual([]);

  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveText(waiting);
  await expect(page.locator("[data-tier] [data-theme-id]")).toHaveCount(6);

  // Same evening: neither the Liste and back, nor a reload, nor another tab asks again.
  await page.getByRole("link", { name: "Liste" }).click();
  await page.getByRole("link", { name: "Partie" }).click();
  await expect(title(page)).toHaveText(waiting);
  await page.reload();
  await expect(title(page)).toHaveText(waiting);
  const other = await page.context().newPage();
  await setup(other);
  await other.goto("partie?mute");
  await expect(title(other)).toHaveText(waiting);
});

test("« Reprendre » starts the opening with its sound on", { tag: "@desktop" }, async ({ page }) => {
  await setup(page);
  await pastEvening(page, 1);
  const fresh = await page.context().newPage();
  await setup(fresh);
  await fresh.goto("partie");
  await resume(fresh).click();
  const video = fresh.locator("video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);
  expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(false);
});

test("on a phone the resume screen fits without scrolling", { tag: "@mobile" }, async ({ page }) => {
  await setup(page);
  const waiting = await pastEvening(page, 6);
  await page.goto("partie?mute");
  await expect(resume(page)).toBeInViewport({ ratio: 1 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expectCentred(page);
  // On its side too: the button stays on screen.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(resume(page)).toBeInViewport({ ratio: 1 });
  await resume(page).tap();
  await expect(title(page)).toHaveText(waiting);
});
