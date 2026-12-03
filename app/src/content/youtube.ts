/** Minimal surface of the YouTube IFrame API used here (no npm types package). */
export type YTPlayer = {
  mute(): void;
  playVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  destroy(): void;
};
export type YTPlayerEvent = { target: YTPlayer; data: number };
export type YTPlayerOptions = {
  events?: { onReady?: (e: YTPlayerEvent) => void; onStateChange?: (e: YTPlayerEvent) => void };
};
export type YTApi = {
  Player: new (el: HTMLElement, opts: YTPlayerOptions) => YTPlayer;
  PlayerState: { ENDED: number };
};

declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const YOUTUBE_API_SRC = "https://www.youtube.com/iframe_api";
let pending: Promise<YTApi> | null = null;

/** Loads the IFrame API script once, on demand. */
export function loadYouTubeApi(): Promise<YTApi> {
  const ready = window.YT;
  if (ready?.Player) return Promise.resolve(ready);
  pending ??= new Promise<YTApi>((resolve) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT) resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = YOUTUBE_API_SRC;
    script.async = true;
    document.head.append(script);
  });
  return pending;
}
