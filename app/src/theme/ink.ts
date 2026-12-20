const STEP = 5;
const FRAMES = 34;
const DROPS = 9;
const DROP_POINTS = 14;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Smooth noise over the plane, between -0.5 and 0.5: the same point always gives the same value. */
function paperGrain(seed: number) {
  const at = (i: number, j: number) => {
    let n = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + seed) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x: number, y: number) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = (x - i) ** 2 * (3 - 2 * (x - i));
    const v = (y - j) ** 2 * (3 - 2 * (y - j));
    const top = at(i, j) * (1 - u) + at(i + 1, j) * u;
    const bottom = at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u;
    return top * (1 - v) + bottom * v - 0.5;
  };
  return { at, noise };
}

/**
 * A blot of ink spreading from (x, y) until it covers a w × h window: one closed path per frame, all made of the same
 * points so that the browser can blend them. The front crosses a fixed grain, so it runs ahead in uneven fingers and
 * never draws back; a few drops land before it and are swallowed.
 */
export function inkBlot(x: number, y: number, w: number, h: number, seed: number): string[] {
  const { at, noise } = paperGrain(seed);
  /** How late the ink is at this point (px): broad runs, fingers, then the fibres of the paper. */
  const delay = (px: number, py: number, r: number) =>
    Math.min(1, r / 260) * (noise(px / 230, py / 230) * 330 + noise(px / 80 + 9, py / 80) * 95) +
    Math.min(1, r / 50) * (noise(px / 26, py / 26 + 5) * 20 + noise(px / 8, py / 8) * 4);
  const reach = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));

  // One ray every 5px along the edge of the window, fewer towards the sides it touches.
  const rays: { cos: number; sin: number; times: number[] }[] = [];
  for (let a = 0; a < Math.PI * 2; ) {
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const toSide = cos > 0 ? (w - x) / cos : cos < 0 ? -x / cos : Infinity;
    const toEdge = sin > 0 ? (h - y) / sin : sin < 0 ? -y / sin : Infinity;
    // When the ink gets to each distance along the ray, always later further out.
    const times = [0];
    let last = 0;
    for (let r = STEP; r <= reach + 40; r += STEP) {
      last = Math.max(last + 0.6, r + delay(x + cos * r, y + sin * r, r));
      times.push(last);
    }
    rays.push({ cos, sin, times });
    a += Math.min(0.05, 5 / Math.max(Math.min(toSide, toEdge), 100));
  }
  const end = Math.max(...rays.map((ray) => ray.times.at(-1) ?? 0));

  const towards = Math.atan2(h * 0.62 - y, w * 0.45 - x);
  const drops = Array.from({ length: DROPS }, (_, i) => {
    const a = towards + (at(i, 77) - 0.5) * 1.7;
    const far = 90 + at(i, 78) * reach * 0.5;
    return { x: x + Math.cos(a) * far, y: y + Math.sin(a) * far, size: 3 + at(i, 79) ** 2 * 15, far };
  });

  const point = (px: number, py: number) => `${px.toFixed(1)} ${py.toFixed(1)}`;
  return Array.from({ length: FRAMES + 1 }, (_, frame) => {
    const u = frame / FRAMES;
    const now = end * (1 - (1 - u) ** 2.1) * Math.min(1, u * 5 + 0.25);
    const front = rays.map(({ cos, sin, times }) => {
      let r = 0;
      if (frame === FRAMES) r = reach * 1.6;
      else if (frame > 0) {
        let lo = 0;
        let hi = times.length - 1;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if ((times[mid] as number) <= now) lo = mid;
          else hi = mid;
        }
        const from = times[lo] as number;
        r = (lo + clamp((now - from) / ((times[hi] as number) - from))) * STEP;
      }
      return point(x + cos * r, y + sin * r);
    });
    const splashes = drops.map((drop) => {
      const grown = clamp((now - drop.far * 0.5) / (drop.far * 0.22 + 30));
      const size = drop.size * (1 - (1 - grown) ** 3);
      const edge = Array.from({ length: DROP_POINTS }, (_, k) => {
        const a = (k / DROP_POINTS) * Math.PI * 2;
        const r = size * (1 + noise(drop.x + Math.cos(a) * 1.3, drop.y + Math.sin(a) * 1.3) * 0.5);
        return point(drop.x + Math.cos(a) * r, drop.y + Math.sin(a) * r);
      });
      return `M${edge.join("L")}Z`;
    });
    return `path("M${front.join("L")}Z${splashes.join("")}")`;
  });
}
