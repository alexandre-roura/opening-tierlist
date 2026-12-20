/** Fireworks and petals, drawn on two canvases: light over the night, petals in front. */

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  width: number;
  drag: number;
  fall: number;
  color: string;
  /** Breaks into a few smaller ones when it dies. */
  crackles: boolean;
};
type Shape = "peony" | "ring" | "heart" | "star" | "willow" | "crackle";
type Shell = { at: number; x: number; y: number; size: number; shape: Shape };
type Glow = { x: number; y: number; r: number; age: number; color: string };

const COLORS = ["red", "orange", "yellow", "green", "blue", "violet", "pink"];
const RISE_MS = 700;
const VOLLEY: Shape[] = ["peony", "crackle", "ring", "peony"];

/** When each shell leaves (ms), where it bursts (parts of the screen) and what it draws. */
const SHOW: Shell[] = [
  { at: 0, x: 0.5, y: 0.3, size: 1.15, shape: "peony" },
  { at: 700, x: 0.2, y: 0.26, size: 0.9, shape: "ring" },
  { at: 900, x: 0.8, y: 0.26, size: 0.9, shape: "ring" },
  { at: 1800, x: 0.5, y: 0.32, size: 1.2, shape: "heart" },
  { at: 2700, x: 0.14, y: 0.4, size: 0.8, shape: "crackle" },
  { at: 2900, x: 0.36, y: 0.2, size: 0.9, shape: "peony" },
  { at: 3100, x: 0.64, y: 0.2, size: 0.9, shape: "peony" },
  { at: 3300, x: 0.86, y: 0.4, size: 0.8, shape: "crackle" },
  { at: 4400, x: 0.28, y: 0.28, size: 1, shape: "star" },
  { at: 4800, x: 0.72, y: 0.28, size: 1, shape: "star" },
  { at: 5800, x: 0.5, y: 0.22, size: 1.3, shape: "willow" },
  { at: 6700, x: 0.18, y: 0.3, size: 0.9, shape: "peony" },
  { at: 6900, x: 0.82, y: 0.3, size: 0.9, shape: "peony" },
  { at: 7400, x: 0.4, y: 0.36, size: 0.8, shape: "heart" },
  { at: 7600, x: 0.62, y: 0.36, size: 0.8, shape: "heart" },
  // The last volley, from the sides to the middle.
  ...[0.08, 0.92, 0.2, 0.8, 0.32, 0.68, 0.44, 0.56].map((x, i) => ({
    at: 9000 + i * 130,
    x,
    y: 0.38 - (i % 4) * 0.07,
    size: 0.95,
    shape: VOLLEY[i >> 1] as Shape,
  })),
  { at: 10300, x: 0.25, y: 0.2, size: 1.3, shape: "willow" },
  { at: 10300, x: 0.75, y: 0.2, size: 1.3, shape: "willow" },
  { at: 10500, x: 0.5, y: 0.26, size: 1.7, shape: "heart" },
  { at: 10650, x: 0.5, y: 0.26, size: 1.9, shape: "peony" },
];
/** The night lasts until the last sparks are out. */
export const SHOW_MS = 14_500;
const PETALS_AT = 9500;

/** Where the sparks of a shape head for, around its centre, 1 being its full reach. */
function aims(shape: Shape, n: number): [number, number][] {
  const list: [number, number][] = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    if (shape === "heart") {
      const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
      list.push([(16 * Math.sin(a) ** 3) / 17, -y / 17]);
    } else if (shape === "star") {
      // Along the five-pointed outline, from a point to the hollow next to it.
      const at = (i / n) * 10;
      const k = Math.floor(at);
      const corner = (j: number): [number, number] => {
        const r = j % 2 ? 0.42 : 1;
        return [Math.sin((j * Math.PI) / 5) * r, -Math.cos((j * Math.PI) / 5) * r];
      };
      const [p, q] = [corner(k), corner(k + 1)];
      list.push([p[0] + (q[0] - p[0]) * (at - k), p[1] + (q[1] - p[1]) * (at - k)]);
    } else if (shape === "ring") {
      // Tilted, around a small heart of sparks.
      const r = i % 4 === 0 ? 0.35 : 1;
      list.push([Math.cos(a) * r, (Math.sin(a) * 0.55 + Math.cos(a) * 0.25) * r]);
    } else {
      // A ball seen from the front.
      const z = Math.random() * 2 - 1;
      const r = Math.sqrt(1 - z * z) * (0.85 + Math.random() * 0.15);
      const b = Math.random() * Math.PI * 2;
      list.push([Math.cos(b) * r, Math.sin(b) * r]);
    }
  }
  return list;
}

const AMOUNT: Record<Shape, number> = {
  peony: 130,
  ring: 88,
  heart: 84,
  star: 90,
  willow: 110,
  crackle: 80,
};

/** Plays the whole show once; the returned function stops it. */
export function playSky(light: HTMLCanvasElement, front: HTMLCanvasElement): () => void {
  const w = innerWidth;
  const h = innerHeight;
  const ratio = Math.min(1.5, devicePixelRatio || 1);
  const [ctx, over] = [light, front].map((c) => {
    c.width = w * ratio;
    c.height = h * ratio;
    const g = c.getContext("2d");
    g?.scale(ratio, ratio);
    return g;
  });
  if (!ctx || !over) return () => {};
  const root = getComputedStyle(document.documentElement);
  const token = (name: string) => root.getPropertyValue(name).trim();
  const colors = COLORS.map((c) => token(`--spark-${c}`));
  const gold = token("--spark-yellow");
  const white = token("--color-on-media");
  const petal = token("--petal");
  const reach = Math.sqrt(w * h) * 0.2;
  const many = w < 860 ? 0.6 : 1;

  let sparks: Spark[] = [];
  let glows: Glow[] = [];
  const petals = Array.from({ length: Math.round(60 * many) }, () => ({
    x: Math.random() * w * 1.2,
    y: -20 - Math.random() * h * 0.9,
    size: 5 + Math.random() * 6,
    speed: 70 + Math.random() * 70,
    turn: Math.random() * 6,
  }));

  const burst = (s: Shell, i: number) => {
    const [x, y, r] = [s.x * w, s.y * h, reach * s.size];
    const willow = s.shape === "willow";
    const drawn = s.shape === "heart" || s.shape === "star";
    const color = (willow ? gold : colors[s.shape === "heart" ? (i % 2) * 6 : i % 7]) as string;
    const second = colors[(i + 3) % 7] as string;
    const drag = willow ? 1.7 : 2.8;
    glows.push({ x, y, r: r * 1.3, age: 0, color });
    aims(s.shape, Math.round(AMOUNT[s.shape] * many)).forEach(([ax, ay], k) => {
      const even = drawn ? 1 : 0.9 + Math.random() * 0.2;
      sparks.push({
        x,
        y,
        vx: ax * r * drag * even,
        vy: ay * r * drag * even,
        age: 0,
        life: (willow ? 2.6 : 1.5) + Math.random() * (drawn ? 0.2 : 0.6),
        width: willow ? 2 : 3,
        drag,
        fall: willow ? 95 : drawn ? 30 : 60,
        color: (s.shape === "peony" || s.shape === "ring") && k % 4 === 0 ? second : color,
        crackles: s.shape === "crackle",
      });
    });
  };

  const drawShells = (t: number) => {
    SHOW.forEach((s, i) => {
      const p = (t - s.at) / RISE_MS;
      if (p < 0 || done.has(i)) return;
      if (p >= 1) {
        done.add(i);
        burst(s, i);
        return;
      }
      const y = (q: number) => h - (h - s.y * h) * (1 - (1 - Math.max(0, q)) ** 2.4);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = gold;
      ctx.lineWidth = 3 * (1.2 - p * 0.6);
      ctx.beginPath();
      ctx.moveTo(s.x * w, y(p - 0.06));
      ctx.lineTo(s.x * w, y(p));
      ctx.stroke();
    });
  };

  const drawGlows = (dt: number) => {
    glows = glows.filter((g) => {
      g.age += dt;
      const p = g.age / 0.45;
      if (p >= 1) return false;
      const halo = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
      halo.addColorStop(0, g.color);
      halo.addColorStop(1, "transparent");
      ctx.globalAlpha = 0.07 * (1 - p);
      ctx.fillStyle = halo;
      ctx.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
      return true;
    });
  };

  const crackle = (s: Spark): Spark[] =>
    Array.from({ length: 4 }, () => {
      const a = Math.random() * Math.PI * 2;
      const v = 60 + Math.random() * 110;
      return {
        ...s,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        age: 0,
        life: 0.25 + Math.random() * 0.3,
        width: 2,
        color: white,
        crackles: false,
      };
    });

  const drawSparks = (dt: number) => {
    const born: Spark[] = [];
    sparks = sparks.filter((s) => {
      s.age += dt;
      const p = s.age / s.life;
      if (p >= 1) {
        if (s.crackles) born.push(...crackle(s));
        return false;
      }
      const [x, y] = [s.x, s.y];
      const slow = Math.exp(-s.drag * dt);
      s.vx *= slow;
      s.vy = s.vy * slow + s.fall * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      // White hot, then its colour, then it flickers out.
      ctx.strokeStyle = s.age < 0.12 ? white : s.color;
      ctx.globalAlpha = Math.min(1, (1 - p) * 2) * (p > 0.6 ? 0.55 + Math.random() * 0.45 : 1);
      ctx.lineWidth = s.width * (1 - p * 0.5);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
      return true;
    });
    sparks.push(...born);
  };

  const drawPetals = (dt: number) => {
    over.clearRect(0, 0, w, h);
    over.fillStyle = petal;
    for (const p of petals) {
      p.y += p.speed * dt;
      p.x -= p.speed * 0.35 * dt;
      p.turn += dt * 2;
      over.save();
      over.translate(p.x + Math.sin(p.turn) * 14, p.y);
      over.rotate(p.turn * 0.7);
      over.scale(1, 0.35 + Math.abs(Math.sin(p.turn)) * 0.5);
      over.beginPath();
      over.moveTo(0, -p.size);
      over.quadraticCurveTo(p.size, -p.size * 0.2, 0, p.size);
      over.quadraticCurveTo(-p.size, -p.size * 0.2, 0, -p.size);
      over.fill();
      over.restore();
    }
  };

  const start = performance.now();
  let last = start;
  let raf = 0;
  const done = new Set<number>();
  const frame = (now: number) => {
    const t = now - start;
    const dt = Math.min(40, Math.max(0, now - last)) / 1000;
    last = now;
    // What was drawn fades instead of being cleared: the sparks leave trails.
    ctx.globalCompositeOperation = "destination-out";
    ctx.globalAlpha = 1 - 0.87 ** (dt * 60);
    ctx.fillStyle = white;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    drawShells(t);
    drawGlows(dt);
    drawSparks(dt);
    if (t > PETALS_AT) drawPetals(dt);
    if (t < SHOW_MS + 1000) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}
