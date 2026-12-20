import { type CSSProperties, type Ref, type RefObject, useLayoutEffect, useRef } from "react";
import styles from "./DragGhost.module.css";
import { useSwing } from "./useSwing";

export const GHOST_MAX_W = 360;

type Props = {
  /** Video frame captured once at drag start (card drags). */
  frame?: HTMLCanvasElement | null;
  /** Tile image (tile drags). */
  thumb?: string;
  width: number;
  height: number;
  small: boolean;
  style?: CSSProperties;
  /** Held: it leans and swings with the pointer, its angle kept here. */
  tilt?: RefObject<number>;
  ref?: Ref<HTMLDivElement>;
};

/** The thing under the pointer: a frozen video frame or a tile image, with the "lifted" shadow. */
export function DragGhost({ frame, thumb, width, height, small, style, tilt, ref }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useSwing(body, tilt ?? null);
  useLayoutEffect(() => {
    if (frame && box.current && frame.parentNode !== box.current) box.current.appendChild(frame);
  }, [frame]);
  return (
    <div
      ref={ref}
      data-ghost
      className={small ? `${styles.ghost} ${styles.small}` : styles.ghost}
      style={{ width, height, ...style }}
    >
      {/* Leans on its own: the outer box stays straight, so it can be measured. */}
      <div ref={body} data-body className={styles.body}>
        {thumb ? <img src={thumb} alt="" draggable={false} /> : <div ref={box} className={styles.frame} />}
      </div>
    </div>
  );
}

/** Draws the current video frame into a canvas (drawImage only: never read back, so cross-origin is fine). */
export function captureFrame(
  video: HTMLVideoElement | null,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  if (!video || video.readyState < 2 || !video.videoWidth) return canvas;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    // object-fit: cover crop of the source
    const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
    const sw = canvas.width / scale;
    const sh = canvas.height / scale;
    ctx.drawImage(
      video,
      (video.videoWidth - sw) / 2,
      (video.videoHeight - sh) / 2,
      sw,
      sh,
      0,
      0,
      canvas.width,
      canvas.height,
    );
  } catch {
    // black frame
  }
  return canvas;
}
