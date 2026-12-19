import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import type { Range } from "../player/clip";
import { initialUiState, useUi } from "../state/ui";
import { metadataOf, positionIn, useMediaSession } from "./useMediaSession";

const mk = (id: string): Theme => ({
  id,
  kind: "OP",
  anime: { title: `Anime ${id}`, anilistId: 1, franchise: "f", cover: "https://s4.anilist.co/c.jpg" },
  song: { title: `Song ${id}`, artists: ["Artiste"] },
  sequence: 1,
  year: 2020,
  video: { url: `/${id}.webm` },
  highlight: { start: 30, source: "default" },
  thumb: `/t/${id}.webp`,
  popularity: { anilist: 1, score: 1 },
  wave: 1,
});

const REPLAY = {
  themeId: "x",
  resume: { mode: "clip", time: 0, themeId: null, positions: {}, playing: true },
} as const;

/** A browser's media session; `refused` actions throw, as unsupported ones do. */
function fakeSession(refused: string[] = []) {
  const handlers = new Map<string, MediaSessionActionHandler>();
  return {
    handlers,
    metadata: null as MediaMetadataInit | null,
    playbackState: "none",
    setActionHandler(action: string, handler: MediaSessionActionHandler | null) {
      if (refused.includes(action)) throw new TypeError(action);
      if (handler) handlers.set(action, handler);
      else handlers.delete(action);
    },
    setPositionState: vi.fn(),
    press(action: MediaSessionAction, details: Partial<MediaSessionActionDetails> = {}) {
      act(() => handlers.get(action)?.({ action, ...details }));
    },
  };
}

function install(session: unknown) {
  Object.defineProperty(navigator, "mediaSession", { value: session, configurable: true });
  vi.stubGlobal(
    "MediaMetadata",
    class {
      constructor(init: MediaMetadataInit) {
        Object.assign(this, init);
      }
    },
  );
}

function setup() {
  const at = { now: 30 };
  const player = {
    time: 0,
    range: [30, 55] as Range,
    setPlaying: vi.fn(),
    seekBy: vi.fn(),
    seekFrac: vi.fn(),
    position: () => at.now,
  };
  const onSkip = vi.fn();
  const hook = renderHook(({ theme, time }) => useMediaSession(theme, { ...player, time }, onSkip), {
    initialProps: { theme: mk("a"), time: 0 },
  });
  return { player, onSkip, hook, at };
}

beforeEach(() => useUi.setState({ ...initialUiState }));
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "mediaSession");
  document.body.replaceChildren();
});

describe("metadataOf", () => {
  it("gives the title, the anime and the local thumbnail, never the artist", () => {
    const m = metadataOf(mk("a"), "https://app.test/partie");
    expect(m).toEqual({
      title: "Song a",
      artist: "Anime a",
      artwork: [{ src: "https://app.test/t/a.webp", sizes: "200x200" }],
    });
  });

  it("prefers the French title, like the card", () => {
    const t = mk("a");
    expect(metadataOf({ ...t, anime: { ...t.anime, titleFr: "Titre" } }).artist).toBe("Titre");
  });

  it("leaves a remote cover out", () => {
    const t = { ...mk("a"), thumb: "https://s4.anilist.co/c.jpg" };
    expect(metadataOf(t, "https://app.test/partie").artwork).toEqual([]);
  });
});

describe("positionIn", () => {
  it("counts inside the window and stays in it", () => {
    expect(positionIn(40, [30, 55])).toEqual({ duration: 25, position: 10 });
    expect(positionIn(10, [30, 55])).toEqual({ duration: 25, position: 0 });
    expect(positionIn(56, [30, 55])).toEqual({ duration: 25, position: 25 });
  });
  it("is null without a window", () => {
    expect(positionIn(0, [0, 0])).toBeNull();
    expect(positionIn(Number.NaN, [0, 10])).toBeNull();
    expect(positionIn(0, [0, Number.POSITIVE_INFINITY])).toBeNull();
  });
});

describe("useMediaSession", () => {
  it("drives the player and skips", () => {
    const s = fakeSession();
    install(s);
    const { player, onSkip } = setup();
    s.press("play");
    expect(player.setPlaying).toHaveBeenLastCalledWith(true);
    s.press("pause");
    expect(player.setPlaying).toHaveBeenLastCalledWith(false);
    s.press("seekbackward", { seekOffset: 10 });
    expect(player.seekBy).toHaveBeenLastCalledWith(-5);
    s.press("seekforward");
    expect(player.seekBy).toHaveBeenLastCalledWith(5);
    s.press("seekto", { seekTime: 10 });
    expect(player.seekFrac).toHaveBeenLastCalledWith(0.4);
    s.press("nexttrack");
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("follows the opening on screen and the playback", () => {
    const s = fakeSession();
    install(s);
    const { hook } = setup();
    expect(s.metadata?.title).toBe("Song a");
    expect(s.playbackState).toBe("paused");
    act(() => useUi.setState({ playing: true }));
    expect(s.playbackState).toBe("playing");
    hook.rerender({ theme: mk("b"), time: 0 });
    expect(s.metadata?.title).toBe("Song b");
  });

  it.each([
    ["a replay", { replay: REPLAY }],
    ["the tier edit mode", { editingTiers: true }],
    ["the notes", { ratingOpen: true }],
  ])("has no next track during %s", (_, state) => {
    const s = fakeSession();
    install(s);
    setup();
    act(() => useUi.setState(state));
    expect(s.handlers.has("nexttrack")).toBe(false);
    expect(s.handlers.has("pause")).toBe(true);
    act(() => useUi.setState({ ...initialUiState }));
    expect(s.handlers.has("nexttrack")).toBe(true);
  });

  it("does not skip during a drag nor behind a modal dialog", () => {
    const s = fakeSession();
    install(s);
    const { onSkip } = setup();
    act(() => useUi.setState({ drag: { kind: "current", themeId: "a", overTier: null, index: null } }));
    s.press("nexttrack");
    act(() => useUi.setState({ drag: null }));
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);
    s.press("nexttrack");
    expect(onSkip).not.toHaveBeenCalled();
    dialog.remove();
    s.press("nexttrack");
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("keeps only the next track once the video has failed", () => {
    const s = fakeSession();
    install(s);
    setup();
    act(() => useUi.setState({ videoError: true, playing: false }));
    expect([...s.handlers.keys()]).toEqual(["nexttrack"]);
    expect(s.playbackState).toBe("none");
    expect(s.setPositionState).toHaveBeenLastCalledWith();
  });

  it("sends the position again only when the system's clock is off", () => {
    vi.spyOn(performance, "now").mockReturnValue(1000);
    const s = fakeSession();
    install(s);
    const { hook, at } = setup();
    act(() => useUi.setState({ playing: true }));
    const calls = s.setPositionState.mock.calls.length;
    vi.mocked(performance.now).mockReturnValue(3000);
    at.now = 32;
    hook.rerender({ theme: mk("a"), time: 32 });
    expect(s.setPositionState).toHaveBeenCalledTimes(calls);
    // The clip loops: back to its start.
    at.now = 30;
    hook.rerender({ theme: mk("a"), time: 30 });
    expect(s.setPositionState).toHaveBeenCalledTimes(calls + 1);
    expect(s.setPositionState).toHaveBeenLastCalledWith({ duration: 25, position: 0 });
    vi.mocked(performance.now).mockRestore();
  });

  it("withdraws everything when the card goes", () => {
    const s = fakeSession();
    install(s);
    const { hook } = setup();
    act(() => useUi.setState({ playing: true }));
    hook.unmount();
    expect(s.handlers.size).toBe(0);
    expect(s.metadata).toBeNull();
    expect(s.playbackState).toBe("none");
    expect(s.setPositionState).toHaveBeenLastCalledWith();
  });

  it("keeps the other actions when the browser refuses some", () => {
    const s = fakeSession(["seekto", "seekbackward"]);
    s.setPositionState.mockImplementation(() => {
      throw new TypeError("position");
    });
    install(s);
    const { hook } = setup();
    expect([...s.handlers.keys()].sort()).toEqual(["nexttrack", "pause", "play", "seekforward"]);
    expect(() => hook.unmount()).not.toThrow();
  });

  it("does nothing in a browser without Media Session", () => {
    const { hook } = setup();
    expect(() => hook.unmount()).not.toThrow();
  });
});
