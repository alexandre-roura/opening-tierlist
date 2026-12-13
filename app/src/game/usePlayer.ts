import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { Theme } from "../catalog/types";
import { clipRange, fromFrac, type Mode, type Range, resumeAt, shouldLoop } from "../player/clip";
import { useUi } from "../state/ui";

const finiteOrUndefined = (d: number) => (Number.isFinite(d) ? d : undefined);
const isMuteForced = () => new URLSearchParams(location.search).has("mute");

/**
 * Filets de secours d'un opening, dans l'ordre : la vidéo, les autres fichiers AnimeThemes du même opening,
 * puis la piste audio.
 */
export function sourcesFor(theme: Pick<Theme, "video">): string[] {
  const audio = audioFallback(theme.video.url);
  return [theme.video.url, ...(theme.video.alternates ?? []), ...(audio ? [audio] : [])];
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
) {
  const mode = useUi((s) => s.mode);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState<number | undefined>(undefined);
  const prev = useRef(0);
  const startAt = useRef<number | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const attempt = useRef(0);
  const startModeRef = useRef(startMode);
  startModeRef.current = startMode;

  const rangeFor = useCallback(
    (m: Mode, d: number | undefined): Range =>
      clipRange(m, themeRef.current?.highlight.start ?? 0, clipLen, d),
    [clipLen],
  );
  const rangeNow = useCallback(
    (m: Mode): Range => rangeFor(m, video.current ? finiteOrUndefined(video.current.duration) : undefined),
    [rangeFor, video],
  );

  // Listeners, bound once per <video> element.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const onMeta = () => {
      setDuration(finiteOrUndefined(v.duration));
      if (startAt.current !== null) {
        v.currentTime = startAt.current;
        prev.current = startAt.current;
        startAt.current = null;
      }
    };
    const onTime = () => {
      const t = v.currentTime;
      const range = rangeNow(useUi.getState().mode);
      if (useUi.getState().mode !== "full" && shouldLoop(prev.current, t, range)) v.currentTime = range[0];
      prev.current = v.currentTime;
      setTime(v.currentTime);
    };
    const onPlay = () => useUi.setState({ playing: true });
    const onPause = () => useUi.setState({ playing: false });
    // Fichier introuvable ou serveur en panne : on passe au filet de secours suivant, au même moment de l'opening.
    // La piste audio s'affiche avec la couverture de l'anime.
    const onError = () => {
      const th = themeRef.current;
      const next = th ? sourcesFor(th)[attempt.current + 1] : undefined;
      if (!th || !next) {
        useUi.setState({ videoError: true });
        return;
      }
      attempt.current += 1;
      startAt.current = prev.current;
      if (next.startsWith("https://a.animethemes.moe/")) v.poster = th.anime.cover;
      v.src = next;
      v.play().catch(() => {});
    };
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("durationchange", onMeta);
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("error", onError);
    return () => {
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("durationchange", onMeta);
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("error", onError);
    };
  }, [video, rangeNow]);

  // Load a new theme into the same element.
  const themeId = theme?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only when the theme id changes
  useEffect(() => {
    const v = video.current;
    const th = themeRef.current;
    if (!v || !th) return;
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
    v.src = th.video.url;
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
    const v = video.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  }, [video]);

  const seekFrac = useCallback(
    (f: number) => {
      const v = video.current;
      if (!v) return;
      const t = fromFrac(f, rangeNow(useUi.getState().mode));
      v.currentTime = t;
      prev.current = t;
      setTime(t);
    },
    [video, rangeNow],
  );

  const setMode = useCallback(
    (m: Mode) => {
      const v = video.current;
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
    [video, rangeNow],
  );

  /** The playback position, or the one about to be applied once the metadata is in. */
  const position = useCallback(() => startAt.current ?? video.current?.currentTime ?? 0, [video]);

  return { time, range: rangeFor(mode, duration), toggle, seekFrac, setMode, position };
}
