import {
  type CSSProperties,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getCatalog } from "../db/actions";
import type { Placement } from "../db/db";
import { followMouse } from "../sky/stars";
import { PHONE, reducedMotion, useMediaQuery } from "../ui/media";
import { type Bubble, bubblesOf, linksOf, placeBubbles, type Spot } from "./bubbles";
import styles from "./Constellation.module.css";

const MAX = 60;
const MAX_PHONE = 18;
/** Now and then one of them lights up, and grows. */
const LIT_EVERY_S = 3.6;
const LIT_S = 3;
const LIT_GROWTH = 0.9;

/** Bigger with each ranked opening of the anime, smaller as the sky fills up. */
function sizeOf({ count }: Bubble, total: number, phone: boolean): number {
  const crowd = Math.max(0.75, 1.15 - total / 150);
  return (50 + 9 * Math.min(count - 1, 4)) * crowd * (phone ? 0.85 : 1);
}

type Props = { placements: readonly Placement[]; card: RefObject<HTMLElement | null> };

/** The animes already ranked, as the stars of one constellation around the home page's card. */
export function Constellation({ placements, card }: Props) {
  const phone = useMediaQuery(PHONE);
  const bubbles = useMemo(
    () => bubblesOf(placements, getCatalog().byId, phone ? MAX_PHONE : MAX),
    [placements, phone],
  );
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [spots, setSpots] = useState<(Spot | null)[]>([]);

  useLayoutEffect(() => {
    const place = () => {
      const box = card.current?.getBoundingClientRect();
      if (!box) return;
      const sizes = bubbles.map((b) => sizeOf(b, bubbles.length, phone));
      setSpots(placeBubbles(sizes, innerWidth, innerHeight, box));
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [bubbles, card, phone]);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    const list = root.current;
    if (!ctx || !list || !canvas.current) return;
    const sky = canvas.current;
    const els = [...list.children] as HTMLElement[];
    const calm = reducedMotion();
    const ratio = Math.min(2, devicePixelRatio || 1);
    sky.width = innerWidth * ratio;
    sky.height = innerHeight * ratio;
    const links = linksOf(spots, Math.max(innerWidth, innerHeight) * 0.3);
    const mouse = followMouse();
    let raf = 0;
    let lit = -1;
    let litAt = performance.now() / 1000;

    const draw = (now: number) => {
      const s = now / 1000;
      mouse.step();
      if (!calm && s - litAt > LIT_EVERY_S) {
        lit = Math.floor(Math.random() * spots.length);
        litAt = s;
      }
      const at = spots.map((spot, i) => {
        if (!spot) return null;
        const near = spot.size / 60;
        const sway = calm ? 0 : 7;
        const x = spot.x + Math.sin(s * 0.22 + i * 2.4) * sway - mouse.at.x * near * 34;
        const y = spot.y + Math.cos(s * 0.19 + i * 2.4) * sway - mouse.at.y * near * 26;
        const glow = i === lit ? Math.sin(Math.min(1, (s - litAt) / LIT_S) * Math.PI) : 0;
        const el = els[i];
        if (el) {
          el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(1 + glow * LIT_GROWTH).toFixed(3)})`;
          el.style.zIndex = i === lit ? "1" : "";
        }
        return { x, y };
      });
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      ctx.strokeStyle = getComputedStyle(sky).color;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      for (const [i, j] of links) {
        const [a, b] = [at[i], at[j]];
        if (!a || !b) continue;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
      if (!calm) raf = requestAnimationFrame(draw);
    };
    draw(performance.now());
    return () => {
      cancelAnimationFrame(raf);
      mouse.stop();
    };
  }, [spots]);

  return (
    <div className={styles.constellation} aria-hidden="true" data-constellation>
      <canvas ref={canvas} className={styles.links} />
      <div ref={root}>
        {bubbles.map((b, i) => {
          const spot = spots[i];
          return (
            <div
              key={b.key}
              className={styles.bubble}
              hidden={!spot}
              style={
                { "--size": `${spot?.size ?? 0}px`, "--wait": `${Math.min(i * 25, 900)}ms` } as CSSProperties
              }
            >
              <img src={b.thumb} alt="" draggable={false} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
