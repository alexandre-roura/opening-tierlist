import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { CRITERIA } from "../content/media";
import { type CriterionN, SCORE_MAX, type Scores } from "../domain/rating";
import { reducedMotion } from "../ui/media";
import { AXES, axisPoint, CENTER, RINGS, ringPath, shapePath, VIEW } from "./geometry";
import styles from "./Radar.module.css";
import { advance } from "./spring";

/** Where each axis' label sits, just outside the outer ring. */
const LABELS = [
  { dx: 0, dy: -11, anchor: "middle" },
  { dx: 8, dy: -5, anchor: "start" },
  { dx: 6, dy: 21, anchor: "middle" },
  { dx: -6, dy: 21, anchor: "middle" },
  { dx: -8, dy: -5, anchor: "end" },
] as const;

/** `grow`: each corner starts this long after the previous one. */
const STAGGER_S = 0.06;

const fractions = (scores: Scores) => AXES.map((n) => (scores[n] ?? 0) / SCORE_MAX);

type Props = {
  scores: Scores;
  /** 0: as is. A new number draws the outline again over its ghost, then an echo leaves it (the note is revealed). */
  draw?: number;
  /** Opens out from the centre when it appears. */
  grow?: boolean;
  className?: string | undefined;
};

/**
 * The five scores as a pentagon, live. Nothing to click; in the text colour, so white over the video. The corners
 * move on springs written straight into the paths: React does not render a single frame of it.
 */
export function Radar({ scores, draw = 0, grow = false, className }: Props) {
  const shape = useRef<SVGGElement>(null);
  const target = fractions(scores);
  const [first] = useState(() => (grow && !reducedMotion() ? target.map(() => 0) : target));
  const [firstPath] = useState(() => shapePath(first));
  const springs = useRef(first.map((at, i) => ({ at, speed: 0, wait: grow ? 0.08 + i * STAGGER_S : 0 })));

  const key = target.join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the target
  useLayoutEffect(() => {
    const all = springs.current;
    const write = () => {
      const d = shapePath(all.map((s) => s.at));
      for (const path of shape.current?.querySelectorAll("[data-live]") ?? []) path.setAttribute("d", d);
    };
    if (reducedMotion()) {
      all.forEach((s, i) => {
        Object.assign(s, { at: target[i] ?? 0, speed: 0, wait: 0 });
      });
      write();
      return;
    }
    let last = performance.now();
    let raf = requestAnimationFrame(function step() {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let moving = false;
      all.forEach((s, i) => {
        if (s.wait > 0) {
          s.wait -= dt;
          moving = true;
        } else if (advance(s, target[i] ?? 0, dt)) moving = true;
      });
      write();
      if (moving) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [key]);

  // The corner whose score just changed sends out a ring, once it gets there.
  const [ping, setPing] = useState<{ n: CriterionN; at: number; id: number } | null>(null);
  const seen = useRef(target);
  // biome-ignore lint/correctness/useExhaustiveDependencies: same
  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = target;
    const n = AXES.find((axis) => target[axis - 1] !== before[axis - 1]);
    const at = n && target[n - 1];
    if (n && at) setPing((p) => ({ n, at, id: (p?.id ?? 0) + 1 }));
  }, [key]);
  const corner = ping && axisPoint(ping.n, ping.at);

  const empty = target.every((f) => f === 0);
  const value = (n: CriterionN) => scores[n] ?? "–";
  const name = (n: CriterionN) => CRITERIA[n - 1]?.short;
  return (
    <svg
      className={className ? `${styles.radar} ${className}` : styles.radar}
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
      style={{ "--center": `${CENTER.x}px ${CENTER.y}px` } as CSSProperties}
      role="img"
      aria-label={AXES.map((n) => `${name(n)} ${value(n)}`).join(", ")}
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
      <g ref={shape} className={styles.shape} data-shape={empty ? "empty" : "rated"}>
        {/* Not keyed by `draw`: a remount would lose the corners on their way. The two animations take turns. */}
        <path data-live className={styles.fill} data-draw={turn(draw)} d={firstPath} />
        <path data-live className={styles.ghost} d={firstPath} />
        <path data-live className={styles.line} data-draw={turn(draw)} d={firstPath} pathLength={1} />
        {draw > 0 && <path key={`echo-${draw}`} className={styles.echo} d={shapePath(target)} />}
        {ping && corner && (
          <circle key={`ping-${ping.id}`} className={styles.ping} cx={corner.x} cy={corner.y} r={11} />
        )}
      </g>
      {AXES.map((n, i) => {
        const p = axisPoint(n, 1);
        const at = LABELS[i] ?? LABELS[0];
        return (
          <text key={n} className={styles.label} x={p.x + at.dx} y={p.y + at.dy} textAnchor={at.anchor}>
            {`${name(n)} `}
            <tspan key={value(n)} className={styles.value}>
              {value(n)}
            </tspan>
          </text>
        );
      })}
    </svg>
  );
}

/** Two identical animations swapped by this attribute: a new draw restarts them. */
const turn = (draw: number) => (draw === 0 ? undefined : draw % 2 === 1 ? "odd" : "even");
