import styles from "./party.module.css";
import { type Body, dangle, fall, speedFor } from "./tumble";

/** Without being touched, the characters go back down after this long. */
const IDLE_MS = 30_000;
/** Further than this, the press is a drag and not a tap. */
const SLOP_PX = 6;
/** This many hits in a row send it flying. */
const KO_HITS = 5;
const COMBO_MS = 900;
/** The speed of the gesture is measured over its last moments; a throw keeps about half of it, to stay in sight. */
const THROW_MS = 90;
const THROW = 0.45;
const MAX_THROW = 1100;
const SNAP = "cubic-bezier(0.3, 1.5, 0.5, 1)";
const SVG = "http://www.w3.org/2000/svg";

/** A cartoon impact where it was hit. */
function impact(root: Element, x: number, y: number, big: boolean): void {
  const star = document.createElement("div");
  star.className = styles.impact as string;
  star.style.left = `${x}px`;
  star.style.top = `${y}px`;
  const points = Array.from({ length: 20 }, (_, i) => {
    const r = i % 2 ? 24 : 38 + Math.random() * 11;
    const a = (i / 20) * Math.PI * 2;
    return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
  });
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "-50 -50 100 100");
  const shape = document.createElementNS(SVG, "polygon");
  shape.setAttribute("points", points.join(" "));
  svg.append(shape);
  star.append(svg);
  root.append(star);
  const size = big ? 1.9 : 1;
  const flash = star.animate(
    [
      { scale: 0.3 * size, opacity: 1 },
      { scale: 1.1 * size, opacity: 1, offset: 0.45 },
      { scale: 1.25 * size, opacity: 0 },
    ],
    { duration: big ? 420 : 280, easing: "ease-out", fill: "forwards" },
  );
  flash.onfinish = () => star.remove();
}

/** Knocked back, away from the blow, then it wobbles upright. */
function knock(img: HTMLImageElement, side: number): void {
  for (const a of img.getAnimations()) a.cancel();
  img.animate(
    [
      { translate: "0 0", rotate: "0deg", scale: "1 1" },
      { translate: `${side * 26}px 4px`, rotate: `${side * 24}deg`, scale: "0.78 1.12", offset: 0.16 },
      { translate: `${side * -9}px 0`, rotate: `${side * -11}deg`, scale: "1.1 0.92", offset: 0.45 },
      { translate: `${side * 4}px 0`, rotate: `${side * 5}deg`, scale: "0.97 1.03", offset: 0.72 },
      { translate: "0 0", rotate: "0deg", scale: "1 1" },
    ],
    { duration: 520, easing: "ease-out" },
  );
}

/** Flattened by its landing, more or less. */
function squash(img: HTMLImageElement, speed: number): void {
  const k = Math.min(0.35, speed / 5000);
  img.animate(
    [
      { scale: `${1 + k} ${1 - k}` },
      { scale: `${1 - k * 0.35} ${1 + k * 0.4}`, offset: 0.5 },
      { scale: "1 1" },
    ],
    { duration: 300, easing: "ease-out" },
  );
}

type Held = {
  id: number;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  moved: boolean;
  /** The last moments of the gesture. */
  trail: { x: number; y: number; t: number }[];
};

/**
 * The dancing characters, standing on the bottom edge. A tap hits one (`onHit`; five quick ones send it flying).
 * Dragged, it dangles from the hand; let go, it flies on, bounces off the sides and falls back on its feet. Returns
 * what sends them all away.
 */
export function gather(
  root: HTMLElement,
  images: HTMLImageElement[],
  { onHit, onEmpty }: { onHit: (voice: number, out: boolean) => void; onEmpty: () => void },
): () => void {
  const here = new Set<HTMLElement>();
  let touched = performance.now();
  let top = 1;

  const leave = (el: HTMLElement) => {
    if (!here.delete(el)) return;
    el.style.pointerEvents = "none";
    const away = el.animate([{ translate: "0 0" }, { translate: "0 110vh" }], {
      duration: 600,
      easing: "cubic-bezier(0.5, -0.3, 0.9, 0.5)",
      fill: "forwards",
    });
    away.onfinish = () => {
      el.remove();
      if (here.size === 0) onEmpty();
    };
  };

  images.forEach((img, i) => {
    const el = document.createElement("div");
    el.className = styles.character as string;
    el.style.left = `${((i + 0.5) / images.length) * 100}%`;
    img.draggable = false;
    el.append(img);
    root.append(el);
    here.add(el);
    el.animate(
      [
        { translate: "0 110%", rotate: i % 2 ? "14deg" : "-14deg" },
        { translate: "0 0", rotate: "0deg" },
      ],
      { duration: 700, delay: i * 130, easing: SNAP, fill: "backwards" },
    );

    let body: Body = { x: 0, y: 0, angle: 0, vx: 0, vy: 0, spin: 0 };
    let held: Held | null = null;
    let hits = 0;
    let lastHit = 0;
    let side = 1;
    let raf = 0;
    let last = 0;
    const place = () => {
      el.style.transform = `translate(-50%, 0) translate(${body.x.toFixed(1)}px, ${body.y.toFixed(1)}px) rotate(${body.angle.toFixed(2)}deg)`;
    };
    place();

    /** The speed of the gesture over its last moments, in px/s. */
    const speed = (h: Held) => {
      const now = performance.now();
      h.trail = h.trail.filter((p) => now - p.t < THROW_MS);
      const [a, b] = [h.trail[0], h.trail.at(-1)];
      if (!a || !b || b.t - a.t < 8) return { vx: 0, vy: 0 };
      return { vx: ((b.x - a.x) * 1000) / (b.t - a.t), vy: ((b.y - a.y) * 1000) / (b.t - a.t) };
    };
    const step = (now: number) => {
      const dt = Math.min(32, Math.max(1, now - last)) / 1000;
      last = now;
      if (held?.moved) {
        body = dangle(body, speed(held).vx, dt);
      } else {
        const home = ((i + 0.5) / images.length) * innerWidth;
        const half = el.offsetWidth / 2;
        const next = fall(body, [half - home, innerWidth - half - home], dt);
        body = next.body;
        if (next.hit > 0) squash(img, next.hit);
        if (next.still) {
          raf = 0;
          place();
          return;
        }
      }
      place();
      raf = el.isConnected ? requestAnimationFrame(step) : 0;
    };
    const move = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(step);
    };

    const hit = (e: PointerEvent) => {
      const now = performance.now();
      hits = now - lastHit < COMBO_MS ? hits + 1 : 1;
      lastHit = now;
      const r = img.getBoundingClientRect();
      const off = r.left + r.width / 2 - e.clientX;
      // Away from the blow; in the middle, one side then the other.
      side = Math.abs(off) > r.width * 0.12 ? Math.sign(off) : -side;
      const out = hits >= KO_HITS;
      impact(root, e.clientX, e.clientY, out);
      onHit(i, out);
      if (out) {
        // Over the top of the screen, spinning.
        hits = 0;
        body = { ...body, vx: side * 220, vy: -speedFor(innerHeight + body.y + 60), spin: side * 900 };
        move();
      } else if (body.y < 0) {
        // Caught in the air: it goes up again.
        body = { ...body, vx: side * 320, vy: -speedFor(220), spin: side * 420 };
        move();
      } else knock(img, side);
    };

    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || held) return;
      e.preventDefault();
      touched = performance.now();
      const { x, y } = body;
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, fromX: x, fromY: y, moved: false, trail: [] };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", (e) => {
      if (held?.id !== e.pointerId) return;
      const dx = e.clientX - held.x;
      const dy = e.clientY - held.y;
      if (!held.moved) {
        if (Math.hypot(dx, dy) < SLOP_PX) return;
        held.moved = true;
        // Caught in the air, it comes to the hand from where it is now.
        held.fromX = body.x;
        held.fromY = body.y;
        held.x = e.clientX;
        held.y = e.clientY;
        // In front of the others from now on.
        top += 1;
        el.style.zIndex = String(top);
        el.dataset.held = "";
        move();
        return;
      }
      held.trail.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      // The floor holds.
      body = { ...body, x: held.fromX + dx, y: Math.min(0, held.fromY + dy) };
    });
    const release = (e: PointerEvent) => {
      if (held?.id !== e.pointerId) return;
      const h = held;
      held = null;
      touched = performance.now();
      if (!h.moved) {
        if (e.type === "pointerup") hit(e);
        return;
      }
      delete el.dataset.held;
      const hand = speed(h);
      // Same direction, less speed.
      const slow = Math.min(THROW, MAX_THROW / Math.max(1, Math.hypot(hand.vx, hand.vy)));
      const vx = hand.vx * slow;
      const vy = hand.vy * slow;
      body = { ...body, vx, vy, spin: body.spin + vx * 0.25 };
      move();
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
  });

  if (images.length === 0) {
    onEmpty();
    return () => {};
  }
  const idle = setInterval(() => {
    if (here.size === 0 || !root.isConnected) clearInterval(idle);
    else if (performance.now() - touched >= IDLE_MS) for (const el of here) leave(el);
  }, 1000);
  return () => {
    clearInterval(idle);
    for (const el of here) leave(el);
  };
}
