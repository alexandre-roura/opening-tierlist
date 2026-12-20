import { type CSSProperties, type KeyboardEvent, type PointerEvent, useState } from "react";
import { type Range, toFrac } from "../player/clip";
import styles from "./SeekBar.module.css";

const STEP = 5;

export function fmt(s: number): string {
  const n = Math.max(0, Math.floor(s));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
}

type Props = { range: Range; time: number; onSeek: (frac: number) => void };

export function SeekBar({ range, time, onSeek }: Props) {
  const [a, b] = range;
  const total = Math.max(0, b - a);
  const elapsed = Math.min(total, Math.max(0, time - a));
  const p = toFrac(time, range);

  /** Where the pointer aims, from 0 to 1. */
  const [aim, setAim] = useState<number | null>(null);

  const fracAt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return r.width > 0 ? Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) : null;
  };
  const point = (e: PointerEvent<HTMLDivElement>, seek: boolean) => {
    const at = fracAt(e);
    setAim(at);
    if (seek && at !== null) onSeek(at);
  };
  const release = (e: PointerEvent<HTMLDivElement>) => {
    delete e.currentTarget.dataset.active;
    // A finger that lifts aims no more; a mouse still does.
    if (e.pointerType !== "mouse") setAim(null);
  };

  return (
    <div className={styles.seek}>
      <div
        className={styles.track}
        role="slider"
        tabIndex={0}
        aria-label="Position dans la vidéo"
        aria-keyshortcuts="J L"
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(elapsed)}
        aria-valuetext={`${fmt(elapsed)} sur ${fmt(total)}`}
        style={{ "--p": p, "--aim": aim ?? 0 } as CSSProperties}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          e.currentTarget.dataset.active = "true";
          point(e, true);
        }}
        onPointerMove={(e) => point(e, !!e.currentTarget.dataset.active)}
        onPointerLeave={(e) => {
          if (!e.currentTarget.dataset.active) setAim(null);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === "ArrowRight") onSeek(toFrac(time + STEP, range));
          else if (e.key === "ArrowLeft") onSeek(toFrac(time - STEP, range));
          else return;
          e.preventDefault();
        }}
      >
        <span className={styles.fill} />
        <span className={styles.knob} />
        {aim !== null && (
          <span className={styles.aim} aria-hidden="true">
            {fmt(aim * total)}
          </span>
        )}
      </div>
      <span className={styles.time} aria-hidden="true">
        {fmt(elapsed)} / {fmt(total)}
      </span>
    </div>
  );
}
