import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { Theme } from "../catalog/types";
import { clipRange, fromFrac, type Mode, type Range, resumeAt, shouldLoop } from "../player/clip";
import { YoutubeMedia } from "../player/youtube";
import { useUi } from "../state/ui";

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
const isMuteForced = () => new URLSearchParams(location.search).has("mute");

const YOUTUBE = "youtube:";

/** Miroir local des vidéos (le PC d'Alexandre), réglé au build : `VITE_MEDIA_BASE=/media/` ou une URL complète. */
const MEDIA_BASE: string = import.meta.env.VITE_MEDIA_BASE ?? "";

/**
 * Filets de secours d'un opening, dans l'ordre : le miroir local (`<base>/<id>.webm`), la vidéo AnimeThemes,
 * les autres fichiers AnimeThemes du même opening, le clip YouTube (`youtube:<id>`), puis la piste audio.
 */
export function sourcesFor(theme: Pick<Theme, "id" | "video">, mediaBase = MEDIA_BASE): string[] {
  const audio = audioFallback(theme.video.url);
  return [
    ...(mediaBase ? [`${mediaBase.replace(/\/?$/, "/")}${encodeURIComponent(theme.id)}.webm`] : []),
    theme.video.url,
    ...(theme.video.alternates ?? []),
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

  const rangeFor = useCallback(
    (m: Mode, d: number | undefined): Range =>
      clipRange(m, themeRef.current?.highlight.start ?? 0, clipLen, d),
    [clipLen],
  );
  const rangeNow = useCallback(
    (m: Mode): Range => rangeFor(m, media.current ? finiteOrUndefined(media.current.duration) : undefined),
    [rangeFor],
  );

  // Listeners, bound once per <video> element, and once per YouTube clip.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    media.current = v;
    const bind = (m: Media) => {
      const onMeta = () => {
        setDuration(finiteOrUndefined(m.duration));
        if (startAt.current !== null) {
          m.currentTime = startAt.current;
          prev.current = startAt.current;
          startAt.current = null;
        }
      };
      const onTime = () => {
        const t = m.currentTime;
        const range = rangeNow(useUi.getState().mode);
        if (useUi.getState().mode !== "full" && shouldLoop(prev.current, t, range)) m.currentTime = range[0];
        prev.current = m.currentTime;
        setTime(m.currentTime);
      };
      const onPlay = () => useUi.setState({ playing: true });
      const onPause = () => useUi.setState({ playing: false });
      const events: Array<[string, () => void]> = [
        ["loadedmetadata", onMeta],
        ["durationchange", onMeta],
        ["timeupdate", onTime],
        ["play", onPlay],
        ["pause", onPause],
        ["error", onError],
      ];
      for (const [e, f] of events) m.addEventListener(e, f);
      return () => {
        for (const [e, f] of events) m.removeEventListener(e, f);
      };
    };
    // Fichier introuvable, serveur en panne ou intégration refusée : on passe au filet de secours suivant, au
    // même moment de l'opening. La piste audio s'affiche avec la couverture de l'anime.
    const onError = () => {
      const th = themeRef.current;
      const next = th ? sourcesFor(th)[attempt.current + 1] : undefined;
      const muted = media.current?.muted ?? v.muted;
      const volume = media.current?.volume ?? v.volume;
      leaveYoutube();
      if (!th || !next) {
        useUi.setState({ videoError: true });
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
        return;
      }
      if (next.startsWith(YOUTUBE)) {
        onError();
        return;
      }
      if (next.startsWith("https://a.animethemes.moe/")) v.poster = th.anime.cover;
      v.src = next;
      v.play().catch(() => {});
    };
    const unbind = bind(v);
    return () => {
      unbind();
      leaveYoutube();
    };
  }, [video, rangeNow, leaveYoutube, youtubeHost]);

  // Load a new theme into the same element.
  const themeId = theme?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only when the theme id changes
  useEffect(() => {
    const v = video.current;
    const th = themeRef.current;
    if (!v || !th) return;
    leaveYoutube();
    // Back from a replay: the current opening picks up where it was (version, time, saved positions).
    const back = useUi.getState().returning;
    const resume = back?.themeId === th.id ? back : null;
    useUi.setState({ videoError: false, positions: resume?.positions ?? {}, returning: null });
    // A new opening starts in the chosen version; a resume and a replay (always Extrait) keep theirs.
    if (!resume && useUi.getState().replay?.themeId !== th.id) useUi.setState({ mode: startModeRef.current });
    setDuration(undefined);
    setTime(0);
    startAt.current = resume ? resume.time : useUi.getState().mode === "clip" ? th.highlight.start : 0;
    prev.current = startAt.current;
    v.muted = isMuteForced();
    v.removeAttribute("poster");
    attempt.current = 0;
    v.src = sourcesFor(th)[0] ?? th.video.url;
    // A paused opening comes back from a replay paused (a new src pauses without a pause event: say so).
    if (resume && !resume.playing) {
      useUi.setState({ playing: false });
      return;
    }
    let cancelled = false;
    const unmute = () => {
      if (!isMuteForced()) v.muted = false;
      removeEventListener("pointerdown", unmute);
      removeEventListener("keydown", unmute);
    };
    v.play().catch((err: unknown) => {
      // Stale rejection (src changed before play settled), or not an autoplay refusal.
      if (cancelled || (err as { name?: string })?.name !== "NotAllowedError") return;
      // Autoplay with sound refused: start muted, restore sound on first gesture.
      v.muted = true;
      v.play().catch(() => {});
      addEventListener("pointerdown", unmute);
      addEventListener("keydown", unmute);
    });
    return () => {
      cancelled = true;
      removeEventListener("pointerdown", unmute);
      removeEventListener("keydown", unmute);
    };
  }, [themeId, video]);

  const toggle = useCallback(() => {
    const m = media.current;
    if (!m) return;
    if (m.paused) m.play().catch(() => {});
    else m.pause();
  }, []);

  const setVolume = useCallback((vol: number) => {
    const m = media.current;
    if (!m) return;
    m.volume = vol;
    m.muted = vol === 0;
  }, []);

  const seekFrac = useCallback(
    (f: number) => {
      const m = media.current;
      if (!m) return;
      const t = fromFrac(f, rangeNow(useUi.getState().mode));
      m.currentTime = t;
      prev.current = t;
      setTime(t);
    },
    [rangeNow],
  );

  const setMode = useCallback(
    (m: Mode) => {
      const v = media.current;
      const ui = useUi.getState();
      if (!v) {
        ui.setMode(m);
        return;
      }
      const t = v.currentTime;
      const positions = { ...ui.positions, [ui.mode]: t };
      useUi.setState({ positions });
      // Each version picks up where it was left; Complet, never left yet, stays where the clip was.
      const next = m === "full" ? (positions.full ?? t) : resumeAt(t, positions[m], rangeNow(m));
      if (next !== t) {
        v.currentTime = next;
        prev.current = next;
        setTime(next);
      }
      ui.setMode(m);
    },
    [rangeNow],
  );

  /** The playback position, or the one about to be applied once the metadata is in. */
  const position = useCallback(() => startAt.current ?? media.current?.currentTime ?? 0, []);

  return { time, range: rangeFor(mode, duration), toggle, seekFrac, setMode, position, setVolume, onYoutube };
}
