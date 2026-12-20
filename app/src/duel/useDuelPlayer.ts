import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { Theme } from "../catalog/types";
import { isMuteForced, LOAD_TIMEOUT_MS, noteSource, sourcesFor } from "../game/usePlayer";
import { clipRange, type Mode, type Range, shouldLoop } from "../player/clip";
import { largeCover } from "../player/media";
import { YoutubeMedia } from "../player/youtube";

const YOUTUBE = "youtube:";
const AUDIO = "https://a.animethemes.moe/";

type Options = {
  /** This side plays (the other one waits, paused where it was). */
  active: boolean;
  clipLen: number;
  /** The version of the settings: intro, extract or whole opening. */
  startMode: Mode;
  /** The volume chosen in the game's player (0: muted). */
  volume: number;
};

/**
 * One side of a duel: an opening in the version of the settings, looping in its own <video>, with the game player's
 * fallbacks (other files, YouTube clip, audio track) but none of its state. Only the `active` side plays.
 */
export function useDuelPlayer(
  video: RefObject<HTMLVideoElement | null>,
  youtubeHost: RefObject<HTMLDivElement | null>,
  theme: Theme | undefined,
  { active, clipLen, startMode, volume }: Options,
) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [onYoutube, setOnYoutube] = useState(false);
  const opts = useRef({ active, clipLen, startMode, volume });
  opts.current = { active, clipLen, startMode, volume };
  const media = useRef<HTMLVideoElement | YoutubeMedia | null>(null);
  // Set by the opening's effect: plays what is loaded, or the YouTube clip kept for when this side is asked for.
  const start = useRef<() => void>(() => {});

  const id = theme?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: one load per opening; the options are read live
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    setPlaying(false);
    setFailed(!theme);
    setOnYoutube(false);
    if (!theme) return;

    const sources = sourcesFor(theme);
    const muted = isMuteForced() || opts.current.volume === 0;
    let attempt = 0;
    const mode = opts.current.startMode;
    let position = mode === "clip" ? theme.highlight.start : 0;
    let seekPending = true;
    let youtube: YoutubeMedia | null = null;
    let waitingClip: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unbind = () => {};

    const range = (): Range => {
      const d = media.current?.duration;
      const duration = d && Number.isFinite(d) ? d : theme.video.duration;
      return clipRange(mode, theme.highlight.start, opts.current.clipLen, duration);
    };
    const play = () => {
      media.current?.play().catch(() => {});
    };
    const watch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // iOS fetches nothing for a paused video until asked: waiting, not hanging.
        if (media.current === v && v.paused && v.networkState === HTMLMediaElement.NETWORK_IDLE) watch();
        else next();
      }, LOAD_TIMEOUT_MS);
    };
    const load = (url: string) => {
      const audio = url.startsWith(AUDIO);
      v.poster = audio ? largeCover(theme.anime.cover) : theme.thumb;
      v.toggleAttribute("data-audio", audio);
      v.src = url;
      seekPending = true;
      watch();
      if (opts.current.active) play();
    };
    const loadYoutube = (clip: string) => {
      const host = youtubeHost.current;
      if (!host) return next();
      waitingClip = null;
      youtube = new YoutubeMedia(host, clip, position, muted);
      youtube.volume = opts.current.volume;
      media.current = youtube;
      unbind();
      unbind = bind(youtube);
      setOnYoutube(true);
      watch();
    };
    const next = () => {
      clearTimeout(timer);
      noteSource(sources[attempt] ?? "", false);
      if (youtube) {
        youtube.destroy();
        youtube = null;
        media.current = v;
        unbind();
        unbind = bind(v);
        setOnYoutube(false);
      }
      setPlaying(false);
      attempt += 1;
      const url = sources[attempt];
      if (!url) {
        setFailed(true);
        return;
      }
      if (!url.startsWith(YOUTUBE)) return load(url);
      v.removeAttribute("src");
      v.load();
      // The embed starts by itself: it is only made once this side is the one to play.
      const clip = url.slice(YOUTUBE.length);
      if (opts.current.active) loadYoutube(clip);
      else waitingClip = clip;
    };
    const bind = (m: HTMLVideoElement | YoutubeMedia) => {
      const onMeta = () => {
        clearTimeout(timer);
        if (m !== v) return;
        if (m.duration > 0) noteSource(sources[attempt] ?? "", true);
        if (!seekPending) return;
        seekPending = false;
        m.currentTime = position;
      };
      const onTime = () => {
        // Before the seek above, the element still says 0.
        if (seekPending && m === v) return;
        const r = range();
        if (mode !== "full" && shouldLoop(position, m.currentTime, r)) m.currentTime = r[0];
        position = m.currentTime;
      };
      const onEnded = () => {
        position = range()[0];
        m.currentTime = position;
        if (opts.current.active) play();
      };
      const onPlay = () => {
        // A clip that starts on its own after the switch to the other side: one video at a time.
        if (opts.current.active) setPlaying(true);
        else m.pause();
      };
      const onPause = () => setPlaying(false);
      const events: Array<[string, () => void]> = [
        ["loadedmetadata", onMeta],
        ["timeupdate", onTime],
        ["ended", onEnded],
        ["play", onPlay],
        ["pause", onPause],
        ["error", next],
      ];
      for (const [e, f] of events) m.addEventListener(e, f);
      return () => {
        for (const [e, f] of events) m.removeEventListener(e, f);
      };
    };

    start.current = () => {
      if (waitingClip !== null) loadYoutube(waitingClip);
      else play();
    };
    media.current = v;
    v.muted = muted;
    v.volume = opts.current.volume;
    unbind = bind(v);
    const first = sources[0] ?? "";
    if (first && !first.startsWith(YOUTUBE)) load(first);
    else {
      // The clip is the only source (or there is none): straight to the next one.
      attempt = -1;
      next();
    }
    return () => {
      clearTimeout(timer);
      unbind();
      youtube?.destroy();
      start.current = () => {};
      v.pause();
      v.removeAttribute("src");
      v.load();
    };
  }, [id]);

  useEffect(() => {
    if (active) start.current();
    else media.current?.pause();
  }, [active]);

  const toggle = useCallback(() => {
    if (media.current && !media.current.paused) media.current.pause();
    else start.current();
  }, []);

  return { playing, failed, onYoutube, toggle };
}
