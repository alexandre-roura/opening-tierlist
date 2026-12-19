import { CRITERIA } from "../content/media";
import type { Scores } from "../domain/rating";
import { AXES, axisPoint, CENTER, RINGS, ringPath, scoresPath, VIEW } from "./geometry";
import styles from "./Radar.module.css";

/** Where each axis' label sits, just outside the outer ring. */
const LABELS = [
  { dx: 0, dy: -11, anchor: "middle" },
  { dx: 8, dy: -5, anchor: "start" },
  { dx: 6, dy: 21, anchor: "middle" },
  { dx: -6, dy: 21, anchor: "middle" },
  { dx: -8, dy: -5, anchor: "end" },
] as const;

type Props = {
  scores: Scores;
  /** 0: as is. A new number draws the outline again, then fades the fill in (the note is revealed). */
  draw?: number;
  className?: string;
};

/** The five scores as a pentagon, live. Nothing to click; in the text colour, so white over the video. */
export function Radar({ scores, draw = 0, className }: Props) {
  const path = scoresPath(scores);
  const text = (n: (typeof AXES)[number]) => `${CRITERIA[n - 1]?.short} ${scores[n] ?? "–"}`;
  return (
    <svg
      className={className ? `${styles.radar} ${className}` : styles.radar}
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
      role="img"
      aria-label={AXES.map(text).join(", ")}
    >
      <g className={styles.grid}>
        {RINGS.map((f) => (
          <path key={f} d={ringPath(f)} />
        ))}
        {AXES.map((n) => {
          const p = axisPoint(n, 1);
          return <path key={n} d={`M${CENTER.x} ${CENTER.y} L${p.x} ${p.y}`} />;
        })}
      </g>
      {path && (
        <g key={draw} data-draw={draw > 0 || undefined} data-shape>
          <path className={styles.fill} d={path} />
          <path className={styles.line} d={path} pathLength={1} />
        </g>
      )}
      {AXES.map((n, i) => {
        const p = axisPoint(n, 1);
        const at = LABELS[i] ?? LABELS[0];
        return (
          <text key={n} className={styles.label} x={p.x + at.dx} y={p.y + at.dy} textAnchor={at.anchor}>
            {text(n)}
          </text>
        );
      })}
    </svg>
  );
}
