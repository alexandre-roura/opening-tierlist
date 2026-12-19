import type { KeyboardEvent, PointerEvent } from "react";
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

  const seekFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width > 0) onSeek((e.clientX - r.left) / r.width);
  };

  return (
    <div className={styles.seek}>
      <div
        className={styles.track}
        role="slider"
        tabIndex={0}
        aria-label="Position dans la vidéo"
        aria-keyshortcuts="J L"
        title="Reculer (J), avancer (L)"
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(elapsed)}
        aria-valuetext={`${fmt(elapsed)} sur ${fmt(total)}`}
        style={{ "--p": p } as React.CSSProperties}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          e.currentTarget.dataset.active = "true";
          seekFromPointer(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.dataset.active) seekFromPointer(e);
        }}
        onPointerUp={(e) => {
          delete e.currentTarget.dataset.active;
        }}
        onPointerCancel={(e) => {
          delete e.currentTarget.dataset.active;
        }}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === "ArrowRight") onSeek(toFrac(time + STEP, range));
          else if (e.key === "ArrowLeft") onSeek(toFrac(time - STEP, range));
          else return;
          e.preventDefault();
        }}
      >
        <span className={styles.fill} />
        <span className={styles.knob} />
      </div>
      <span className={styles.time} aria-hidden="true">
        {fmt(elapsed)} / {fmt(total)}
      </span>
    </div>
  );
}
