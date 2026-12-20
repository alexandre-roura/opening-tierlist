import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import { db } from "../db/db";
import type { Mode } from "../player/clip";
import { DEFAULT_SOUND, type Sound } from "../player/sound";
import { saveSetting, saveSettingNow } from "../settings/settings";
import { useUi } from "../state/ui";
import { audioFallback, isMirror, LOAD_TIMEOUT_MS, sourcesFor, usePlayer } from "./usePlayer";
import { SAVE_DELAY_MS } from "./useSound";

// The writes are only watched here (settings.test.ts does them for real): fake timers would freeze IndexedDB.
vi.mock("../settings/settings", () => ({
  saveSetting: vi.fn(() => Promise.resolve()),
  saveSettingNow: vi.fn(),
}));

const mk = (id: string): Theme => ({
  id,
  kind: "OP",
  anime: { title: "A", anilistId: 1, franchise: "f", cover: "c" },
  song: { title: "S", artists: ["X"] },
  sequence: 1,
  year: 2020,
  video: { url: `/${id}.webm` },
  highlight: { start: 30, source: "default" },
  thumb: "t",
  popularity: { anilist: 1, score: 1 },
  wave: 1,
});

type Opts = { clipLen?: number; startMode?: Mode; sound?: Sound };
function setup(play: () => Promise<void>, theme = mk("a"), opts: Opts = {}) {
  const video = document.createElement("video");
  vi.spyOn(video, "play").mockImplementation(play);
  vi.spyOn(video, "pause").mockImplementation(() => {});
  Object.defineProperty(video, "duration", { value: 100, configurable: true });
  const ref = { current: video };
  const hook = renderHook(({ t }) => usePlayer(ref, t, opts.clipLen, opts.startMode, undefined, opts.sound), {
    initialProps: { t: theme },
  });
  return { video, hook };
}
const reject = (name: string) => () => Promise.reject(Object.assign(new Error(name), { name }));
const flush = () => act(async () => {});

beforeEach(() => {
  useUi.setState({ mode: "clip", positions: {}, playing: false, videoError: false });
});

describe("usePlayer", () => {
  it("AbortError rejection does not mute", async () => {
    const { video } = setup(reject("AbortError"));
    await flush();
    expect(video.muted).toBe(false);
  });

  it("NotAllowedError mutes then unmutes on first pointerdown", async () => {
    const { video } = setup(reject("NotAllowedError"));
    await flush();
    expect(video.muted).toBe(true);
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    expect(video.muted).toBe(false);
  });

  it("removes listeners on unmount", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const { hook } = setup(reject("NotAllowedError"));
    await flush();
    hook.unmount();
    for (const type of ["pointerdown", "keydown"]) {
      const added = add.mock.calls.find((c) => c[0] === type)?.[1];
      expect(added).toBeDefined();
      expect(remove.mock.calls.some((c) => c[0] === type && c[1] === added)).toBe(true);
    }
  });

  it("loops the clip on timeupdate", async () => {
    const { video } = setup(() => Promise.resolve());
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    expect(video.currentTime).toBe(30);
    act(() => {
      video.currentTime = 54.9;
      video.dispatchEvent(new Event("timeupdate"));
    });
    act(() => {
      video.currentTime = 55.2;
      video.dispatchEvent(new Event("timeupdate"));
    });
    expect(video.currentTime).toBe(30);
  });

  it("setPlaying plays or pauses only when it changes something", async () => {
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    let paused = false;
    Object.defineProperty(video, "paused", { get: () => paused, configurable: true });
    vi.mocked(video.play).mockClear();
    vi.mocked(video.pause).mockClear();
    act(() => hook.result.current.setPlaying(true));
    expect(video.play).not.toHaveBeenCalled();
    act(() => hook.result.current.setPlaying(false));
    expect(video.pause).toHaveBeenCalledTimes(1);
    paused = true;
    act(() => hook.result.current.setPlaying(false));
    expect(video.pause).toHaveBeenCalledTimes(1);
    act(() => hook.result.current.setPlaying(true));
    expect(video.play).toHaveBeenCalledTimes(1);
  });

  it("intro loops at 10s", async () => {
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    act(() => hook.result.current.setMode("intro"));
    expect(video.currentTime).toBe(0);
    act(() => {
      video.currentTime = 9.9;
      video.dispatchEvent(new Event("timeupdate"));
    });
    act(() => {
      video.currentTime = 10.2;
      video.dispatchEvent(new Event("timeupdate"));
    });
    expect(video.currentTime).toBe(0);
  });

  it("each mode keeps its position", async () => {
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    act(() => hook.result.current.setMode("intro"));
    act(() => {
      video.currentTime = 4;
    });
    act(() => hook.result.current.setMode("clip"));
    expect(video.currentTime).toBe(30);
    act(() => hook.result.current.setMode("full"));
    act(() => {
      video.currentTime = 65;
    });
    act(() => hook.result.current.setMode("intro"));
    expect(video.currentTime).toBe(4);
  });

  it("mode switch keeps per-mode position", async () => {
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    act(() => {
      video.currentTime = 40;
    });
    act(() => hook.result.current.setMode("full"));
    expect(video.currentTime).toBe(40);
    act(() => {
      video.currentTime = 80;
    });
    act(() => hook.result.current.setMode("clip"));
    expect(video.currentTime).toBe(40);
  });

  it("Complet keeps its own position too: at 1:30 in Complet, Extrait then Complet lands back at 1:30", async () => {
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    act(() => hook.result.current.setMode("full"));
    act(() => {
      video.currentTime = 90;
    });
    act(() => hook.result.current.setMode("clip"));
    expect(video.currentTime).toBe(30);
    act(() => {
      video.currentTime = 42;
    });
    act(() => hook.result.current.setMode("full"));
    expect(video.currentTime).toBe(90);
    expect(hook.result.current.time).toBe(90);
  });

  it("new opening starts in startMode", async () => {
    const { video } = setup(() => Promise.resolve(), mk("a"), { startMode: "full" });
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    expect(useUi.getState().mode).toBe("full");
    expect(video.currentTime).toBe(0);
  });

  it("a press on the bar before the length is known is applied once it is", async () => {
    const { video, hook } = setup(() => Promise.resolve(), mk("a"), { startMode: "full" });
    await flush();
    Object.defineProperty(video, "duration", { configurable: true, value: Number.NaN });
    act(() => hook.result.current.seekFrac(0.5));
    Object.defineProperty(video, "duration", { configurable: true, value: 90 });
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    expect(video.currentTime).toBe(45);
  });

  it("next opening resets to startMode", async () => {
    const { video, hook } = setup(() => Promise.resolve(), mk("a"), { startMode: "clip" });
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    act(() => hook.result.current.setMode("full"));
    hook.rerender({ t: mk("b") });
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    expect(useUi.getState().mode).toBe("clip");
    expect(video.currentTime).toBe(30);
  });

  it("a replayed opening starts in startMode too", async () => {
    useUi.setState({
      replay: {
        themeId: "a",
        resume: { mode: "clip", time: 0, themeId: null, positions: {}, playing: true },
      },
      mode: "clip",
    });
    setup(() => Promise.resolve(), mk("a"), { startMode: "intro" });
    await flush();
    expect(useUi.getState().mode).toBe("intro");
    useUi.setState({ replay: null });
  });

  it("clipLen sets the window", async () => {
    const { video, hook } = setup(
      () => Promise.resolve(),
      { ...mk("a"), highlight: { start: 36, source: "default" } },
      { clipLen: 15 },
    );
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    expect(hook.result.current.range).toEqual([36, 51]);
  });
});

describe("audio fallback", () => {
  it("maps an AnimeThemes video to its audio track", () => {
    expect(audioFallback("https://v.animethemes.moe/Ajin-OP1.webm")).toBe(
      "https://a.animethemes.moe/Ajin-OP1.ogg",
    );
    expect(audioFallback("/local.webm")).toBeUndefined();
  });

  it("puts the local mirror first when a media base is set", () => {
    const theme = { id: "A-OP1", video: { url: "https://v.animethemes.moe/A-OP1.webm", youtube: "yt" } };
    expect(sourcesFor(theme, "https://pc.example.ts.net/media")).toEqual([
      "https://pc.example.ts.net/media/A-OP1.webm",
      "https://v.animethemes.moe/A-OP1.webm",
      "youtube:yt",
      "https://a.animethemes.moe/A-OP1.ogg",
    ]);
    expect(sourcesFor(theme, "/media/")[0]).toBe("/media/A-OP1.webm");
    expect(sourcesFor(theme, "")[0]).toBe("https://v.animethemes.moe/A-OP1.webm");
  });

  it("lists only the mirror and the clip of an opening AnimeThemes does not have", () => {
    const theme = { id: "Pokemon-OP1-FR", video: { youtube: "abcdefghijk" } };
    expect(sourcesFor(theme, "/media/")).toEqual(["/media/Pokemon-OP1-FR.webm", "youtube:abcdefghijk"]);
    expect(sourcesFor(theme, "")).toEqual(["youtube:abcdefghijk"]);
  });

  it("lists video, alternates, then audio", () => {
    expect(
      sourcesFor({
        id: "A-OP1",
        video: {
          url: "https://v.animethemes.moe/A-OP1.webm",
          alternates: ["https://v.animethemes.moe/A-OP1-NC.webm"],
        },
      }),
    ).toEqual([
      "https://v.animethemes.moe/A-OP1.webm",
      "https://v.animethemes.moe/A-OP1-NC.webm",
      "https://a.animethemes.moe/A-OP1.ogg",
    ]);
  });

  it("tries the alternate video, then the audio with the cover, then reports the error", async () => {
    const theme = {
      ...mk("a"),
      video: {
        url: "https://v.animethemes.moe/Ajin-OP1.webm",
        alternates: ["https://v.animethemes.moe/Ajin-OP1-NCBD1080.webm"],
      },
    };
    const { video } = setup(() => Promise.resolve(), theme);
    await flush();
    act(() => {
      video.dispatchEvent(new Event("error"));
    });
    expect(video.src).toBe("https://v.animethemes.moe/Ajin-OP1-NCBD1080.webm");
    expect(video.getAttribute("poster")).toBe("t");
    act(() => {
      video.dispatchEvent(new Event("error"));
    });
    expect(video.src).toBe("https://a.animethemes.moe/Ajin-OP1.ogg");
    expect(video.getAttribute("poster")).toBe("c");
    expect(useUi.getState().videoError).toBe(false);
    act(() => {
      video.dispatchEvent(new Event("error"));
    });
    expect(useUi.getState().videoError).toBe(true);
  });

  it("puts the YouTube clip before the audio", () => {
    expect(
      sourcesFor({
        id: "A-OP1",
        video: { url: "https://v.animethemes.moe/A-OP1.webm", youtube: "abcdefghijk" },
      }),
    ).toEqual([
      "https://v.animethemes.moe/A-OP1.webm",
      "youtube:abcdefghijk",
      "https://a.animethemes.moe/A-OP1.ogg",
    ]);
  });

  it("switches to the YouTube clip at the same moment, then to the audio when embedding is refused", async () => {
    type Opts = {
      videoId: string;
      playerVars: { start: number };
      events: Record<string, (e: unknown) => void>;
    };
    const made: Opts[] = [];
    const fake = {
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
      seekTo: vi.fn(),
      getCurrentTime: () => 40,
      getDuration: () => 90,
      mute: vi.fn(),
      unMute: vi.fn(),
      isMuted: () => false,
      setVolume: vi.fn(),
      getVolume: () => 100,
      destroy: vi.fn(),
    };
    (window as unknown as { YT: unknown }).YT = {
      Player: function Player(_el: HTMLElement, o: Opts) {
        made.push(o);
        return fake;
      },
    };
    const theme = {
      ...mk("a"),
      video: { url: "https://v.animethemes.moe/Ajin-OP1.webm", youtube: "abcdefghijk" },
    };
    const video = document.createElement("video");
    vi.spyOn(video, "play").mockImplementation(() => Promise.resolve());
    vi.spyOn(video, "pause").mockImplementation(() => {});
    const host = document.createElement("div");
    const videoRef = { current: video };
    const hostRef = { current: host };
    const hook = renderHook(() => usePlayer(videoRef, theme, 25, "clip", hostRef));
    await flush();
    act(() => {
      video.dispatchEvent(new Event("error"));
    });
    await flush();
    expect(hook.result.current.onYoutube).toBe(true);
    expect(made[0]?.videoId).toBe("abcdefghijk");
    expect(made[0]?.playerVars.start).toBe(30);
    act(() => {
      made[0]?.events.onReady?.({});
      made[0]?.events.onStateChange?.({ data: 1 });
    });
    expect(fake.playVideo).toHaveBeenCalled();
    expect(useUi.getState().playing).toBe(true);
    act(() => hook.result.current.toggle());
    expect(fake.pauseVideo).toHaveBeenCalled();
    act(() => {
      made[0]?.events.onError?.({ data: 150 });
    });
    expect(hook.result.current.onYoutube).toBe(false);
    expect(fake.destroy).toHaveBeenCalled();
    expect(video.src).toBe("https://a.animethemes.moe/Ajin-OP1.ogg");
    delete (window as unknown as { YT?: unknown }).YT;
  });

  it("goes to the YouTube clip when it is the only source", async () => {
    const made: string[] = [];
    (window as unknown as { YT: unknown }).YT = {
      Player: function Player(_el: HTMLElement, o: { videoId: string }) {
        made.push(o.videoId);
        return { destroy: vi.fn(), mute: vi.fn(), unMute: vi.fn(), setVolume: vi.fn() };
      },
    };
    const theme = { ...mk("a"), video: { youtube: "abcdefghijk" } };
    const video = document.createElement("video");
    vi.spyOn(video, "play").mockImplementation(() => Promise.resolve());
    vi.spyOn(video, "pause").mockImplementation(() => {});
    const videoRef = { current: video };
    const hostRef = { current: document.createElement("div") };
    const hook = renderHook(() => usePlayer(videoRef, theme, 25, "clip", hostRef));
    await flush();
    act(() => {
      video.dispatchEvent(new Event("error"));
    });
    await flush();
    expect(hook.result.current.onYoutube).toBe(true);
    expect(made).toEqual(["abcdefghijk"]);
    delete (window as unknown as { YT?: unknown }).YT;
  });
});

describe("between two openings", () => {
  /** A video showing a frame (readyState 2), so the next opening fades it out first. */
  function showing(video: HTMLVideoElement) {
    Object.defineProperty(video, "readyState", { value: 2, configurable: true });
  }
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the thumbnail while loading, then fades in on the first frame", async () => {
    vi.useFakeTimers();
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    expect(video.getAttribute("poster")).toBe("t");
    expect(video.dataset.fade).toBe("out");
    expect(video.volume).toBe(0);
    act(() => hook.result.current.setVolume(0.8));
    act(() => {
      video.dispatchEvent(new Event("playing"));
    });
    expect(video.dataset.fade).toBeUndefined();
    act(() => vi.advanceTimersByTime(400));
    expect(video.volume).toBeCloseTo(0.8);
  });

  it("fades in anyway when the first frame is slow", async () => {
    vi.useFakeTimers();
    const { video } = setup(() => Promise.resolve());
    await flush();
    act(() => vi.advanceTimersByTime(260));
    expect(video.dataset.fade).toBeUndefined();
  });

  it("fades the previous opening to black and silence, then loads the next one", async () => {
    vi.useFakeTimers();
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    act(() => vi.advanceTimersByTime(1000));
    showing(video);
    const first = video.src;
    hook.rerender({ t: mk("b") });
    expect(video.dataset.fade).toBe("out");
    expect(video.src).toBe(first);
    // the page has moved on already
    expect(hook.result.current.time).toBe(0);
    act(() => vi.advanceTimersByTime(150));
    expect(video.volume).toBeGreaterThan(0.3);
    expect(video.volume).toBeLessThan(0.7);
    act(() => vi.advanceTimersByTime(160));
    expect(video.src).toMatch(/\/b\.webm$/);
    expect(video.dataset.fade).toBe("out");
  });

  it("a second change during the fade loads only the last opening, when the first fade ends", async () => {
    vi.useFakeTimers();
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    act(() => vi.advanceTimersByTime(1000));
    showing(video);
    const first = video.src;
    hook.rerender({ t: mk("b") });
    act(() => vi.advanceTimersByTime(200));
    hook.rerender({ t: mk("c") });
    act(() => vi.advanceTimersByTime(90));
    expect(video.src).toBe(first);
    act(() => vi.advanceTimersByTime(20));
    expect(video.src).toMatch(/\/c\.webm$/);
  });

  it("Space during the fade decides whether the next opening plays", async () => {
    vi.useFakeTimers();
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    act(() => vi.advanceTimersByTime(1000));
    showing(video);
    hook.rerender({ t: mk("b") });
    const plays = vi.mocked(video.play).mock.calls.length;
    act(() => hook.result.current.toggle());
    expect(useUi.getState().playing).toBe(false);
    act(() => vi.advanceTimersByTime(400));
    expect(video.src).toMatch(/\/b\.webm$/);
    expect(vi.mocked(video.play).mock.calls.length).toBe(plays);
    expect(useUi.getState().playing).toBe(false);
  });

  it("a seek during the fade applies to the next opening", async () => {
    vi.useFakeTimers();
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    act(() => vi.advanceTimersByTime(1000));
    showing(video);
    hook.rerender({ t: mk("b") });
    act(() => hook.result.current.seekFrac(0.5));
    expect(hook.result.current.position()).toBe(42.5);
    act(() => vi.advanceTimersByTime(400));
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    expect(video.currentTime).toBe(42.5);
  });

  it("with reduced motion, the next opening comes at once, without a fade", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce") }));
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    expect(video.dataset.fade).toBeUndefined();
    act(() => hook.result.current.setVolume(0.6));
    showing(video);
    hook.rerender({ t: mk("b") });
    expect(video.src).toMatch(/\/b\.webm$/);
    expect(video.dataset.fade).toBeUndefined();
    expect(video.volume).toBe(0.6);
  });
});

/** A fake YouTube IFrame API: each Player made is recorded with its options. */
function fakeYoutube() {
  type Opts = {
    videoId: string;
    playerVars: { start: number };
    events: Record<string, (e: unknown) => void>;
  };
  const made: Opts[] = [];
  const fake = {
    playVideo: vi.fn(),
    pauseVideo: vi.fn(),
    seekTo: vi.fn(),
    getCurrentTime: () => 40,
    getDuration: () => 90,
    mute: vi.fn(),
    unMute: vi.fn(),
    isMuted: () => false,
    setVolume: vi.fn(),
    getVolume: () => 100,
    destroy: vi.fn(),
  };
  (window as unknown as { YT: unknown }).YT = {
    Player: function Player(_el: HTMLElement, o: Opts) {
      made.push(o);
      return fake;
    },
  };
  return { made, fake, restore: () => delete (window as unknown as { YT?: unknown }).YT };
}

function setupYoutube(play: () => Promise<void>, clipLen = 25, sound = DEFAULT_SOUND) {
  const theme = {
    ...mk("a"),
    video: { url: "https://v.animethemes.moe/Ajin-OP1.webm", youtube: "abcdefghijk" },
  };
  const video = document.createElement("video");
  vi.spyOn(video, "play").mockImplementation(play);
  vi.spyOn(video, "pause").mockImplementation(() => {});
  const host = document.createElement("div");
  const videoRef = { current: video };
  const hostRef = { current: host };
  const hook = renderHook(({ len }) => usePlayer(videoRef, theme, len, "clip", hostRef, sound), {
    initialProps: { len: clipLen },
  });
  return { video, hook, host };
}

describe("a source that hangs", () => {
  afterEach(() => vi.useRealTimers());
  const withAlternate = {
    ...mk("a"),
    video: { url: "https://v.animethemes.moe/A.webm", alternates: ["https://v.animethemes.moe/A-NC.webm"] },
  };

  it("moves on to the next source when nothing loads within the delay", async () => {
    vi.useFakeTimers();
    const { video } = setup(() => Promise.resolve(), withAlternate);
    await flush();
    act(() => vi.advanceTimersByTime(LOAD_TIMEOUT_MS - 100));
    expect(video.src).toBe("https://v.animethemes.moe/A.webm");
    act(() => vi.advanceTimersByTime(200));
    expect(video.src).toBe("https://v.animethemes.moe/A-NC.webm");
  });

  it("keeps a source whose metadata came in time", async () => {
    vi.useFakeTimers();
    const { video } = setup(() => Promise.resolve(), withAlternate);
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    act(() => vi.advanceTimersByTime(LOAD_TIMEOUT_MS * 2));
    expect(video.src).toBe("https://v.animethemes.moe/A.webm");
  });

  it("waits while the browser chose not to load a paused video (iOS)", async () => {
    vi.useFakeTimers();
    const { video } = setup(() => Promise.resolve(), withAlternate);
    Object.defineProperty(video, "networkState", {
      value: HTMLMediaElement.NETWORK_IDLE,
      configurable: true,
    });
    await flush();
    act(() => vi.advanceTimersByTime(LOAD_TIMEOUT_MS * 2));
    expect(video.src).toBe("https://v.animethemes.moe/A.webm");
  });

  it("an unavailable mirror goes after the AnimeThemes files", () => {
    const theme = {
      id: "A-OP1",
      video: {
        url: "https://v.animethemes.moe/A-OP1.webm",
        alternates: ["https://v.animethemes.moe/A-NC.webm"],
        youtube: "yt",
      },
    };
    expect(sourcesFor(theme, "/media/", true)).toEqual([
      "https://v.animethemes.moe/A-OP1.webm",
      "https://v.animethemes.moe/A-NC.webm",
      "/media/A-OP1.webm",
      "youtube:yt",
      "https://a.animethemes.moe/A-OP1.ogg",
    ]);
    expect(isMirror("/media/A-OP1.webm", "/media/")).toBe(true);
    expect(isMirror("https://v.animethemes.moe/A-OP1.webm", "/media/")).toBe(false);
    expect(isMirror("/media/A-OP1.webm", "")).toBe(false);
  });
});

describe("player fixes", () => {
  afterEach(() => vi.useRealTimers());

  it("the first gesture also restores the sound of the YouTube clip", async () => {
    const yt = fakeYoutube();
    const { video } = setupYoutube(reject("NotAllowedError"));
    await flush();
    expect(video.muted).toBe(true);
    act(() => {
      video.dispatchEvent(new Event("error"));
    });
    await flush();
    act(() => yt.made[0]?.events.onReady?.({}));
    expect(yt.fake.mute).toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    expect(yt.fake.unMute).toHaveBeenCalled();
    yt.restore();
  });

  it("an extract that ends with the file starts over", async () => {
    const { video } = setup(() => Promise.resolve());
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    const plays = vi.mocked(video.play).mock.calls.length;
    act(() => {
      video.currentTime = 55;
      video.dispatchEvent(new Event("ended"));
    });
    expect(video.currentTime).toBe(30);
    expect(vi.mocked(video.play).mock.calls.length).toBe(plays + 1);
  });

  it("Complet stops at the end", async () => {
    const { video, hook } = setup(() => Promise.resolve());
    await flush();
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });
    act(() => hook.result.current.setMode("full"));
    act(() => {
      video.currentTime = 100;
      video.dispatchEvent(new Event("ended"));
    });
    expect(video.currentTime).toBe(100);
  });

  it("the YouTube clip loops too when it ends", async () => {
    const yt = fakeYoutube();
    const { video } = setupYoutube(() => Promise.resolve());
    await flush();
    act(() => {
      video.dispatchEvent(new Event("error"));
    });
    await flush();
    act(() => {
      yt.made[0]?.events.onReady?.({});
      yt.made[0]?.events.onStateChange?.({ data: 1 });
    });
    yt.fake.seekTo.mockClear();
    act(() => yt.made[0]?.events.onStateChange?.({ data: 0 }));
    expect(yt.fake.seekTo).toHaveBeenCalledWith(30, true);
    yt.restore();
  });

  it("Complet uses the catalog duration before the metadata", async () => {
    const { hook } = setup(() => Promise.resolve(), { ...mk("a"), video: { url: "/a.webm", duration: 90 } });
    await flush();
    act(() => hook.result.current.setMode("full"));
    expect(hook.result.current.range).toEqual([0, 90]);
  });

  it("a new extract length keeps the YouTube clip playing", async () => {
    const yt = fakeYoutube();
    const { video, hook } = setupYoutube(() => Promise.resolve());
    await flush();
    act(() => {
      video.dispatchEvent(new Event("error"));
    });
    await flush();
    hook.rerender({ len: 15 });
    expect(hook.result.current.onYoutube).toBe(true);
    expect(yt.fake.destroy).not.toHaveBeenCalled();
    yt.restore();
  });

  it("nothing plays once the player is gone", async () => {
    const { hook } = setup(() => Promise.resolve());
    await flush();
    useUi.setState({ playing: true });
    hook.unmount();
    expect(useUi.getState().playing).toBe(false);
  });

  it("a refused play leaves the button on Lecture", async () => {
    useUi.setState({ playing: true });
    setup(reject("NotSupportedError"));
    await flush();
    expect(useUi.getState().playing).toBe(false);
  });

  it("the audio fallback shows the large cover, whole", async () => {
    const theme = {
      ...mk("a"),
      anime: { ...mk("a").anime, cover: "https://s4.anilist.co/x/cover/medium/b.png" },
      video: { url: "https://v.animethemes.moe/Ajin-OP1.webm" },
    };
    const { video } = setup(() => Promise.resolve(), theme);
    await flush();
    act(() => {
      video.dispatchEvent(new Event("error"));
    });
    expect(video.getAttribute("poster")).toBe("https://s4.anilist.co/x/cover/large/b.png");
    expect(video.dataset.audio).toBe("");
  });
});

describe("remembered sound", () => {
  const put = vi.mocked(saveSetting);
  const still = () => vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce") }));
  const play = () => Promise.resolve();

  beforeEach(() => {
    put.mockClear();
    vi.mocked(saveSettingNow).mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    history.replaceState(null, "", "/");
  });

  it("plays the first opening and the next ones at the stored volume", async () => {
    still();
    const { video, hook } = setup(play, mk("a"), { sound: { volume: 0.4, muted: false } });
    await flush();
    expect(video.volume).toBe(0.4);
    expect(hook.result.current.volume).toBe(0.4);
    hook.rerender({ t: mk("b") });
    await flush();
    expect(video.volume).toBe(0.4);
  });

  it("fades in up to the stored volume, never above", async () => {
    vi.useFakeTimers();
    const { video } = setup(play, mk("a"), { sound: { volume: 0.4, muted: false } });
    const levels: number[] = [];
    for (let i = 0; i < 40; i++) {
      levels.push(video.volume);
      act(() => vi.advanceTimersByTime(20));
    }
    expect(levels[0]).toBe(0);
    expect(Math.max(...levels)).toBeLessThanOrEqual(0.4);
    expect(video.volume).toBeCloseTo(0.4);
  });

  it("a stored mute holds across openings, and lifting it gives the volume back", async () => {
    still();
    const { video, hook } = setup(play, mk("a"), { sound: { volume: 0.4, muted: true } });
    await flush();
    expect(video.muted).toBe(true);
    expect(hook.result.current.volume).toBe(0);
    hook.rerender({ t: mk("b") });
    await flush();
    expect(video.muted).toBe(true);
    act(() => hook.result.current.toggleMute());
    expect(video.muted).toBe(false);
    expect(video.volume).toBe(0.4);
    expect(hook.result.current.volume).toBe(0.4);
  });

  it("a slider dragged to zero mutes; unmuting gives the volume from before the drag", async () => {
    still();
    const { video, hook } = setup(play, mk("a"), { sound: { volume: 0.8, muted: false } });
    await flush();
    for (const v of [0.6, 0.4, 0.2, 0]) act(() => hook.result.current.setVolume(v));
    expect(video.muted).toBe(true);
    expect(hook.result.current.volume).toBe(0);
    act(() => hook.result.current.toggleMute());
    expect(video.muted).toBe(false);
    expect(video.volume).toBe(0.8);
  });

  it("steps by 10 % on round values; a muted player starts again from 10 %", async () => {
    still();
    const { video, hook } = setup(play, mk("a"), { sound: { volume: 0.85, muted: false } });
    await flush();
    act(() => hook.result.current.stepVolume(1));
    expect(video.volume).toBe(0.9);
    // A held key: several steps may land before a render.
    act(() => {
      hook.result.current.stepVolume(-1);
      hook.result.current.stepVolume(-1);
    });
    expect(video.volume).toBe(0.7);
    act(() => hook.result.current.toggleMute());
    act(() => hook.result.current.stepVolume(-1));
    expect(hook.result.current.volume).toBe(0);
    act(() => hook.result.current.stepVolume(1));
    expect(video.muted).toBe(false);
    expect(video.volume).toBe(0.1);
  });

  it("a volume change between two openings never brings the leaving one back up", async () => {
    vi.useFakeTimers();
    const { video, hook } = setup(play, mk("a"), { sound: { volume: 0.5, muted: false } });
    act(() => vi.advanceTimersByTime(2000));
    Object.defineProperty(video, "readyState", { value: 2, configurable: true });
    hook.rerender({ t: mk("b") });
    act(() => vi.advanceTimersByTime(200));
    const low = video.volume;
    expect(low).toBeLessThan(0.5);
    act(() => hook.result.current.stepVolume(1));
    expect(video.volume).toBe(low);
    act(() => vi.advanceTimersByTime(2000));
    expect(video.src).toMatch(/b\.webm$/);
    expect(video.volume).toBeCloseTo(0.6);
  });

  it("a jump between two openings moves the next one, inside its own extract", async () => {
    vi.useFakeTimers();
    const { video, hook } = setup(play);
    act(() => vi.advanceTimersByTime(2000));
    // The leaving opening is much shorter than the next one's highlight.
    Object.defineProperty(video, "duration", { value: 20, configurable: true });
    Object.defineProperty(video, "readyState", { value: 2, configurable: true });
    hook.rerender({ t: { ...mk("b"), video: { url: "/b.webm", duration: 90 } } });
    act(() => hook.result.current.seekBy(5));
    expect(hook.result.current.position()).toBe(35);
    act(() => vi.advanceTimersByTime(2000));
  });

  it("a seek between two openings holds when the catalog has no duration for the next one", async () => {
    vi.useFakeTimers();
    const { video, hook } = setup(play);
    act(() => vi.advanceTimersByTime(2000));
    Object.defineProperty(video, "readyState", { value: 2, configurable: true });
    hook.rerender({ t: mk("b") });
    act(() => hook.result.current.setMode("full"));
    act(() => hook.result.current.seekFrac(0.5));
    expect(hook.result.current.position()).toBe(50);
    act(() => vi.advanceTimersByTime(2000));
  });

  it("writes once, after the last change", async () => {
    vi.useFakeTimers();
    const { hook } = setup(play);
    await flush();
    for (const v of [0.9, 0.7, 0.5]) act(() => hook.result.current.setVolume(v));
    expect(put).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(SAVE_DELAY_MS));
    expect(put).toHaveBeenCalledExactlyOnceWith("sound", { volume: 0.5, muted: false });
  });

  it("writes at once when the page is left or the player goes away", async () => {
    const { hook } = setup(play);
    await flush();
    act(() => hook.result.current.setVolume(0.3));
    window.dispatchEvent(new Event("pagehide"));
    expect(put).toHaveBeenLastCalledWith("sound", { volume: 0.3, muted: false });
    expect(saveSettingNow).toHaveBeenCalledExactlyOnceWith("sound", { volume: 0.3, muted: false });
    act(() => hook.result.current.toggleMute());
    hook.unmount();
    expect(put).toHaveBeenLastCalledWith("sound", { volume: 0.3, muted: true });
    expect(put).toHaveBeenCalledTimes(2);
  });

  it("fades and a refused autoplay write nothing", async () => {
    vi.useFakeTimers();
    const { video, hook } = setup(reject("NotAllowedError"));
    await flush();
    expect(video.muted).toBe(true);
    Object.defineProperty(video, "readyState", { value: 2, configurable: true });
    act(() => vi.advanceTimersByTime(1000));
    hook.rerender({ t: mk("b") });
    act(() => vi.advanceTimersByTime(2000));
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    hook.unmount();
    expect(put).not.toHaveBeenCalled();
  });

  it("the first gesture does not lift a chosen mute", async () => {
    const { video } = setup(reject("NotAllowedError"), mk("a"), { sound: { volume: 0.4, muted: true } });
    await flush();
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    expect(video.muted).toBe(true);
  });

  it("muting a video the browser silenced gives its sound back", async () => {
    const { video, hook } = setup(reject("NotAllowedError"));
    await flush();
    act(() => hook.result.current.toggleMute());
    expect(video.muted).toBe(false);
    act(() => hook.result.current.toggleMute());
    expect(video.muted).toBe(true);
  });

  it("?mute holds whatever the volume, and is not stored as a mute", async () => {
    history.replaceState(null, "", "/?mute");
    const { video, hook } = setup(play, mk("a"), { sound: { volume: 0.4, muted: false } });
    await flush();
    expect(video.muted).toBe(true);
    expect(hook.result.current.volume).toBe(0.4);
    act(() => hook.result.current.setVolume(0.6));
    act(() => {
      window.dispatchEvent(new Event("pointerdown"));
    });
    expect(video.muted).toBe(true);
    hook.unmount();
    expect(put).toHaveBeenCalledExactlyOnceWith("sound", { volume: 0.6, muted: false });
  });

  it("does not restore a mute where no slider could lift it (iOS)", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "volume", "get").mockReturnValue(1);
    const { video } = setup(play, mk("a"), { sound: { volume: 0.4, muted: true } });
    await flush();
    expect(video.muted).toBe(false);
  });

  it("the YouTube clip gets the sound, and hands it on to the audio track", async () => {
    still();
    const yt = fakeYoutube();
    const { video, hook } = setupYoutube(play, 25, { volume: 0.4, muted: true });
    await flush();
    act(() => {
      video.dispatchEvent(new Event("error"));
    });
    await flush();
    act(() => yt.made[0]?.events.onReady?.({}));
    expect(yt.fake.mute).toHaveBeenCalled();
    expect(yt.fake.setVolume).toHaveBeenLastCalledWith(40);
    act(() => hook.result.current.setVolume(0.7));
    expect(yt.fake.setVolume).toHaveBeenLastCalledWith(70);
    expect(yt.fake.unMute).toHaveBeenCalled();
    act(() => yt.made[0]?.events.onError?.({ data: 150 }));
    expect(video.src).toMatch(/Ajin-OP1\.ogg$/);
    expect(video.volume).toBe(0.7);
    expect(video.muted).toBe(false);
    yt.restore();
  });
});

describe("automatic reports", () => {
  const V = "https://v.animethemes.moe";
  const withAlternate = { ...mk("a"), video: { url: `${V}/A.webm`, alternates: [`${V}/A-NC.webm`] } };
  const fire = (video: HTMLVideoElement, type: string) =>
    act(() => {
      video.dispatchEvent(new Event(type));
    });
  /** Laisse une écriture éventuelle aboutir avant de lire. */
  const reports = async () => {
    await new Promise((r) => setTimeout(r, 20));
    return db.reports.toArray();
  };
  beforeEach(async () => {
    await db.reports.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** A player whose first source loaded: the failures of earlier tests are settled. */
  async function ready() {
    const s = setup(() => Promise.resolve(), withAlternate);
    await flush();
    fire(s.video, "loadedmetadata");
    return s;
  }

  it("a broken file is reported once the fallback plays, without a toast", async () => {
    useUi.setState({ toast: null });
    const { video, hook } = await ready();
    expect(hook.result.current.source()).toBe(`${V}/A.webm`);
    fire(video, "error");
    expect(await reports()).toEqual([]);
    fire(video, "loadedmetadata");
    expect(await reports()).toMatchObject([
      { themeId: "a", type: "video", auto: true, source: `${V}/A.webm` },
    ]);
    expect(hook.result.current.source()).toBe(`${V}/A-NC.webm`);
    expect(useUi.getState().toast).toBeNull();
  });

  it("AnimeThemes refusing for a while (503): the next opening that loads blames no file", async () => {
    const { video } = await ready();
    fire(video, "error");
    const later = Date.now() + 10_000;
    vi.spyOn(Date, "now").mockReturnValue(later);
    fire(video, "loadedmetadata");
    expect(await reports()).toEqual([]);
  });

  it("offline, or with the download cut: nothing", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const first = await ready();
    fire(first.video, "error");
    fire(first.video, "loadedmetadata");
    expect(await reports()).toEqual([]);
    online.mockReturnValue(true);
    const { video } = await ready();
    Object.defineProperty(video, "error", { value: { code: 2 }, configurable: true });
    fire(video, "error");
    fire(video, "loadedmetadata");
    expect(await reports()).toEqual([]);
  });

  it("a source that only took too long: nothing", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { video } = await ready();
    fire(video, "error");
    act(() => vi.advanceTimersByTime(LOAD_TIMEOUT_MS + 1));
    vi.useRealTimers();
    const next = await ready();
    fire(next.video, "loadedmetadata");
    expect(await reports()).toEqual([]);
  });
});
