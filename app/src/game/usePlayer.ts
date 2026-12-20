import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { Theme } from "../catalog/types";
import { clipRange, fromFrac, type Mode, type Range, resumeAt, shouldLoop } from "../player/clip";
import { fadeMs, ramp } from "../player/fade";
import { largeCover } from "../player/media";
import { DEFAULT_SOUND, type Sound, stepLevel } from "../player/sound";
import { YoutubeMedia } from "../player/youtube";
import { sourceFailed, sourceLoaded } from "../reports/autoReport";
import { useUi } from "../state/ui";
import { useSound } from "./useSound";

/** Ce que le lecteur pilote : le <video>, ou le clip YouTube de secours qui l'imite. */
type Media = EventTarget & {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  muted: boolean;
  volume: number;
  play(): Promise<void>;
  pause(): void;
};

const finiteOrUndefined = (d: number) => (Number.isFinite(d) ? d : undefined);
export const isMuteForced = () => new URLSearchParams(location.search).has("mute");
const reducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Longest wait for the next opening's first frame before its fade-in starts anyway (on the poster). */
const FIRST_FRAME_WAIT_MS = 250;

const YOUTUBE = "youtube:";

/** Miroir local des vidéos (le PC d'Alexandre), réglé au build : `VITE_MEDIA_BASE=/media/` ou une URL complète. */
const MEDIA_BASE: string = import.meta.env.VITE_MEDIA_BASE ?? "";

/** Longest wait for a source's metadata before the next one is tried (PC off, Funnel holding the connection). */
export const LOAD_TIMEOUT_MS = 7000;

const mirrorRoot = (mediaBase: string) => mediaBase.replace(/\/?$/, "/");
/** Whether `url` is a file of the local mirror. */
export const isMirror = (url: string, mediaBase = MEDIA_BASE): boolean =>
  mediaBase !== "" && url.startsWith(mirrorRoot(mediaBase));

// The mirror failed or hung once: for the rest of the session it comes after the AnimeThemes files.
let mirrorDown = false;

/** A source answered or failed in another player (the duels): the mirror's state is shared. */
export function noteSource(url: string, ok: boolean): void {
  if (isMirror(url)) mirrorDown = !ok;
}

/**
 * Filets de secours d'un opening, dans l'ordre : le miroir local (`<base>/<id>.webm`), la vidéo AnimeThemes,
 * les autres fichiers AnimeThemes du même opening, le clip YouTube (`youtube:<id>`), puis la piste audio.
 * Miroir indisponible (`demoted`) : il passe après les fichiers AnimeThemes.
 */
export function sourcesFor(
  theme: Pick<Theme, "id" | "video">,
  mediaBase = MEDIA_BASE,
  demoted = mirrorDown,
): string[] {
  const audio = theme.video.url && audioFallback(theme.video.url);
  const mirror = mediaBase ? [`${mirrorRoot(mediaBase)}${encodeURIComponent(theme.id)}.webm`] : [];
  return [
    ...(demoted ? [] : mirror),
    ...(theme.video.url ? [theme.video.url] : []),
    ...(theme.video.alternates ?? []),
    ...(demoted ? mirror : []),
    ...(theme.video.youtube ? [`${YOUTUBE}${theme.video.youtube}`] : []),
    ...(audio ? [audio] : []),
  ];
}

/** Piste audio AnimeThemes d'une vidéo (`v.animethemes.moe/X.webm` → `a.animethemes.moe/X.ogg`), si elle existe. */
export function audioFallback(url: string): string | undefined {
  const m = url.match(/^https:\/\/v\.animethemes\.moe\/([^/?#]+)\.webm$/);
  return m ? `https://a.animethemes.moe/${m[1]}.ogg` : undefined;
}

export function usePlayer(
  video: RefObject<HTMLVideoElement | null>,
  theme: Theme | null,
  clipLen = 25,
  startMode: Mode = "clip",
  youtubeHost?: RefObject<HTMLDivElement | null>,
  initialSound: Sound = DEFAULT_SOUND,
) {
  const mode = useUi((s) => s.mode);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState<number | undefined>(undefined);
  const prev = useRef(0);
  const startAt = useRef<number | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const attempt = useRef(0);
  // Le média en cours : le <video>, ou le clip YouTube quand on y est passé.
  const media = useRef<Media | null>(null);
  const youtube = useRef<{ media: YoutubeMedia; unbind: () => void } | null>(null);
  const [onYoutube, setOnYoutube] = useState(false);
  const leaveYoutube = useCallback(() => {
    if (!youtube.current) return;
    youtube.current.unbind();
    youtube.current.media.destroy();
    youtube.current = null;
    media.current = video.current;
    setOnYoutube(false);
  }, [video]);
  const startModeRef = useRef(startMode);
  startModeRef.current = startMode;
  // What the user chose: fades and forced mutes move the element's volume and `muted`, never this.
  const { sound, chosen, setVolume: chooseVolume, toggleMute: chooseMute } = useSound(initialSound);
  // Autoplay with sound was refused: silent until the first gesture.
  const autoplayMuted = useRef(false);
  const isMuted = useCallback(
    () => chosen.current.muted || autoplayMuted.current || isMuteForced(),
    [chosen],
  );
  // Fading the previous opening out: the new one loads when it ends. `play` is what the new one will do (Space
  // during the fade changes it); `end` lets a quick second change finish the same fade instead of a new one.
  const fadingOut = useRef<{ play: boolean; end: number } | null>(null);
  const volumeRamp = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const stopRamp = useCallback(() => {
    clearInterval(volumeRamp.current);
    volumeRamp.current = undefined;
  }, []);
  const rampVolume = useCallback(
    (v: HTMLVideoElement, to: number, ms: number) => {
      stopRamp();
      const from = v.volume;
      if (ms <= 0) {
        v.volume = to;
        return;
      }
      const t0 = performance.now();
      volumeRamp.current = setInterval(() => {
        const elapsed = performance.now() - t0;
        v.volume = Math.min(1, Math.max(0, ramp(from, to, elapsed, ms)));
        if (elapsed >= ms) stopRamp();
      }, 16);
    },
    [stopRamp],
  );

  // Before the metadata, the catalog's duration stands in (Complet is never [0, 0]).
  const rangeFor = useCallback(
    (m: Mode, d: number | undefined, len = clipLen): Range => {
      const th = themeRef.current;
      return clipRange(m, th?.highlight.start ?? 0, len, d ?? th?.video.duration);
    },
    [clipLen],
  );
  // Read through a ref: a new extract length (another tab) must not rebind the listeners, which would drop the
  // YouTube clip.
  const clipLenRef = useRef(clipLen);
  clipLenRef.current = clipLen;
  const rangeForNow = useRef(rangeFor);
  rangeForNow.current = rangeFor;
  /** Where the bar was pressed, from 0 to 1, while the length of the opening is still unknown. */
  const wanted = useRef<number | null>(null);
  const rangeNow = useCallback(
    (m: Mode): Range =>
      rangeForNow.current(
        m,
        // Fading out, the media is still the previous opening: the catalog's duration first, when it has one.
        (fadingOut.current && themeRef.current?.video.duration) ||
          (media.current ? finiteOrUndefined(media.current.duration) : undefined),
        clipLenRef.current,
      ),
    [],
  );

  // The sources of the opening on screen, fixed when it loads (the mirror may be demoted meanwhile).
  const sources = useRef<string[]>([]);
  // A source that sends no metadata in time is given up like one in error (`fail`, set by the listeners).
  const fail = useRef<() => void>(() => {});
  const loadTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopWatch = useCallback(() => {
    clearTimeout(loadTimer.current);
    loadTimer.current = undefined;
  }, []);
  const watchLoad = useCallback(() => {
    stopWatch();
    const check = () => {
      const m = media.current;
      // iOS does not fetch a paused video until asked: waiting, not hanging.
      if (m instanceof HTMLMediaElement && m.paused && m.networkState === HTMLMediaElement.NETWORK_IDLE) {
        loadTimer.current = setTimeout(check, LOAD_TIMEOUT_MS);
        return;
      }
      loadTimer.current = undefined;
      fail.current();
    };
    loadTimer.current = setTimeout(check, LOAD_TIMEOUT_MS);
  }, [stopWatch]);

  // Listeners, bound once per <video> element, and once per YouTube clip.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    media.current = v;
    const bind = (m: Media) => {
      const onMeta = () => {
        stopWatch();
        if (fadingOut.current) return;
        const loaded = sources.current[attempt.current];
        if (m.duration > 0 && loaded) {
          if (isMirror(loaded)) mirrorDown = false;
          sourceLoaded(loaded);
        }
        setDuration(finiteOrUndefined(m.duration));
        if (wanted.current !== null) {
          startAt.current = fromFrac(wanted.current, rangeNow(useUi.getState().mode));
          wanted.current = null;
        }
        if (startAt.current !== null) {
          m.currentTime = startAt.current;
          prev.current = startAt.current;
          startAt.current = null;
        }
      };
      const onTime = () => {
        if (fadingOut.current) return;
        const t = m.currentTime;
        const range = rangeNow(useUi.getState().mode);
        if (useUi.getState().mode !== "full" && shouldLoop(prev.current, t, range)) m.currentTime = range[0];
        prev.current = m.currentTime;
        setTime(m.currentTime);
      };
      const onPlay = () => {
        if (!fadingOut.current) useUi.setState({ playing: true });
      };
      const onPause = () => {
        if (!fadingOut.current) useUi.setState({ playing: false });
      };
      // A window that ends with the file (short file, Intro of a tiny one): the loop starts over from here.
      const onEnded = () => {
        const mode = useUi.getState().mode;
        if (fadingOut.current || mode === "full") return;
        const start = rangeNow(mode)[0];
        m.currentTime = start;
        prev.current = start;
        setTime(start);
        m.play().catch(() => {});
      };
      const events: Array<[string, () => void]> = [
        ["loadedmetadata", onMeta],
        ["durationchange", onMeta],
        ["timeupdate", onTime],
        ["play", onPlay],
        ["pause", onPause],
        ["ended", onEnded],
        ["error", () => onFailure(true)],
      ];
      for (const [e, f] of events) m.addEventListener(e, f);
      return () => {
        for (const [e, f] of events) m.removeEventListener(e, f);
      };
    };
    // Une vraie panne (`real`) peut finir en signalement ; le miroir éteint n'en est pas une : c'est tout le PC.
    const onFailure = (real: boolean) => {
      const th = themeRef.current;
      const failed = sources.current[attempt.current];
      if (!fadingOut.current && th && failed && !isMirror(failed)) {
        sourceFailed(th.id, failed, real, media.current === v ? v.error : null);
      }
      onError();
    };
    // Fichier introuvable, serveur en panne ou intégration refusée : on passe au filet de secours suivant, au
    // même moment de l'opening. La piste audio s'affiche avec la couverture de l'anime.
    const onError = () => {
      stopWatch();
      if (fadingOut.current) return;
      const th = themeRef.current;
      const failed = sources.current[attempt.current];
      if (failed && isMirror(failed)) mirrorDown = true;
      const next = th ? sources.current[attempt.current + 1] : undefined;
      const muted = isMuted();
      const { volume } = chosen.current;
      if (youtube.current) {
        // The sound may have changed on the clip: the <video> takes over with it.
        stopRamp();
        v.volume = volume;
        v.muted = muted;
      }
      leaveYoutube();
      if (!th || !next) {
        useUi.setState({ videoError: true, playing: false });
        return;
      }
      attempt.current += 1;
      startAt.current = prev.current;
      const host = youtubeHost?.current;
      if (next.startsWith(YOUTUBE) && host) {
        v.pause();
        v.removeAttribute("src");
        v.load();
        const yt = new YoutubeMedia(host, next.slice(YOUTUBE.length), prev.current, muted);
        yt.volume = volume;
        youtube.current = { media: yt, unbind: bind(yt) };
        media.current = yt;
        setOnYoutube(true);
        watchLoad();
        return;
      }
      if (next.startsWith(YOUTUBE)) {
        onError();
        return;
      }
      // The audio track shows the anime's cover, whole.
      if (next.startsWith("https://a.animethemes.moe/")) {
        v.poster = largeCover(th.anime.cover);
        v.dataset.audio = "";
      } else delete v.dataset.audio;
      v.src = next;
      watchLoad();
      v.play().catch(() => {});
    };
    fail.current = () => onFailure(false);
    const unbind = bind(v);
    return () => {
      unbind();
      leaveYoutube();
      stopRamp();
      stopWatch();
    };
  }, [video, rangeNow, leaveYoutube, youtubeHost, stopRamp, stopWatch, watchLoad, chosen, isMuted]);

  // Load a new theme into the same element: the previous opening fades to black and silence, then the new one
  // fades in on its first frame (its thumbnail as poster meanwhile, never a black wait). The page state (version,
  // time, buttons) switches at once, so keys and drags never wait for the fade.
  const themeId = theme?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only when the theme id changes
  useEffect(() => {
    const v = video.current;
    const th = themeRef.current;
    if (!v || !th) return;
    const wasShowing =
      !youtube.current && !useUi.getState().videoError && v.hasAttribute("src") && v.readyState >= 2;
    leaveYoutube();
    // Back from a replay: the current opening picks up where it was (version, time, saved positions).
    const back = useUi.getState().returning;
    const resume = back?.themeId === th.id ? back : null;
    useUi.setState({ videoError: false, positions: resume?.positions ?? {}, returning: null });
    // Every opening, new or replayed, starts in the version of the settings; only a resume keeps its own.
    if (!resume) useUi.setState({ mode: startModeRef.current });
    setDuration(undefined);
    setTime(0);
    wanted.current = null;
    startAt.current = resume ? resume.time : useUi.getState().mode === "clip" ? th.highlight.start : 0;
    prev.current = startAt.current;
    // A paused opening comes back from a replay paused.
    const play = !(resume && !resume.playing);
    const ms = fadeMs(reducedMotion());

    let cancelled = false;
    let reveal = () => {};
    const unmute = () => {
      autoplayMuted.current = false;
      v.muted = isMuted();
      // The YouTube clip took over meanwhile: it started muted too.
      if (media.current) media.current.muted = isMuted();
      removeEventListener("pointerdown", unmute);
      removeEventListener("keydown", unmute);
    };
    const load = (playNow: boolean) => {
      fadingOut.current = null;
      autoplayMuted.current = false;
      v.muted = isMuted();
      v.poster = th.thumb;
      attempt.current = 0;
      stopRamp();
      v.volume = ms > 0 ? 0 : chosen.current.volume;
      delete v.dataset.audio;
      sources.current = sourcesFor(th);
      const first = sources.current[0] ?? "";
      // The clip is the only source: the <video> refuses it and the error handler opens it as the next one.
      if (first.startsWith(YOUTUBE)) attempt.current = -1;
      v.src = first;
      watchLoad();
      if (ms > 0) {
        // Fade in once the first frame is there (or soon anyway, over the poster).
        const show = () => {
          clearTimeout(wait);
          v.removeEventListener("playing", show);
          v.removeEventListener("seeked", show);
          delete v.dataset.fade;
          rampVolume(v, chosen.current.volume, ms);
        };
        const wait = setTimeout(show, FIRST_FRAME_WAIT_MS);
        v.addEventListener("playing", show);
        v.addEventListener("seeked", show);
        reveal = () => {
          clearTimeout(wait);
          v.removeEventListener("playing", show);
          v.removeEventListener("seeked", show);
        };
      } else {
        delete v.dataset.fade;
      }
      // A new src pauses without a pause event: say so.
      if (!playNow) {
        useUi.setState({ playing: false });
        return;
      }
      // Nothing plays after all: the button says Lecture again.
      const stopped = () => {
        if (!cancelled && media.current === v && v.paused) useUi.setState({ playing: false });
      };
      v.play().catch((err: unknown) => {
        // Stale rejection (src changed before play settled).
        if (cancelled) return;
        if ((err as { name?: string })?.name !== "NotAllowedError") {
          stopped();
          return;
        }
        // Autoplay with sound refused: start muted, restore sound on first gesture.
        autoplayMuted.current = true;
        v.muted = true;
        v.play().catch(stopped);
        addEventListener("pointerdown", unmute);
        addEventListener("keydown", unmute);
      });
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const fading = fadingOut.current;
    if (ms > 0 && (wasShowing || fading)) {
      // A quick second change finishes the fade already running, it does not start another.
      const end = fading?.end ?? performance.now() + ms;
      fadingOut.current = { play, end };
      if (!play) useUi.setState({ playing: false });
      v.dataset.fade = "out";
      const left = Math.max(0, end - performance.now());
      rampVolume(v, 0, left);
      timer = setTimeout(() => load(fadingOut.current?.play ?? play), left);
    } else {
      if (ms > 0) v.dataset.fade = "out";
      load(play);
    }
    return () => {
      cancelled = true;
      clearTimeout(timer);
      stopWatch();
      reveal();
      removeEventListener("pointerdown", unmute);
      removeEventListener("keydown", unmute);
    };
  }, [themeId, video]);

  // Unmounted (mid-fade too): nothing left to load, and nothing plays.
  useEffect(
    () => () => {
      fadingOut.current = null;
      useUi.setState({ playing: false });
    },
    [],
  );

  const toggle = useCallback(() => {
    const fading = fadingOut.current;
    if (fading) {
      // Between two openings: decide for the next one.
      fading.play = !fading.play;
      useUi.setState({ playing: fading.play });
      return;
    }
    const m = media.current;
    if (!m) return;
    if (m.paused) m.play().catch(() => {});
    else m.pause();
  }, []);

  /** Play or pause, said outright (media keys): nothing happens when it is already so. */
  const setPlaying = useCallback(
    (on: boolean) => {
      const now = fadingOut.current ? fadingOut.current.play : media.current?.paused === false;
      if (now !== on) toggle();
    },
    [toggle],
  );

  const setVolume = useCallback(
    (vol: number) => {
      autoplayMuted.current = false;
      const next = chooseVolume(vol);
      const m = media.current;
      if (!m) return;
      // The opening fading out keeps fading: the next one comes in at the new volume.
      if (fadingOut.current) {
        if (next.muted) m.muted = true;
        return;
      }
      stopRamp();
      // Silent before the volume from before a mute comes back, never the other way round.
      if (next.muted) m.muted = true;
      m.volume = next.volume;
      m.muted = isMuted();
    },
    [stopRamp, chooseVolume, isMuted],
  );

  /** One step of 10 % up or down, on round values. A muted player counts as 0. */
  const stepVolume = useCallback(
    (dir: 1 | -1) => {
      const { volume, muted } = chosen.current;
      setVolume(stepLevel(muted ? 0 : volume, dir));
    },
    [chosen, setVolume],
  );

  /** Mutes, or gives the volume from before back. Muted by the browser (autoplay), it only lifts that. */
  const toggleMute = useCallback(() => {
    if (autoplayMuted.current && !chosen.current.muted) autoplayMuted.current = false;
    else chooseMute();
    if (media.current) media.current.muted = isMuted();
  }, [chosen, chooseMute, isMuted]);

  /** Where playback is: the position about to be applied (metadata not in yet, or a fade running), or the media's. */
  const position = useCallback(() => startAt.current ?? media.current?.currentTime ?? 0, []);
  /** Moves playback, or the position the next load will apply. */
  const seekTo = useCallback((t: number) => {
    if (startAt.current !== null) startAt.current = t;
    else if (media.current) media.current.currentTime = t;
    prev.current = t;
    setTime(t);
  }, []);

  const seekFrac = useCallback(
    (f: number) => {
      if (!media.current) return;
      const range = rangeNow(useUi.getState().mode);
      // Complet before the metadata, without a length in the catalog: applied once it is known.
      if (range[1] <= range[0]) wanted.current = f;
      else seekTo(fromFrac(f, range));
    },
    [rangeNow, seekTo],
  );

  /** Moves playback by `d` seconds, inside the window of the current version. */
  const seekBy = useCallback(
    (d: number) => {
      if (!media.current) return;
      const [a, b] = rangeNow(useUi.getState().mode);
      seekTo(Math.min(b, Math.max(a, position() + d)));
    },
    [rangeNow, position, seekTo],
  );

  const setMode = useCallback(
    (m: Mode) => {
      const v = media.current;
      const ui = useUi.getState();
      if (!v) {
        ui.setMode(m);
        return;
      }
      wanted.current = null;
      const t = position();
      const positions = { ...ui.positions, [ui.mode]: t };
      useUi.setState({ positions });
      // Each version picks up where it was left; Complet, never left yet, stays where the clip was.
      const next = m === "full" ? (positions.full ?? t) : resumeAt(t, positions[m], rangeNow(m));
      if (next !== t) seekTo(next);
      ui.setMode(m);
    },
    [rangeNow, position, seekTo],
  );

  /** Le fichier qui joue ; undefined tant que rien n'est chargé. */
  const source = useCallback(
    () =>
      !fadingOut.current && media.current && media.current.duration > 0
        ? sources.current[attempt.current]
        : undefined,
    [],
  );

  return {
    time,
    range: rangeFor(mode, duration),
    toggle,
    setPlaying,
    seekFrac,
    seekBy,
    setMode,
    position,
    setVolume,
    stepVolume,
    toggleMute,
    /** The volume the user chose (0 when muted), not the one a fade is passing through. */
    volume: sound.muted ? 0 : sound.volume,
    onYoutube,
    source,
  };
}
