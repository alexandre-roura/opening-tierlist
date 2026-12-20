import styles from "./party.module.css";

/** Without being touched, the characters go back down after this long. One put somewhere stays there. */
const IDLE_MS = 30_000;
/** Further than this, the press is a drag and not a tap. */
const SLOP_PX = 6;
/** This many hits in a row send it flying. */
const KO_HITS = 5;
const COMBO_MS = 900;
const SVG = "http://www.w3.org/2000/svg";
const SNAP = "cubic-bezier(0.3, 1.5, 0.5, 1)";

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

/** Sent flying over the top, spinning; it falls back where it was and squashes on landing. */
function launch(img: HTMLImageElement, side: number): Animation {
  for (const a of img.getAnimations()) a.cancel();
  const up = -(img.getBoundingClientRect().bottom + 60);
  return img.animate(
    [
      { translate: "0 0", rotate: "0deg", scale: "1 1" },
      { translate: `${side * 90}px ${up}px`, rotate: `${side * 900}deg`, scale: "1 1", offset: 0.42 },
      { translate: `0 ${up}px`, rotate: `${side * 1080}deg`, scale: "1 1", offset: 0.6, easing: "ease-in" },
      { translate: "0 0", rotate: `${side * 1080}deg`, scale: "1.25 0.7", offset: 0.84 },
      { translate: "0 -14px", rotate: `${side * 1080}deg`, scale: "0.95 1.08", offset: 0.92 },
      { translate: "0 0", rotate: `${side * 1080}deg`, scale: "1 1" },
    ],
    { duration: 1700 },
  );
}

type Held = { id: number; x: number; y: number; fromX: number; fromY: number; moved: boolean };

/**
 * The dancing characters, standing on the bottom edge. A tap hits one (five quick ones send it flying, and it falls
 * back into place); dragged, it stays where it is put, and goes for good past an edge. Returns what sends them away.
 */
export function gather(root: HTMLElement, images: HTMLImageElement[], onEmpty: () => void): () => void {
  const here = new Set<HTMLElement>();
  let touched = performance.now();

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

    let x = 0;
    let y = 0;
    let held: Held | null = null;
    let hits = 0;
    let lastHit = 0;
    let side = 1;
    let lean = 0;
    let goal = 0;
    let raf = 0;
    const place = () => {
      el.style.transform = `translate(-50%, 0) translate(${x}px, ${y}px) rotate(${lean.toFixed(2)}deg)`;
    };
    place();
    // Held, it leans with the gesture; let go, it straightens up.
    const swing = () => {
      lean += (goal - lean) * 0.18;
      goal *= 0.86;
      place();
      raf = held?.moved || Math.abs(lean) > 0.1 ? requestAnimationFrame(swing) : 0;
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
      if (!out) {
        knock(img, side);
        return;
      }
      hits = 0;
      el.style.pointerEvents = "none";
      launch(img, side).onfinish = () => {
        if (here.has(el)) el.style.pointerEvents = "";
      };
    };

    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || held) return;
      e.preventDefault();
      touched = performance.now();
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, fromX: x, fromY: y, moved: false };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", (e) => {
      if (held?.id !== e.pointerId) return;
      const dx = e.clientX - held.x;
      const dy = e.clientY - held.y;
      if (!held.moved) {
        if (Math.hypot(dx, dy) < SLOP_PX) return;
        held.moved = true;
        // In front of the others from now on.
        top += 1;
        el.style.zIndex = String(top);
        el.dataset.held = "";
        if (!raf) raf = requestAnimationFrame(swing);
      }
      goal = Math.max(-28, Math.min(28, goal + (held.fromX + dx - x) * 0.9));
      x = held.fromX + dx;
      y = held.fromY + dy;
      place();
    });
    const release = (e: PointerEvent) => {
      if (held?.id !== e.pointerId) return;
      const { moved } = held;
      held = null;
      touched = performance.now();
      if (!moved) {
        if (e.type === "pointerup") hit(e);
        return;
      }
      delete el.dataset.held;
      el.dataset.placed = "";
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (cx < 0 || cx > innerWidth || cy < 0 || cy > innerHeight) {
        leave(el);
        return;
      }
      img.animate([{ scale: "1.14 0.84" }, { scale: "0.95 1.07", offset: 0.45 }, { scale: "1 1" }], {
        duration: 340,
        easing: "ease-out",
      });
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
  });

  if (images.length === 0) {
    onEmpty();
    return () => {};
  }
  let top = 1;
  const idle = setInterval(() => {
    if (here.size === 0 || !root.isConnected) clearInterval(idle);
    else if (performance.now() - touched >= IDLE_MS)
      for (const el of here) if (el.dataset.placed === undefined) leave(el);
  }, 1000);
  return () => {
    clearInterval(idle);
    for (const el of here) leave(el);
  };
}
