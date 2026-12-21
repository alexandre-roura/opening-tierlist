import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const CLIP = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));

/** Google and YouTube are played by the test: an account with 35 playlists, the first one of 120 titles. */
async function setup(page: Page) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.route("https://v.animethemes.moe/**", (route) =>
    route.fulfill({ contentType: "video/webm", body: CLIP }),
  );
  await page.addInitScript(() => {
    Object.assign(window, {
      google: {
        accounts: {
          oauth2: {
            initTokenClient: (c: { callback(r: { access_token: string }): void }) => ({
              requestAccessToken: () => c.callback({ access_token: "t" }),
            }),
          },
        },
      },
    });
  });
  await page.route("https://www.googleapis.com/youtube/v3/**", (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams;
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = url.pathname.split("/").pop();
    if (path === "channels")
      return route.fulfill({ headers, json: { items: [{ id: "UC1", snippet: { title: "Moi" } }] } });
    if (path === "playlists") {
      const items = Array.from({ length: 35 }, (_, i) => ({
        id: `P${i}`,
        snippet: { title: `Playlist ${i}` },
        contentDetails: { itemCount: i === 0 ? 120 : 1 },
      }));
      return route.fulfill({ headers, json: { items } });
    }
    if (q.get("videoId")) return route.fulfill({ headers, json: { items: [] } });
    const from = Number(q.get("pageToken") || 0);
    const items = Array.from({ length: Math.min(50, 120 - from) }, (_, i) => ({
      id: `i${from + i}`,
      snippet: { title: `Titre ${from + i + 1}`, videoOwnerChannelTitle: "LiSA - Topic" },
    }));
    return route.fulfill({
      headers,
      json: { items, ...(from + 50 < 120 ? { nextPageToken: `${from + 50}` } : {}) },
    });
  });
}

test("ticking a playlist over the video never pauses it; the window stays small and shows the titles @desktop @mobile", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/opening-tierlist/partie?mute");
  const video = page.locator("[data-frame] video").first();
  const paused = () => video.evaluate((v: HTMLVideoElement) => v.paused);
  await expect.poll(paused).toBe(false);

  await page.keyboard.press("p");
  const dialog = page.getByRole("dialog", { name: "Ajouter à une playlist" });
  await expect(dialog.getByRole("checkbox")).toHaveCount(35);
  expect((await dialog.boundingBox())?.height).toBeLessThanOrEqual(540);

  for (const n of [0, 1, 2, 3]) {
    await dialog.getByText(`Playlist ${n}`, { exact: true }).click();
    await expect(dialog.getByRole("checkbox").nth(n)).toBeChecked();
    // Longer than the wait that tells a click from a double click.
    await page.waitForTimeout(350);
    expect(await paused()).toBe(false);
  }

  await dialog.getByRole("button", { name: "Voir les titres de Playlist 0" }).click();
  await expect(dialog.getByText("Titre 1", { exact: true })).toBeVisible();
  const titles = dialog.getByRole("listitem");
  await expect(async () => {
    await titles.last().scrollIntoViewIfNeeded();
    await expect(titles).toHaveCount(120, { timeout: 500 });
  }).toPass();
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("checkbox").nth(3)).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await paused()).toBe(false);
});
