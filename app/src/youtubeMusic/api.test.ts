import { describe, expect, it, vi } from "vitest";
import { isQuota, YouTubeError, youtubeClient } from "./api";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("youtubeClient", () => {
  it("sends the token and reads every page of the playlist", async () => {
    const pages = [
      { nextPageToken: "p2", items: [{ id: "1", snippet: { position: 0, resourceId: { videoId: "va" } } }] },
      { items: [{ id: "2", snippet: { position: 1, resourceId: { videoId: "vb" } } }] },
    ];
    const fetchFn = vi.fn(async () => json(pages.shift()));
    const items = await youtubeClient("tok", fetchFn).listItems("PL1");
    expect(items).toEqual([
      { itemId: "1", videoId: "va", position: 0 },
      { itemId: "2", videoId: "vb", position: 1 },
    ]);
    const [url, init] = fetchFn.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toContain("pageToken=p2");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("reads the titles of a playlist fifty at a time, the artist without YouTube's « - Topic »", async () => {
    const snippet = { title: "Kaen", videoOwnerChannelTitle: "Ziyoou-vachi - Topic", thumbnails: {} };
    const fetchFn = vi.fn(async () => json({ nextPageToken: "p2", items: [{ id: "1", snippet }] }));
    expect(await youtubeClient("t", fetchFn).titles("PL")).toEqual({
      titles: [{ itemId: "1", title: "Kaen", artist: "Ziyoou-vachi", thumb: null }],
      next: "p2",
    });
  });

  it("creates a private playlist", async () => {
    const fetchFn = vi.fn(async () => json({ id: "PLx" }));
    expect(await youtubeClient("t", fetchFn).createPlaylist()).toBe("PLx");
    const init = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(JSON.parse(init.body as string).status.privacyStatus).toBe("private");
  });

  it("turns Google's error into a YouTubeError with its reason", async () => {
    const fetchFn = vi.fn(async () => json({ error: { errors: [{ reason: "quotaExceeded" }] } }, 403));
    const err = await youtubeClient("t", fetchFn)
      .addItem("PL", "v")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(YouTubeError);
    expect(isQuota(err)).toBe(true);
  });

  it("a deleted playlist does not exist", async () => {
    const fetchFn = vi.fn(async () => json({ items: [] }));
    expect(await youtubeClient("t", fetchFn).playlistExists("PL")).toBe(false);
  });
});
