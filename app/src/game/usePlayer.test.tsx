import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import type { Mode } from "../player/clip";
import { useUi } from "../state/ui";
import { audioFallback, sourcesFor, usePlayer } from "./usePlayer";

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

type Opts = { clipLen?: number; startMode?: Mode };
function setup(play: () => Promise<void>, theme = mk("a"), opts: Opts = {}) {
  const video = document.createElement("video");
  vi.spyOn(video, "play").mockImplementation(play);
  vi.spyOn(video, "pause").mockImplementation(() => {});
  Object.defineProperty(video, "duration", { value: 100, configurable: true });
  const ref = { current: video };
  const hook = renderHook(({ t }) => usePlayer(ref, t, opts.clipLen, opts.startMode), {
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

  it("replayed opening still starts in clip", async () => {
    useUi.setState({
      replay: {
        themeId: "a",
        resume: { mode: "clip", time: 0, themeId: null, positions: {}, playing: true },
      },
      mode: "clip",
    });
    setup(() => Promise.resolve(), mk("a"), { startMode: "intro" });
    await flush();
    expect(useUi.getState().mode).toBe("clip");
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
    expect(video.getAttribute("poster")).toBeNull();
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
});
