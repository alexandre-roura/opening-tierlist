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
import { followMouse } from "../sky/mouse";
import { PHONE, reducedMotion, useMediaQuery } from "../ui/media";
import { type Box, type Bubble, bubblesOf, linksOf, placeBubbles, type Spot } from "./bubbles";
import styles from "./Constellation.module.css";
import { type Body, bubbleAt, LIT_SCALE, noLight, stepLight, stepSwarm } from "./swarm";

const MAX = 60;
const MAX_PHONE = 18;
/** Bigger with each ranked opening of the anime, smaller as the sky fills up. */
function sizeOf({ count }: Bubble, total: number, phone: boolean): number {
  const crowd = Math.max(0.75, 1.15 - total / 150);
  return (50 + 9 * Math.min(count - 1, 4)) * crowd * (phone ? 0.85 : 1);
}

/** Where the card is when it does not lean (useTilt). */
const boxOf = (el: HTMLElement): Box => ({
  left: el.offsetLeft,
  top: el.offsetTop,
  right: el.offsetLeft + el.offsetWidth,
  bottom: el.offsetTop + el.offsetHeight,
});

/** The scrollbar's place left out, like the canvas. */
const pageWidth = () => document.documentElement.offsetWidth;

type Props = {
  placements: readonly Placement[];
  card: RefObject<HTMLElement | null>;
  corner: RefObject<HTMLElement | null>;
};

/** The animes already ranked, as the stars of one constellation around the home page's card. */
export function Constellation({ placements, card, corner }: Props) {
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
      if (!card.current) return;
      const off = [card, corner].flatMap(({ current }) => (current ? [boxOf(current)] : []));
      const sizes = bubbles.map((b) => sizeOf(b, bubbles.length, phone));
      setSpots(placeBubbles(sizes, pageWidth(), innerHeight, off));
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [bubbles, card, corner, phone]);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    const list = root.current;
    if (!ctx || !list || !canvas.current) return;
    const sky = canvas.current;
    const els = [...list.children] as HTMLElement[];
    const calm = reducedMotion();
    const ratio = Math.min(2, devicePixelRatio || 1);
    sky.width = pageWidth() * ratio;
    sky.height = innerHeight * ratio;
    const links = linksOf(spots, Math.max(pageWidth(), innerHeight) * 0.3);
    const alive = spots.flatMap((spot, i) => (spot ? [i] : []));
    const room = {
      width: pageWidth(),
      height: innerHeight,
      card: card.current ? boxOf(card.current) : { left: 0, top: 0, right: 0, bottom: 0 },
    };
    const bodies: Body[] = spots.map((s) => ({
      x: s?.x ?? 0,
      y: s?.y ?? 0,
      vx: 0,
      vy: 0,
      scale: 1,
      grow: 0,
    }));
    const mouse = followMouse();
    let light = { ...noLight(), since: performance.now() / 1000 };
    let raf = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const s = now / 1000;
      const dt = Math.min(0.032, Math.max(0, now - last) / 1000);
      last = now;
      mouse.step(dt);
      const homes = spots.map((spot, i) => {
        if (!spot) return null;
        const near = spot.size / 60;
        const sway = calm ? 0 : 7;
        return {
          x: spot.x + Math.sin(s * 0.22 + i * 2.4) * sway - mouse.at.x * near * 38,
          y: spot.y + Math.cos(s * 0.19 + i * 2.4) * sway - mouse.at.y * near * 30,
        };
      });
      // The bubble under the mouse takes the light, which then leaves from there.
      const under = calm ? -1 : bubbleAt(mouse.point, spots, bodies);
      if (under >= 0) light = { ...noLight(), on: under, since: s };
      else if (!calm) light = stepLight(light, s, links, alive, Math.random);
      stepSwarm(bodies, spots, homes, light.on, calm ? null : mouse.point, room, dt);

      bodies.forEach((b, i) => {
        const el = els[i];
        if (!el) return;
        // Laid out at its biggest, then shrunk: sharp at every size.
        el.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px) scale(${(b.scale / LIT_SCALE).toFixed(4)})`;
        el.style.zIndex = b.scale > 1.02 ? "1" : "";
      });
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, pageWidth(), innerHeight);
      const color = getComputedStyle(sky).color;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      for (const [i, j] of links) {
        const [a, b] = [bodies[i], bodies[j]];
        if (!a || !b) continue;
        // The links of the lit bubble light up as it grows.
        const lit = Math.max(0, Math.max(a.scale, b.scale) - 1) / (LIT_SCALE - 1);
        ctx.globalAlpha = 0.26 + 0.5 * Math.min(1, lit);
        ctx.lineWidth = 1 + 0.6 * Math.min(1, lit);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      const [from, to] = [bodies[light.from], bodies[light.to]];
      if (from && to) {
        // The light on its way, a short trail behind it.
        for (let k = 0; k < 8; k += 1) {
          const part = light.part - k * 0.035;
          if (part < 0) break;
          const eased = part * part * (3 - 2 * part);
          ctx.globalAlpha = 0.95 * (1 - k / 8);
          ctx.beginPath();
          ctx.arc(from.x + (to.x - from.x) * eased, from.y + (to.y - from.y) * eased, 3.4 - k * 0.35, 0, 7);
          ctx.fill();
        }
      }
      if (!calm) raf = requestAnimationFrame(draw);
    };
    draw(performance.now());
    return () => {
      cancelAnimationFrame(raf);
      mouse.stop();
    };
  }, [spots, card]);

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
                {
                  "--size": `${(spot?.size ?? 0) * LIT_SCALE}px`,
                  "--wait": `${Math.min(i * 25, 900)}ms`,
                } as CSSProperties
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
