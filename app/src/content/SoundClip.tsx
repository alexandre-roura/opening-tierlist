import { useEffect, useRef, useState } from "react";
import { MutedButton } from "../game/SoundFeedback";
import { isMuteForced } from "../game/usePlayer";
import type { Sound } from "../player/sound";
import styles from "./MediaFrame.module.css";
import type { Clip } from "./media";

type Props = { clip: Clip; on: boolean; sound: Sound; className?: string };

/**
 * A slide's video with its sound, at the volume chosen in the game. It plays, from its start, only while its slide is
 * `on`. Muted (by the user, or by a browser that refuses the sound), it plays on with « Rétablir le son » ; M toggles.
 */
export function SoundClip({ clip, on, sound, className }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  /** What was chosen here, or imposed by the browser; null: as in the game. */
  const [choice, setChoice] = useState<boolean | null>(null);
  const muted = isMuteForced() || (choice ?? sound.muted);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.volume = sound.volume;
    v.muted = muted;
  }, [sound.volume, muted]);

  useEffect(() => {
    const v = video.current;
    if (!v || !on) return;
    let gone = false;
    v.currentTime = 0;
    v.play()?.catch((e: unknown) => {
      if (gone || !(e instanceof DOMException) || e.name !== "NotAllowedError") return;
      v.muted = true;
      setChoice(true);
      v.play()?.catch(() => {});
    });
    return () => {
      gone = true;
      v.pause();
    };
  }, [on]);

  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.key.toLowerCase() !== "m") return;
      setChoice(!muted);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on, muted]);

  return (
    <div className={`${styles.clip} ${className ?? ""}`}>
      <div className={styles.frame} role="img" aria-label={clip.label} title={clip.label}>
        {!failed && (
          // biome-ignore lint/a11y/useMediaCaption: a meme, nothing is explained in it
          <video
            ref={video}
            className={`${styles.media} ${styles.whole}`}
            src={clip.src}
            preload="auto"
            loop
            playsInline
            onError={() => setFailed(true)}
          />
        )}
      </div>
      {on && muted && !failed && <MutedButton floating={false} onUnmute={() => setChoice(false)} />}
    </div>
  );
}
