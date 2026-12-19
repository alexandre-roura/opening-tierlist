import { useEffect, useRef, useState } from "react";
import styles from "./MediaFrame.module.css";
import { type Media, youtubeEmbedUrl } from "./media";
import { loadYouTubeApi } from "./youtube";

type Props = { media: Media | null; active: boolean; className?: string };

/**
 * A `--color-row` frame with the media over it. No visible caption: the label is the frame's
 * accessible name. On error the media is removed and the empty frame stays. `active={false}`
 * renders no media, so a slideshow only loads the visible slide.
 */
export function MediaFrame({ media, active, className }: Props) {
  const [failedFor, setFailedFor] = useState<Media | null>(null);
  const cls = className ? `${styles.frame} ${className}` : styles.frame;
  if (!media) return <div className={cls} aria-hidden="true" />;
  const failed = failedFor === media;
  const fail = () => setFailedFor(media);
  return (
    <div className={cls} role="img" aria-label={media.label} title={media.label}>
      {active && !failed && media.kind === "image" && (
        <img className={styles.media} src={media.src} alt="" loading="lazy" onError={fail} />
      )}
      {active && !failed && media.kind === "video" && <LoopVideo media={media} onError={fail} />}
      {active && !failed && media.kind === "youtube" && <LoopYouTube media={media} onError={fail} />}
    </div>
  );
}

/** The PC's copy of the videos, as in game/usePlayer.ts. */
const MEDIA_BASE: string = import.meta.env.VITE_MEDIA_BASE ?? "";
/** Longest wait for the PC before AnimeThemes is asked (PC off, Funnel holding the connection). */
const MIRROR_MS = 7000;
/** AnimeThemes refuses requests for a while when they come too fast (503): the video is asked for again. */
export const RETRY_MS = 8000;
const RETRIES = 4;

/** The PC's copy first (it has this very file), then AnimeThemes, several times. */
export function videoSources(media: { src: string; mirror?: string }, mediaBase = MEDIA_BASE): string[] {
  const mirror = mediaBase && media.mirror ? [`${mediaBase.replace(/\/?$/, "/")}${media.mirror}.webm`] : [];
  return [...mirror, ...Array<string>(RETRIES + 1).fill(media.src)];
}

function LoopVideo({ media, onError }: { media: Extract<Media, { kind: "video" }>; onError: () => void }) {
  const { start, end } = media;
  const [attempt, setAttempt] = useState(0);
  const sources = videoSources(media);
  const src = sources[attempt];
  const fromMirror = src !== media.src;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (fromMirror) timer.current = setTimeout(() => setAttempt(1), MIRROR_MS);
    return () => clearTimeout(timer.current);
  }, [fromMirror]);
  const retry = () => {
    clearTimeout(timer.current);
    if (attempt === sources.length - 1) onError();
    else if (fromMirror) setAttempt(attempt + 1);
    else timer.current = setTimeout(() => setAttempt(attempt + 1), RETRY_MS);
  };
  const restart = (v: HTMLVideoElement) => {
    v.currentTime = start;
    v.play().catch(() => {});
  };
  return (
    <video
      key={attempt}
      className={styles.media}
      src={src}
      muted
      autoPlay
      playsInline
      onLoadedMetadata={(e) => {
        clearTimeout(timer.current);
        restart(e.currentTarget);
      }}
      onTimeUpdate={(e) => {
        const t = e.currentTarget.currentTime;
        if (t >= end || t < start - 1) restart(e.currentTarget);
      }}
      onEnded={(e) => restart(e.currentTarget)}
      onError={retry}
    />
  );
}

function LoopYouTube({
  media,
  onError,
}: {
  media: Extract<Media, { kind: "youtube" }>;
  onError: () => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  // Read when the API answers: the effect does not restart when the parent passes a new callback.
  const fail = useRef(onError);
  fail.current = onError;
  const { start } = media;
  useEffect(() => {
    let cancelled = false;
    loadYouTubeApi()
      .then((YT) => {
        const el = ref.current;
        if (cancelled || !el) return;
        // Attached to the iframe React renders (not a placeholder the API would replace). No destroy() on cleanup:
        // it removes that iframe, which React owns (StrictMode's re-run of this effect would find it gone, and
        // React's own removal would then fail); React removes the iframe itself on unmount.
        new YT.Player(el, {
          events: {
            onReady: (e) => {
              e.target.mute();
              e.target.playVideo();
            },
            onStateChange: (e) => {
              if (e.data !== YT.PlayerState.ENDED) return;
              e.target.seekTo(start, true);
              e.target.playVideo();
            },
            onError: () => {
              if (!cancelled) fail.current();
            },
          },
        });
      })
      .catch((e: unknown) => {
        console.error(e);
        if (!cancelled) fail.current();
      });
    return () => {
      cancelled = true;
    };
  }, [start]);
  return (
    <iframe
      ref={ref}
      className={styles.media}
      src={youtubeEmbedUrl(media)}
      title={media.label}
      loading="lazy"
      allow="autoplay; encrypted-media"
      tabIndex={-1}
    />
  );
}
