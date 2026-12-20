import { reducedMotion } from "../ui/media";
import styles from "./party.module.css";

/** Dancing anime stickers (transparent), loaded from Tenor like the start dialog's GIFs. The first three fit a phone. */
const STICKERS = [
  "https://media.tenor.com/b46GRzAmGeYAAAAm/chika-dance.webp",
  "https://media.tenor.com/KVvbMEs_8a8AAAAm/umaru-party-anime-girl.webp",
  "https://media.tenor.com/6mTiVuQDgacAAAAm/happy-dance.webp",
  "https://media.tenor.com/qXqUKrNuP8MAAAAm/anya-yaya.webp",
  "https://media.tenor.com/34ruH--QN5oAAAAm/shake-bocchi-the-rock.webp",
];
const COLORS = ["red", "orange", "yellow", "green", "blue", "violet", "pink"];
/** How long the stickers dance, then how long everything takes to clear. */
const STAY_MS = 6500;
const CLEAR_MS = 1200;
/** When each rocket leaves; the last ones go together. */
const ROCKETS = [0, 450, 800, 1400, 1750, 2300, 2900, 3300, 3900, 4400, 4500, 4650, 4800];
const RISE_MS = 620;
const SPARKS = 42;
const SPARK_MS = 1300;

type Rocket = { at: number; x: number; y: number; color: string; reach: number; turn: number };

function rockets(w: number, h: number): Rocket[] {
  const root = getComputedStyle(document.documentElement);
  const colors = COLORS.map((c) => root.getPropertyValue(`--spark-${c}`).trim());
  return ROCKETS.map((at, i) => ({
    at,
    // Left, right, middle in turn, so that they spread over the width.
    x: w * ([0.22, 0.76, 0.5, 0.12, 0.88, 0.36, 0.64][i % 7] as number) + (Math.random() - 0.5) * w * 0.08,
    y: h * (0.14 + Math.random() * 0.3),
    color: colors[i % colors.length] as string,
    reach: Math.min(w, h) * (0.17 + Math.random() * 0.1),
    turn: Math.random() * Math.PI,
  }));
}

function drawRocket(ctx: CanvasRenderingContext2D, r: Rocket, t: number, h: number) {
  ctx.fillStyle = r.color;
  ctx.strokeStyle = r.color;
  ctx.lineCap = "round";
  if (t < RISE_MS) {
    const at = (p: number) => h - (h - r.y) * (1 - (1 - p) ** 3);
    const p = t / RISE_MS;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(r.x, at(Math.max(0, p - 0.07)));
    ctx.lineTo(r.x, at(p));
    ctx.stroke();
    return;
  }
  const p = (t - RISE_MS) / SPARK_MS;
  if (p >= 1) return;
  // Fast out of the centre, then they hang, fall a little and go out.
  const out = (q: number) => 1 - (1 - Math.max(0, q)) ** 3;
  for (let i = 0; i < SPARKS; i += 1) {
    const inner = i % 3 === 0;
    const a = r.turn + (i / SPARKS) * Math.PI * 2;
    const reach = r.reach * (inner ? 0.55 : 1);
    const x = (q: number) => r.x + Math.cos(a) * reach * out(q);
    const y = (q: number) => r.y + Math.sin(a) * reach * out(q) + r.reach * 0.45 * q * q;
    ctx.globalAlpha = Math.min(1, (1 - p) * 1.8);
    ctx.lineWidth = (inner ? 3.5 : 5) * (1 - p * 0.6);
    ctx.beginPath();
    const tail = Math.max(0, p - 0.1);
    ctx.moveTo(x(tail), y(tail));
    ctx.lineTo(x(p), y(p));
    ctx.stroke();
  }
}

/** Downloads the stickers ahead, so that they are there when the board is complete. */
export function preloadParty(): HTMLImageElement[] {
  return STICKERS.map((src) => {
    const img = new Image();
    img.alt = "";
    img.src = src;
    return img;
  });
}

/** Small fireworks, and stickers dancing at the bottom. A click or a key ends it. */
export function playParty(images: HTMLImageElement[]): void {
  if (reducedMotion()) return;
  document.querySelector("[data-party]")?.remove();
  const root = document.createElement("div");
  root.className = styles.party as string;
  root.dataset.party = "";
  root.setAttribute("aria-hidden", "true");
  const sky = document.createElement("canvas");
  sky.className = styles.sky as string;
  const crowd = document.createElement("div");
  crowd.className = styles.crowd as string;
  crowd.style.setProperty("--stay", `${STAY_MS}ms`);
  // Not there in time (slow or no network): the others dance without it.
  images
    .filter((img) => img.complete && img.naturalWidth > 0)
    .forEach((img, i) => {
      img.style.setProperty("--n", String(i));
      img.style.setProperty("--lean", i % 2 ? "14deg" : "-14deg");
      crowd.append(img);
    });
  root.append(sky, crowd);
  document.body.append(root);

  const w = innerWidth;
  const h = innerHeight;
  const ratio = Math.min(2, devicePixelRatio || 1);
  sky.width = w * ratio;
  sky.height = h * ratio;
  const ctx = sky.getContext("2d");
  ctx?.scale(ratio, ratio);
  const all = rockets(w, h);
  const start = performance.now();
  const last = (ROCKETS.at(-1) as number) + RISE_MS + SPARK_MS;
  let raf = 0;
  const draw = (now: number) => {
    const t = now - start;
    ctx?.clearRect(0, 0, w, h);
    if (ctx) for (const r of all) if (t >= r.at) drawRocket(ctx, r, t - r.at, h);
    if (t < last) raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);

  const remove = () => {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    removeEventListener("pointerdown", dismiss);
    removeEventListener("keydown", dismiss);
    root.remove();
  };
  const dismiss = () => {
    root.dataset.over = "";
    setTimeout(remove, 350);
  };
  const timer = setTimeout(remove, STAY_MS + CLEAR_MS);
  addEventListener("pointerdown", dismiss);
  addEventListener("keydown", dismiss);
}
