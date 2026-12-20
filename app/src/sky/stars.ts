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

/** Where the mouse is, from -0.5 to 0.5 on each side, followed with a lag. Still at the finger. */
export function followMouse(): { at: { x: number; y: number }; step: () => void; stop: () => void } {
  const goal = { x: 0, y: 0 };
  const at = { x: 0, y: 0 };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    goal.x = e.clientX / innerWidth - 0.5;
    goal.y = e.clientY / innerHeight - 0.5;
  };
  addEventListener("pointermove", onMove);
  return {
    at,
    step: () => {
      at.x += (goal.x - at.x) * 0.04;
      at.y += (goal.y - at.y) * 0.04;
    },
    stop: () => removeEventListener("pointermove", onMove),
  };
}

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
    for (const s of stars) {
      const glow = calm ? 0.8 : 0.5 + 0.5 * Math.sin(s.phase + (now / 1000) * s.speed);
      const x = s.x - mx * s.near * 22;
      const y = s.y - my * s.near * 22;
      ctx.globalAlpha = 0.22 + 0.66 * glow * (0.45 + s.near * 0.55);
      ctx.beginPath();
      if (s.near > 0.92) {
        for (let i = 0; i < 8; i += 1) {
          const r = (5 + 6 * glow) * (i % 2 ? 0.16 : 1);
          ctx.lineTo(x + Math.cos((i * Math.PI) / 4) * r, y + Math.sin((i * Math.PI) / 4) * r);
        }
      } else ctx.arc(x, y, 0.7 + s.near ** 2 * 1.7, 0, Math.PI * 2);
      ctx.fill();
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
    width = innerWidth;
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
    last = now;
    if (!quiet) mouse.step();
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
