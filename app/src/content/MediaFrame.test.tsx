import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MediaFrame, RETRY_MS, videoSources } from "./MediaFrame";
import { CRITERIA, type Media } from "./media";
import { loadYouTubeApi, YOUTUBE_API_TIMEOUT_MS, type YTPlayerEvent, type YTPlayerOptions } from "./youtube";

const zidane = CRITERIA[1]?.media as Media;
const visuel = CRITERIA[3]?.media as Media;
const clip: Media = { kind: "youtube", videoId: "XM6aRpeXh-M", start: 20, end: 50, label: "Un clip" };

let play: ReturnType<typeof vi.spyOn>;
let pause: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  delete window.YT;
  delete window.onYouTubeIframeAPIReady;
  for (const s of document.querySelectorAll("script")) s.remove();
});

/** jsdom has no media timeline: give the element a writable currentTime. */
function fakeTime(v: HTMLVideoElement) {
  let t = 0;
  Object.defineProperty(v, "currentTime", { get: () => t, set: (x: number) => (t = x), configurable: true });
  return {
    tick(x: number) {
      t = x;
      fireEvent.timeUpdate(v);
    },
  };
}

describe("MediaFrame", () => {
  it("image has the label as accessible name, no visible caption", () => {
    const { container } = render(<MediaFrame media={zidane} active />);
    const box = screen.getByRole("img", { name: zidane.label });
    expect(box).toHaveAttribute("title", zidane.label);
    expect(container.querySelector("img")).toHaveAttribute("src", (zidane as { src: string }).src);
    expect(screen.queryByText(zidane.label)).toBeNull();
  });

  it("image error removes the media, frame stays", () => {
    const { container } = render(<MediaFrame media={zidane} active />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("img", { name: zidane.label })).toBeInTheDocument();
  });

  it("the PC's copy comes first, where there is one", () => {
    const at = { src: "https://v.animethemes.moe/A.webm", mirror: "A-OP1" };
    expect(videoSources(at, "https://pc.example/media")[0]).toBe("https://pc.example/media/A-OP1.webm");
    expect(videoSources(at, "https://pc.example/media")[1]).toBe(at.src);
    expect(videoSources(at, "")[0]).toBe(at.src);
    expect(videoSources({ src: at.src }, "https://pc.example/media")[0]).toBe(at.src);
  });

  it("video error: asked for again a few times, then removed, frame stays", () => {
    vi.useFakeTimers();
    const { container } = render(<MediaFrame media={visuel} active />);
    const video = () => container.querySelector("video");
    for (let i = 0; i < 4; i++) {
      const failed = video() as HTMLVideoElement;
      fireEvent.error(failed);
      act(() => vi.advanceTimersByTime(RETRY_MS));
      expect(video()).not.toBeNull();
      expect(video()).not.toBe(failed);
    }
    fireEvent.error(video() as HTMLVideoElement);
    expect(video()).toBeNull();
    expect(screen.getByRole("img", { name: visuel.label })).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("inactive renders no media", () => {
    for (const m of [zidane, visuel, clip]) {
      const { container, unmount } = render(<MediaFrame media={m} active={false} />);
      expect(container.querySelector("img, video, iframe")).toBeNull();
      expect(screen.getByRole("img", { name: m.label })).toBeInTheDocument();
      unmount();
    }
  });

  it("null media renders an empty frame", () => {
    const { container } = render(<MediaFrame media={null} active />);
    const box = container.firstElementChild as HTMLElement;
    expect(box).toBeEmptyDOMElement();
    expect(box).toHaveAttribute("aria-hidden", "true");
  });

  it("video is muted, without #t= fragment, and loops 58 to 72.5 without pause (simulated time)", () => {
    const { container } = render(<MediaFrame media={visuel} active />);
    const v = container.querySelector("video") as HTMLVideoElement;
    expect(v.muted).toBe(true);
    expect(v.getAttribute("src")).toBe("https://v.animethemes.moe/KusuriyaNoHitorigoto-OP1-NCBD1080.webm");
    const clock = fakeTime(v);

    fireEvent.loadedMetadata(v);
    expect(v.currentTime).toBe(58);
    expect(play).toHaveBeenCalledTimes(1);

    for (let t = 58; t < 72.5; t += 0.25) {
      clock.tick(t);
      expect(v.currentTime).toBe(t);
    }
    expect(play).toHaveBeenCalledTimes(1);

    clock.tick(72.5);
    expect(v.currentTime).toBe(58);
    expect(play).toHaveBeenCalledTimes(2);

    clock.tick(10); // seeked back before the loop
    expect(v.currentTime).toBe(58);
    expect(play).toHaveBeenCalledTimes(3);

    v.currentTime = 72.4;
    fireEvent.ended(v);
    expect(v.currentTime).toBe(58);
    expect(play).toHaveBeenCalledTimes(4);
    expect(pause).not.toHaveBeenCalled();
  });

  it("youtube: iframe on nocookie host, attached to the IFrame API, ENDED seeks to 20 and plays", async () => {
    const players: { el: HTMLElement; opts: YTPlayerOptions; seekTo: ReturnType<typeof vi.fn> }[] = [];
    const playVideo = vi.fn();
    const mute = vi.fn();
    window.YT = {
      PlayerState: { ENDED: 0 },
      Player: vi.fn(function (this: unknown, el: HTMLElement, opts: YTPlayerOptions) {
        const p = { el, opts, seekTo: vi.fn(), playVideo, mute, destroy: vi.fn() };
        players.push(p);
        return p;
      }) as unknown as NonNullable<Window["YT"]>["Player"],
    };
    const { container } = render(<MediaFrame media={clip} active />);
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    expect(iframe).toHaveAttribute("title", clip.label);
    expect(iframe).toHaveAttribute("tabindex", "-1");
    expect(iframe.getAttribute("src")).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/XM6aRpeXh-M\?/);

    await act(async () => {});
    expect(players).toHaveLength(1);
    const p = players[0];
    if (!p) throw new Error("no player");
    expect(p.el).toBe(iframe);
    const target = p as unknown as YTPlayerEvent["target"];
    p.opts.events?.onReady?.({ target, data: -1 });
    expect(mute).toHaveBeenCalled();
    expect(playVideo).toHaveBeenCalledTimes(1);
    p.opts.events?.onStateChange?.({ target, data: 1 });
    expect(p.seekTo).not.toHaveBeenCalled();
    p.opts.events?.onStateChange?.({ target, data: 0 });
    expect(p.seekTo).toHaveBeenCalledWith(20, true);
    expect(playVideo).toHaveBeenCalledTimes(2);
  });
});

describe("MediaFrame youtube failures", () => {
  it("the API script fails to load: the iframe goes, the frame stays", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(<MediaFrame media={clip} active />);
    expect(container.querySelector("iframe")).not.toBeNull();
    const script = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    await act(async () => {
      script?.dispatchEvent(new Event("error"));
    });
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("img", { name: clip.label })).toBeInTheDocument();
  });

  it("the player reports an error: the iframe goes, the frame stays", async () => {
    let opts: YTPlayerOptions | undefined;
    window.YT = {
      PlayerState: { ENDED: 0 },
      Player: vi.fn(function (this: unknown, _el: HTMLElement, o: YTPlayerOptions) {
        opts = o;
        return { mute: vi.fn(), playVideo: vi.fn(), seekTo: vi.fn(), destroy: vi.fn() };
      }) as unknown as NonNullable<Window["YT"]>["Player"],
    };
    const { container } = render(<MediaFrame media={clip} active />);
    await act(async () => {});
    expect(opts?.events?.onError).toBeTypeOf("function");
    act(() => opts?.events?.onError?.({ target: {} as YTPlayerEvent["target"], data: 150 }));
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("img", { name: clip.label })).toBeInTheDocument();
  });
});

describe("loadYouTubeApi", () => {
  it("a script that fails to load rejects; the next call tries again", async () => {
    const a = loadYouTubeApi();
    const first = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    first?.dispatchEvent(new Event("error"));
    await expect(a).rejects.toThrow();
    const b = loadYouTubeApi();
    const scripts = document.querySelectorAll('script[src="https://www.youtube.com/iframe_api"]');
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).not.toBe(first);
    const api = { PlayerState: { ENDED: 0 }, Player: vi.fn() } as unknown as NonNullable<Window["YT"]>;
    window.YT = api;
    window.onYouTubeIframeAPIReady?.();
    await expect(b).resolves.toBe(api);
    delete window.YT;
  });

  it("adds the script once, resolves when the API calls back", async () => {
    const a = loadYouTubeApi();
    const b = loadYouTubeApi();
    const scripts = document.querySelectorAll('script[src="https://www.youtube.com/iframe_api"]');
    expect(scripts).toHaveLength(1);
    const api = { PlayerState: { ENDED: 0 }, Player: vi.fn() } as unknown as NonNullable<Window["YT"]>;
    window.YT = api;
    window.onYouTubeIframeAPIReady?.();
    await expect(a).resolves.toBe(api);
    await expect(b).resolves.toBe(api);
  });
});

describe("loadYouTubeApi, never answering", () => {
  afterEach(() => vi.useRealTimers());
  it("gives up after a while, and the next call tries again", async () => {
    vi.useFakeTimers();
    delete window.YT;
    const a = loadYouTubeApi();
    const failed = expect(a).rejects.toThrow();
    vi.advanceTimersByTime(YOUTUBE_API_TIMEOUT_MS + 1);
    await failed;
    const b = loadYouTubeApi();
    expect(b).not.toBe(a);
    b.catch(() => {});
  });
});
