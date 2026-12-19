import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Theme } from "../catalog/types";
import { ensureCurrent, rank, setCatalog } from "../db/actions";
import { db } from "../db/db";
import type { Mode } from "../player/clip";
import { hasHeadroom, preloadVideo, usePreloadNext } from "./preload";

/** jsdom loads nothing: gives an element the state a browser would. */
function fake(v: HTMLVideoElement, state: Record<string, unknown>) {
  for (const [k, value] of Object.entries(state)) Object.defineProperty(v, k, { value, configurable: true });
}
const ranges = (...r: Array<[number, number]>) => ({
  length: r.length,
  start: (i: number) => r[i]?.[0] ?? 0,
  end: (i: number) => r[i]?.[1] ?? 0,
});

/** Every <video> made by the code under test, which never puts them in the document. */
let made: HTMLVideoElement[] = [];
beforeEach(() => {
  made = [];
  const create = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
    const el = create(tag);
    if (el instanceof HTMLVideoElement) made.push(el);
    return el;
  });
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const only = (): HTMLVideoElement => {
  expect(made).toHaveLength(1);
  return made[0] as HTMLVideoElement;
};

describe("preloadVideo", () => {
  it("loads the opening in a <video> that never enters the document, then seeks to its start", () => {
    const dispose = preloadVideo(["/media/a.webm"], (d) => Math.min(45, d));
    const v = only();
    expect(v.isConnected).toBe(false);
    expect(document.querySelectorAll("video")).toHaveLength(0);
    expect(v.muted).toBe(true);
    expect(v.preload).toBe("auto");
    expect(v.getAttribute("src")).toBe("/media/a.webm");
    fake(v, { duration: 30 });
    v.dispatchEvent(new Event("loadedmetadata"));
    expect(v.currentTime).toBe(30);
    dispose();
    expect(v.hasAttribute("src")).toBe(false);
  });

  it("stops reading ahead once the start is there, without letting go of it", () => {
    const dispose = preloadVideo(["/media/a.webm"], () => 45);
    const v = only();
    fake(v, { duration: 90 });
    v.dispatchEvent(new Event("loadedmetadata"));
    expect(v.preload).toBe("auto");
    v.dispatchEvent(new Event("seeked"));
    expect(v.preload).toBe("metadata");
    expect(v.getAttribute("src")).toBe("/media/a.webm");
    dispose();
  });

  it("tries the next file when one fails, then gives up", () => {
    preloadVideo(["/media/a.webm", "/alt/a.webm"], () => 45);
    const v = only();
    v.dispatchEvent(new Event("error"));
    expect(v.getAttribute("src")).toBe("/alt/a.webm");
    fake(v, { duration: 90 });
    v.dispatchEvent(new Event("loadedmetadata"));
    expect(v.currentTime).toBe(45);
    v.dispatchEvent(new Event("error"));
    expect(v.hasAttribute("src")).toBe(false);
  });
});

describe("hasHeadroom", () => {
  const playing = (t: number, buffered: ReturnType<typeof ranges>, duration = 90) => {
    const v = document.createElement("video");
    v.setAttribute("src", "/v.webm");
    fake(v, { currentTime: t, buffered, duration });
    return v;
  };

  it("waits until the opening on screen has a few seconds ahead", () => {
    expect(hasHeadroom(playing(45, ranges()))).toBe(false);
    expect(hasHeadroom(playing(45, ranges([44, 47])))).toBe(false);
    expect(hasHeadroom(playing(45, ranges([44, 51])))).toBe(true);
    // what is buffered elsewhere in the file does not count
    expect(hasHeadroom(playing(45, ranges([0, 20], [44, 46])))).toBe(false);
  });

  it("is met once the browser stops fetching with something to play (Chrome may report a hole)", () => {
    const v = playing(48, ranges([44, 50], [51, 65]));
    expect(hasHeadroom(v)).toBe(false);
    fake(v, { networkState: HTMLMediaElement.NETWORK_IDLE, readyState: 4 });
    expect(hasHeadroom(v)).toBe(true);
    // iOS idles on a paused video it has not fetched
    fake(v, { readyState: 1 });
    expect(hasHeadroom(v)).toBe(false);
  });

  it("is met at the end of the file, and when no file is loading (YouTube, nothing left to try)", () => {
    expect(hasHeadroom(playing(88, ranges([60, 90])))).toBe(true);
    expect(hasHeadroom(document.createElement("video"))).toBe(true);
    expect(hasHeadroom(null)).toBe(true);
  });
});

describe("usePreloadNext", () => {
  const theme = (id: string): Theme => ({
    id,
    kind: "OP",
    anime: { title: id, anilistId: 1, franchise: id, cover: "c" },
    song: { title: id, artists: ["x"] },
    sequence: 1,
    year: 2000,
    video: { url: `/v/${id}.webm`, alternates: [`/alt/${id}.webm`], youtube: "yt123", duration: 90 },
    highlight: { start: 45, source: "default" },
    thumb: `/t/${id}.jpg`,
    popularity: { anilist: 1, score: 1 },
    wave: 1,
  });
  let current = "";
  /** The opening on screen: no src, so never short of bandwidth, unless a test says otherwise. */
  let screen: { current: HTMLVideoElement };
  const run = (id: string, o: { startMode?: Mode; enabled?: boolean } = {}) =>
    renderHook(
      (p: { id: string; enabled: boolean }) =>
        usePreloadNext(screen, p.id, o.startMode ?? "clip", 25, p.enabled),
      {
        initialProps: { id, enabled: o.enabled ?? true },
      },
    );
  const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const loading = () => made.filter((v) => v.hasAttribute("src")).map((v) => v.getAttribute("src"));
  const srcOf = (id: string | null) => `/v/${id}.webm`;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    setCatalog(
      loadCatalog({
        schemaVersion: 1,
        generatedAt: "",
        waves: [1],
        aliases: {},
        themes: ["a", "b", "c", "d", "e"].map(theme),
      }),
    );
    await Promise.all(db.tables.map((t) => t.clear()));
    await db.tiers.add({ id: "S", label: "S", color: "pink", order: "a0" });
    current = (await ensureCurrent()) as string;
    screen = { current: document.createElement("video") };
    made = [];
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    setCatalog(loadCatalog());
    Reflect.deleteProperty(navigator, "connection");
  });

  it("warms the opening that ranking brings, out of the document", async () => {
    run(current);
    await later(2500);
    const warmed = loading();
    await rank(current, "S");
    const next = (await db.meta.get("queue"))?.value.current ?? null;
    expect(warmed).toContain(srcOf(next));
    expect(document.body.innerHTML).not.toContain(`${next}.webm`);
  });

  it("drops what it was loading as soon as the opening changes", async () => {
    const h = run(current);
    await later(2500);
    expect(loading().length).toBeGreaterThan(0);
    h.rerender({ id: "other", enabled: true });
    expect(loading()).toEqual([]);
  });

  it("waits for the opening on screen to have enough ahead", async () => {
    screen.current.setAttribute("src", "/v/now.webm");
    fake(screen.current, { buffered: ranges([0, 1]), duration: 90 });
    run(current);
    await later(10_000);
    expect(made).toHaveLength(0);
    fake(screen.current, { buffered: ranges([0, 30]) });
    await later(1000);
    expect(loading().length).toBeGreaterThan(0);
  });

  it("loads nothing while disabled, then starts once enabled", async () => {
    const h = run(current, { enabled: false });
    await later(5000);
    expect(made).toHaveLength(0);
    h.rerender({ id: current, enabled: true });
    await later(2500);
    expect(loading().length).toBeGreaterThan(0);
  });

  it("loads nothing in data saver mode", async () => {
    Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
    run(current);
    await later(5000);
    expect(made).toHaveLength(0);
  });

  it("loads nothing for an opening that is not the queue's current one", async () => {
    run("other");
    await later(5000);
    expect(made).toHaveLength(0);
  });

  it("falls back to the other files, never to YouTube", async () => {
    run(current);
    await later(2500);
    const v = made[0] as HTMLVideoElement;
    v.dispatchEvent(new Event("error"));
    expect(v.getAttribute("src")).toMatch(/^\/alt\//);
    v.dispatchEvent(new Event("error"));
    expect(v.hasAttribute("src")).toBe(false);
  });

  it("asks AnimeThemes for nothing ahead: it refuses too many requests", async () => {
    const remote = (id: string): Theme => ({
      ...theme(id),
      video: { url: `https://v.animethemes.moe/${id}.webm` },
    });
    setCatalog(
      loadCatalog({
        schemaVersion: 1,
        generatedAt: "",
        waves: [1],
        aliases: {},
        themes: ["a", "b", "c"].map(remote),
      }),
    );
    await db.meta.clear();
    run((await ensureCurrent()) as string);
    await later(5000);
    expect(made).toHaveLength(0);
  });

  it.each([
    ["intro", 0],
    ["clip", 45],
    ["full", 0],
  ] as const)("reads where %s starts", async (startMode, at) => {
    run(current, { startMode });
    await later(2500);
    const v = made[0] as HTMLVideoElement;
    fake(v, { duration: 90 });
    v.dispatchEvent(new Event("loadedmetadata"));
    expect(v.currentTime).toBe(at);
  });
});
