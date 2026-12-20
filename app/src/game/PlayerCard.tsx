import {
  type CSSProperties,
  type MouseEvent,
  type Ref,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { Theme } from "../catalog/types";
import { useFlags } from "../db/hooks";
import type { Tier, TierColor, TierDef } from "../domain/tiers";
import type { Mode } from "../player/clip";
import { volumeAdjustable } from "../player/media";
import type { Sound } from "../player/sound";
import { RatingPanel } from "../rating/RatingPanel";
import { ReportButton } from "../reports/ReportButton";
import { useUi } from "../state/ui";
import { pulse } from "../ui/motion";
import { VideoActions } from "../youtubeMusic/VideoActions";
import { keepReplayed, skipReviewed } from "./commands";
import { FullscreenControls } from "./FullscreenControls";
import styles from "./PlayerCard.module.css";
import { usePreloadNext } from "./preload";
import { SeekBar } from "./SeekBar";
import { MutedButton, useVolumeHint, VolumeHint } from "./SoundFeedback";
import { useMediaSession } from "./useMediaSession";
import { usePlayer } from "./usePlayer";
import { type Side, useScreenTaps } from "./useScreenTaps";

/** What the page drives from the keyboard, where playback is (to come back to it), and its volume. */
export type PlayerControls = {
  toggle(): void;
  switchMode(): void;
  selectIntro(): void;
  position(): number;
  /** The file playing. */
  source(): string | undefined;
  toggleMute(): void;
  jump(side: Side): void;
  /** False when ↑ and ↓ stay the page's: the card floats over the board being scrolled, or iOS (fixed volume). */
  stepVolume(dir: 1 | -1): boolean;
  /** The volume chosen here, 0 when muted: the duels start at it. */
  volume(): number;
};

/** Replaying an already ranked opening: the tier it sits in, read live (rename, recolour, move). */
export type ReplayInfo = { id: Tier; label: string; color: TierColor };

/** How long a click on the screen waits for a second one (double-click: fullscreen). */
export const DOUBLE_CLICK_MS = 250;
/** How long the centre icon answers a click (`click-go` in PlayerCard.module.css). */
const FLASH_MS = 500;

const VERSIONS = [
  ["intro", "Intro"],
  ["clip", "Extrait"],
  ["full", "Complet"],
] as const;

type Props = {
  theme: Theme;
  onSkip: () => void;
  clipLen?: number;
  /** The version a new opening starts in. */
  startMode?: Mode;
  /** The stored volume and mute, read once: the player then owns them. */
  sound?: Sound;
  /** Floating mode: only the video, the title, Lecture and Passer. The <video> element stays the same. */
  floating?: boolean;
  controls?: Ref<PlayerControls>;
  /** Replay: a banner above the title, and « Retour » (`onBack`) instead of Passer. */
  replay?: ReplayInfo | null;
  onBack?: () => void;
  /** Plein écran : classer sans en sortir. */
  tiers?: readonly TierDef[];
  onRank?: (tier: Tier) => void;
  /** In the Liste: the tiers to rank it in (`tier`, its own) take the place of « Passer ». */
  listed?: { tier: Tier | null; onClose: () => void; onGame: () => void };
};

export function PlayerCard({
  theme,
  onSkip,
  clipLen = 25,
  startMode = "clip",
  sound,
  floating = false,
  controls,
  replay = null,
  onBack,
  tiers,
  onRank,
  listed,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const youtubeRef = useRef<HTMLDivElement>(null);
  const player = usePlayer(videoRef, theme, clipLen, startMode, youtubeRef, sound);
  const full = useFullscreen(screenRef, videoRef, player.onYoutube);
  usePreloadNext(videoRef, theme.id, startMode, clipLen, !replay && !listed);
  const mode = useUi((s) => s.mode);
  const playing = useUi((s) => s.playing);
  const videoError = useUi((s) => s.videoError);
  const ratingOpen = useUi((s) => s.ratingOpen);
  // A review (the marked openings one after the other): Passer goes on to the next one. A marked opening can be kept
  // in its tier with one button, unless its mark was just put.
  const reviewing = useUi((s) => s.review !== null) && replay !== null;
  const justMarked = useUi((s) => s.markedHere === theme.id);
  const flagged = useFlags()?.has(theme.id) ?? false;
  const keepable = replay !== null && (reviewing || (flagged && !justMarked));
  const pass = reviewing ? () => void skipReviewed(theme.id).catch(console.error) : onSkip;
  useMediaSession(theme, player, listed ? null : pass);
  const rateRef = useRef<HTMLButtonElement>(null);
  const fullRateRef = useRef<HTMLButtonElement>(null);
  const ratingId = useId();
  const closeRating = useCallback(() => useUi.getState().setRatingOpen(false), []);
  // The notes belong to the opening on screen: another one (ranked, skipped, replayed) closes them, and so does
  // leaving the page, entering or leaving fullscreen (there, Escape does both at once).
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs again (and closes) for each of them
  useEffect(() => closeRating, [theme.id, full.active, closeRating]);
  const rating = ratingOpen;
  // Closed, the notes stay the time to play their way out, on the opening they were about. Not from one layout to
  // the other (fullscreen).
  const [notes, setNotes] = useState<{ themeId: string; full: boolean } | null>(null);
  if (rating && (notes?.themeId !== theme.id || notes.full !== full.active))
    setNotes({ themeId: theme.id, full: full.active });
  const ratingPanel = notes?.full === full.active && (
    <RatingPanel
      key={notes.themeId}
      id={ratingId}
      themeId={notes.themeId}
      tiers={tiers ?? []}
      onClose={closeRating}
      onRank={listed && onRank}
      opener={full.active ? fullRateRef : rateRef}
      fullscreen={full.active}
      leaving={!rating}
      onGone={() => setNotes(null)}
    />
  );

  const { toggle, setMode, position, seekBy, stepVolume, toggleMute, volume } = player;
  // « Signaler » ouvert : les contrôles de la vidéo ne s'effacent pas.
  const [reporting, setReporting] = useState(false);
  const taps = useScreenTaps({ playing: playing && !reporting, toggle, seekBy });
  const { show: showControls, hide: hideControls, jump } = taps;
  const { stamp: volumeStamp, show: showVolume } = useVolumeHint();
  const [canVolume] = useState(volumeAdjustable);
  const ownsArrows = canVolume && (!floating || full.active);
  const switchSound = useCallback(() => {
    toggleMute();
    showVolume();
  }, [toggleMute, showVolume]);
  // Fullscreen: the controls come up on entering it and at each mouse move or key; leaving it puts them away.
  useEffect(() => {
    if (!full.active) {
      hideControls();
      return;
    }
    showControls();
    const wake = (e: Event) => {
      if ((e as PointerEvent).pointerType === "touch") return;
      showControls();
    };
    addEventListener("pointermove", wake);
    addEventListener("pointerdown", wake);
    addEventListener("keydown", wake);
    return () => {
      removeEventListener("pointermove", wake);
      removeEventListener("pointerdown", wake);
      removeEventListener("keydown", wake);
    };
  }, [full.active, showControls, hideControls]);
  useImperativeHandle(
    controls,
    () => ({
      toggle,
      switchMode: () => setMode(useUi.getState().mode === "clip" ? "full" : "clip"),
      selectIntro: () => setMode("intro"),
      position,
      source: player.source,
      toggleMute: switchSound,
      jump: (side) => {
        if (!useUi.getState().videoError) jump(side);
      },
      stepVolume: (dir) => {
        if (!ownsArrows) return false;
        stepVolume(dir);
        showVolume();
        return true;
      },
      volume: () => volume,
    }),
    [toggle, setMode, position, switchSound, jump, stepVolume, showVolume, ownsArrows, volume, player.source],
  );

  // A click on the screen waits for a possible second one: a double-click goes fullscreen without a pause blip.
  // At the finger, the gestures of useScreenTaps replace the click and the double-click.
  // The icon answers at once, with what the click is about to do.
  const [flash, setFlash] = useState<{ key: number; icon: "play" | "pause" } | null>(null);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [flash]);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(clickTimer.current), []);
  const lastPointer = useRef("");
  const onScreenClick = (e: MouseEvent) => {
    if (lastPointer.current === "touch") return;
    clearTimeout(clickTimer.current);
    if (e.detail > 1) {
      setFlash(null);
      return;
    }
    if (e.detail === 0) {
      toggle();
      return;
    }
    if (!videoError) setFlash((f) => ({ key: (f?.key ?? 0) + 1, icon: playing ? "pause" : "play" }));
    clickTimer.current = setTimeout(toggle, DOUBLE_CLICK_MS);
  };
  const onScreenDoubleClick = () => {
    if (lastPointer.current === "touch") return;
    clearTimeout(clickTimer.current);
    full.toggle();
  };

  const report = (
    <ReportButton
      key={theme.id}
      themeId={theme.id}
      source={player.source}
      onHold={setReporting}
      fullscreen={full.active}
    />
  );

  // Children keep their positions in both modes (conditional slots, never a different wrapper): the same
  // <video> stays mounted, so nothing reloads or restarts.
  return (
    <article
      className={`${styles.card} ${floating ? styles.floating : ""} ${listed ? styles.listed : ""}`}
      data-drag-handle={listed ? undefined : true}
      tabIndex={listed ? -1 : undefined}
    >
      <div>
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard users have the Lecture/Pause button */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: same */}
        <div
          className={styles.screen}
          data-frame
          ref={screenRef}
          onClick={onScreenClick}
          onDoubleClick={onScreenDoubleClick}
          onPointerDown={(e) => {
            lastPointer.current = e.pointerType;
            taps.handlers.onPointerDown(e);
          }}
          onPointerUp={taps.handlers.onPointerUp}
          onPointerCancel={taps.handlers.onPointerCancel}
        >
          {/* biome-ignore lint/a11y/useMediaCaption: anime openings, no captions */}
          <video
            ref={videoRef}
            className={styles.video}
            playsInline
            preload="auto"
            hidden={videoError || player.onYoutube}
          />
          <div ref={youtubeRef} className={styles.youtube} hidden={!player.onYoutube} />
          {videoError && <p className={styles.unavailable}>Vidéo indisponible</p>}
          {(flash || taps.shown) && (
            <span
              key={flash?.key}
              className={styles.center}
              data-flash={flash ? (taps.shown ? "stay" : "go") : undefined}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {(flash ? flash.icon === "pause" : playing) ? (
                  <path d="M8 5h3v14H8zM13 5h3v14h-3z" />
                ) : (
                  <path d="M8 5v14l11-7z" />
                )}
              </svg>
            </span>
          )}
          {taps.seek && (
            <span key={taps.seek.key} className={styles.seek} data-side={taps.seek.side} aria-hidden="true">
              {taps.seek.side === "left" ? "−" : "+"}
              {taps.seek.total} s
            </span>
          )}
          {volumeStamp !== null && <VolumeHint key={volumeStamp} volume={player.volume} />}
          {!floating && !full.active && (
            <VideoActions theme={theme} shown={taps.shown || reporting}>
              {report}
            </VideoActions>
          )}
          {full.active && (
            <FullscreenControls
              theme={theme}
              idle={!taps.shown}
              waking={taps.waking}
              playing={playing}
              mode={mode}
              range={player.range}
              time={player.time}
              volume={player.volume}
              onVolume={player.setVolume}
              onSeek={player.seekFrac}
              onToggle={toggle}
              onMode={setMode}
              onSkip={replay && !reviewing ? (onBack ?? onSkip) : pass}
              skipLabel={listed || (replay && !reviewing) ? "Retour" : "Passer"}
              onBack={reviewing ? onBack : undefined}
              keepTier={keepable ? replay?.id : undefined}
              onExit={full.toggle}
              tiers={tiers}
              onRank={onRank}
              actions={report}
              rating={rating}
              onRate={() => useUi.getState().setRatingOpen(!rating)}
              rateRef={fullRateRef}
            />
          )}
          {full.active && ratingPanel}
          {player.volume === 0 && <MutedButton floating={floating} onUnmute={switchSound} />}
          {!floating && !full.active && full.available && (
            <button
              type="button"
              className={styles.fullscreen}
              aria-label={full.active ? "Quitter le plein écran" : "Plein écran"}
              onClick={(e) => {
                e.stopPropagation();
                full.toggle();
              }}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {full.active ? (
                  <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
                ) : (
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                )}
              </svg>
            </button>
          )}
        </div>
        {!floating && <SeekBar range={player.range} time={player.time} onSeek={player.seekFrac} />}
      </div>
      <div>
        {replay && !floating && (
          <p className={styles.banner}>
            <span className={styles.bannerText}>
              {reviewing ? "À revoir" : "Réécoute"} · classé en{" "}
              <span
                className={styles.pastille}
                style={{ "--c": `var(--tier-${replay.color})` } as CSSProperties}
              >
                {replay.label}
              </span>
            </span>
            <button type="button" onClick={onBack}>
              Retour à la partie
            </button>
          </p>
        )}
        {listed ? (
          <div className={styles.listedHead}>
            <h2 className={styles.title}>{theme.song.title}</h2>
            <button type="button" className={styles.close} aria-label="Fermer" onClick={listed.onClose}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        ) : (
          <h1 className={styles.title}>{theme.song.title}</h1>
        )}
        {!floating && (
          <p className={styles.anime}>
            {theme.anime.titleFr ?? theme.anime.title}
            {listed && ` ${theme.kind}${theme.sequence}`}
          </p>
        )}
        {listed && (
          <p className={styles.anime}>
            {[[...new Set(theme.song.artists)].join(", "), theme.year].filter(Boolean).join(" · ")}
          </p>
        )}
        <div className={styles.tools} data-reviewing={reviewing || undefined}>
          {keepable && !floating && (
            <button
              type="button"
              className={styles.keep}
              onClick={() => void keepReplayed(theme.id).catch(console.error)}
            >
              Garder en {replay?.label}
            </button>
          )}
          <button
            type="button"
            onClick={toggle}
            className={listed || (replay && !reviewing && !floating) ? styles.wide : undefined}
          >
            {playing ? "Pause" : "Lecture"}
          </button>
          {/* Replaying: Retour sits in the banner, or here in the floating card (which has no banner). */}
          {!listed && (!replay || reviewing) && (
            <button type="button" onClick={pass}>
              Passer
            </button>
          )}
          {replay && floating && (
            <button type="button" onClick={onBack}>
              Retour
            </button>
          )}
          {!floating && (
            <button
              ref={rateRef}
              type="button"
              className={styles.rate}
              aria-expanded={rating}
              aria-controls={rating ? ratingId : undefined}
              aria-haspopup="dialog"
              aria-keyshortcuts="N"
              onClick={() => useUi.getState().setRatingOpen(!rating)}
            >
              Noter
            </button>
          )}
          {!floating && (
            // biome-ignore lint/a11y/useSemanticElements: a <fieldset> would bring its own box and legend
            <div
              className={styles.versions}
              role="group"
              aria-label="Version"
              style={{ "--at": VERSIONS.findIndex(([m]) => m === mode) } as CSSProperties}
            >
              {VERSIONS.map(([m, label]) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {listed && (
            // biome-ignore lint/a11y/useSemanticElements: same as Version
            <div className={styles.tiers} role="group" aria-label="Classer">
              {tiers?.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  style={{ "--c": `var(--tier-${t.color})` } as CSSProperties}
                  aria-label={`Classer en ${t.label}`}
                  aria-pressed={t.id === listed.tier}
                  onClick={(e) => {
                    if (t.id !== listed.tier) pulse(e.currentTarget);
                    onRank?.(t.id);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          {listed && (
            <button type="button" className={styles.keep} onClick={listed.onGame}>
              Ouvrir dans la partie
            </button>
          )}
        </div>
      </div>
      {!full.active && ratingPanel}
    </article>
  );
}

type WebkitVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/**
 * Plein écran sur l'écran du lecteur ; sur iPhone (pas d'API sur les div), le plein écran natif de la vidéo,
 * impossible quand le clip YouTube a pris sa place (`<video>` vide : écran noir).
 */
function useFullscreen(
  screen: Ref<HTMLDivElement> & { current: HTMLDivElement | null },
  video: { current: HTMLVideoElement | null },
  onYoutube: boolean,
) {
  const available = typeof HTMLElement.prototype.requestFullscreen === "function" || !onYoutube;
  const [active, setActive] = useState(false);
  useEffect(() => {
    const onChange = () =>
      setActive(document.fullscreenElement != null && document.fullscreenElement === screen.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [screen]);
  const toggle = () => {
    const el = screen.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    } else if (available) {
      (video.current as WebkitVideo | null)?.webkitEnterFullscreen?.();
    }
  };
  return { active, toggle, available };
}
