import { followMouse } from "./mouse";

/** One star for this many px². */
const AREA = 3400;
/** Behind a page that plays a video, the sky must cost next to nothing. */
const QUIET_FRAME_MS = 1000 / 15;
const SHOT_MS = 900;

type Star = {
  x: number;
  y: number;
  /** 0 far, 1 near: bigger, brighter, and it follows the mouse more. */
  near: number;
  phase: number;
  speed: number;
};

/** The same sky at every visit. */
export function makeStars(width: number, height: number): Star[] {
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: Math.round((width * height) / AREA) }, () => ({
    near: next(),
    x: next() * width,
    y: next() * height,
    phase: next() * Math.PI * 2,
    speed: 0.5 + next() * 1.3,
  }));
}

/** Around the mouse, the stars shine, and the nearest ones are joined to it: a constellation that follows it. */
const REACH = 170;
const JOINED = 5;

type Options = {
  /** Drawn once, nothing moves. */
  calm: boolean;
  /** Behind a page to read: fewer pictures a second, no shooting star, deaf to the mouse. */
  quiet: boolean;
};

/**
 * Small stars that twinkle, some with four points, and a shooting one now and then, in the canvas's own text colour.
 * Returns what stops them.
 */
export function playStars(canvas: HTMLCanvasElement, { calm, quiet }: Options): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  let width = 0;
  let height = 0;
  let stars: Star[] = [];
  let shot: { x: number; y: number; at: number } | null = null;
  let nextShot = performance.now() + 2500;
  let raf = 0;
  let last = 0;
  const mouse = followMouse();

  const draw = (now: number) => {
    ctx.clearRect(0, 0, width, height);
    // Read each time: the theme may have changed.
    const color = getComputedStyle(canvas).color;
    ctx.fillStyle = color;
    const { x: mx, y: my } = mouse.at;
    const around: { x: number; y: number; d: number }[] = [];
    for (const s of stars) {
      // The nearer, the more it slides: the sky gets its depth from there.
      const slide = 10 + s.near ** 2 * 60;
      const x = s.x - mx * slide;
      const y = s.y - my * slide;
      const d = mouse.point && !quiet ? Math.hypot(x - mouse.point.x, y - mouse.point.y) : REACH;
      const lit = Math.max(0, 1 - d / REACH);
      if (lit > 0 && s.near > 0.25) around.push({ x, y, d });
      const glow = calm ? 0.8 : 0.5 + 0.5 * Math.sin(s.phase + (now / 1000) * s.speed);
      ctx.globalAlpha = Math.min(1, 0.22 + 0.66 * glow * (0.45 + s.near * 0.55) + lit * 0.5);
      ctx.beginPath();
      if (s.near > 0.92) {
        for (let i = 0; i < 8; i += 1) {
          const r = (5 + 6 * glow + 4 * lit) * (i % 2 ? 0.16 : 1);
          ctx.lineTo(x + Math.cos((i * Math.PI) / 4) * r, y + Math.sin((i * Math.PI) / 4) * r);
        }
      } else ctx.arc(x, y, 0.7 + s.near ** 2 * 1.7 + lit * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    if (mouse.point) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      for (const { x, y, d } of around.sort((a, b) => a.d - b.d).slice(0, JOINED)) {
        ctx.globalAlpha = 0.55 * (1 - d / REACH);
        ctx.beginPath();
        ctx.moveTo(mouse.point.x, mouse.point.y);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
    }
    if (calm || quiet) return;
    if (!shot && now > nextShot)
      shot = { x: Math.random() * width * 0.7, y: Math.random() * height * 0.35, at: now };
    if (!shot) return;
    const part = (now - shot.at) / SHOT_MS;
    if (part >= 1) {
      shot = null;
      nextShot = now + 5000 + Math.random() * 6000;
      return;
    }
    const x = shot.x + part * 380;
    const y = shot.y + part * 150;
    const trail = ctx.createLinearGradient(x - 110, y - 43, x, y);
    trail.addColorStop(0, "transparent");
    trail.addColorStop(1, color);
    ctx.globalAlpha = 0.8 * Math.sin(Math.max(0, part) * Math.PI);
    ctx.strokeStyle = trail;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - 110, y - 43);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const resize = () => {
    const ratio = Math.min(2, devicePixelRatio || 1);
    // Without the scrollbar, like the canvas.
    width = document.documentElement.offsetWidth;
    height = innerHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    stars = makeStars(width, height);
    draw(performance.now());
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (quiet && now - last < QUIET_FRAME_MS - 4) return;
    if (!quiet) mouse.step(Math.min(0.05, (now - last) / 1000));
    last = now;
    draw(now);
  };
  resize();
  addEventListener("resize", resize);
  if (!calm) raf = requestAnimationFrame(frame);
  // Nothing redraws a calm sky when the theme changes.
  const themed = new MutationObserver(() => draw(performance.now()));
  if (calm) themed.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => {
    cancelAnimationFrame(raf);
    removeEventListener("resize", resize);
    themed.disconnect();
    mouse.stop();
  };
}
