/**
 * Clip YouTube de secours, piloté comme un <video> : mêmes propriétés (currentTime, duration, paused, muted,
 * volume), mêmes méthodes (play, pause) et mêmes événements (loadedmetadata, durationchange, timeupdate, play,
 * pause, error). Le lecteur passe de l'un à l'autre sans changer sa logique d'extrait, d'intro ou de reprise.
 */

type YtPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  setVolume(v: number): void;
  getVolume(): number;
  destroy(): void;
};
type YtEvent = { data: number; target: YtPlayer };
type YtNamespace = {
  Player: new (
    el: HTMLElement,
    opts: {
      host?: string;
      videoId: string;
      width?: string;
      height?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: YtEvent) => void;
        onStateChange?: (e: YtEvent) => void;
        onError?: (e: YtEvent) => void;
      };
    },
  ) => YtPlayer;
};
type YtWindow = Window & { YT?: YtNamespace; onYouTubeIframeAPIReady?: () => void };

const API = "https://www.youtube.com/iframe_api";
let loading: Promise<YtNamespace> | null = null;

/** Charge l'API IFrame de YouTube une seule fois. */
export function loadYoutubeApi(): Promise<YtNamespace> {
  const w = window as YtWindow;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const prev = w.onYouTubeIframeAPIReady;
      w.onYouTubeIframeAPIReady = () => {
        prev?.();
        if (w.YT) resolve(w.YT);
      };
      const s = document.createElement("script");
      s.src = API;
      s.async = true;
      s.onerror = () => {
        loading = null;
        reject(new Error("API YouTube indisponible"));
      };
      document.head.append(s);
    });
  }
  return loading;
}

/** États de YT.PlayerState. */
const PLAYING = 1;
const ENDED = 0;
const PAUSED = 2;
const TICK_MS = 250;

export class YoutubeMedia extends EventTarget {
  private player: YtPlayer | null = null;
  private ready = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private pending: number | null;
  private wantPlay = true;
  private mutedValue: boolean;
  private volumeValue = 1;
  private destroyed = false;
  paused = true;

  constructor(host: HTMLElement, videoId: string, start: number, muted: boolean) {
    super();
    this.pending = start;
    this.mutedValue = muted;
    const el = document.createElement("div");
    host.replaceChildren(el);
    loadYoutubeApi().then(
      (YT) => {
        if (this.destroyed) return;
        this.player = new YT.Player(el, {
          host: "https://www.youtube-nocookie.com",
          videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            playsinline: 1,
            rel: 0,
            start: Math.floor(start),
          },
          events: {
            onReady: () => this.onReady(),
            onStateChange: (e) => this.onState(e.data),
            onError: () => this.dispatchEvent(new Event("error")),
          },
        });
      },
      () => this.dispatchEvent(new Event("error")),
    );
  }

  private onReady() {
    const p = this.player;
    if (!p) return;
    this.ready = true;
    if (this.mutedValue) p.mute();
    else p.unMute();
    p.setVolume(Math.round(this.volumeValue * 100));
    if (this.pending !== null) p.seekTo(this.pending, true);
    this.pending = null;
    this.dispatchEvent(new Event("loadedmetadata"));
    if (this.wantPlay) p.playVideo();
    else p.pauseVideo();
  }

  private onState(state: number) {
    if (state === PLAYING) {
      // La durée n'est connue qu'une fois la lecture lancée.
      this.dispatchEvent(new Event("durationchange"));
      if (this.paused) {
        this.paused = false;
        this.dispatchEvent(new Event("play"));
      }
      clearInterval(this.timer);
      this.timer = setInterval(() => this.dispatchEvent(new Event("timeupdate")), TICK_MS);
    } else if (state === PAUSED || state === ENDED) {
      clearInterval(this.timer);
      if (!this.paused) {
        this.paused = true;
        this.dispatchEvent(new Event("pause"));
      }
    }
  }

  get currentTime(): number {
    if (this.pending !== null || !this.player || !this.ready) return this.pending ?? 0;
    return this.player.getCurrentTime();
  }
  set currentTime(t: number) {
    if (!this.player || !this.ready) this.pending = t;
    else this.player.seekTo(t, true);
  }

  get duration(): number {
    const d = this.ready ? (this.player?.getDuration() ?? 0) : 0;
    return d > 0 ? d : Number.NaN;
  }

  get muted(): boolean {
    return this.mutedValue;
  }
  set muted(m: boolean) {
    this.mutedValue = m;
    if (!this.ready) return;
    if (m) this.player?.mute();
    else this.player?.unMute();
  }

  get volume(): number {
    return this.volumeValue;
  }
  set volume(v: number) {
    this.volumeValue = v;
    if (this.ready) this.player?.setVolume(Math.round(v * 100));
  }

  play(): Promise<void> {
    this.wantPlay = true;
    if (this.ready) this.player?.playVideo();
    return Promise.resolve();
  }

  pause(): void {
    this.wantPlay = false;
    if (this.ready) this.player?.pauseVideo();
  }

  destroy(): void {
    this.destroyed = true;
    clearInterval(this.timer);
    this.player?.destroy();
    this.player = null;
  }
}
