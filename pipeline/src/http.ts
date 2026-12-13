import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const USER_AGENT =
  "opening-tierlist-pipeline/0.1 (+https://github.com/alexandre-roura/opening-tierlist)";

type Clock = { now: () => number; sleep: (ms: number) => Promise<void> };
const realClock: Clock = { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

/** Espace les appels pour rester sous `perMinute` requêtes par minute. */
export class RateLimiter {
  private next = 0;
  private readonly gap: number;
  constructor(
    perMinute: number,
    private readonly clock: Clock = realClock,
  ) {
    this.gap = 60_000 / perMinute;
  }
  async wait(): Promise<void> {
    const now = this.clock.now();
    const at = Math.max(now, this.next);
    this.next = at + this.gap;
    if (at > now) await this.clock.sleep(at - now);
  }
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
  ) {
    super(`HTTP ${status} pour ${url}`);
  }
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type HttpOptions = {
  cacheDir: string;
  refresh?: boolean;
  fetch?: FetchLike;
  clock?: Clock;
  retries?: number;
};

/**
 * Client HTTP du pipeline : cache disque par source, limite de débit, reprises sur 429/5xx/réseau.
 * Seules les réponses 2xx sont mises en cache.
 */
export class Http {
  private readonly fetchImpl: FetchLike;
  private readonly clock: Clock;
  private readonly retries: number;
  constructor(private readonly opts: HttpOptions) {
    this.fetchImpl = opts.fetch ?? ((u, i) => fetch(u, i));
    this.clock = opts.clock ?? realClock;
    this.retries = opts.retries ?? 3;
  }

  cachePath(source: string, key: string): string {
    const hash = createHash("sha1").update(key).digest("hex");
    return join(this.opts.cacheDir, source, `${hash}.json`);
  }

  async json<T>(source: string, url: string, limiter: RateLimiter, init: RequestInit = {}): Promise<T> {
    const key = `${init.method ?? "GET"} ${url} ${typeof init.body === "string" ? init.body : ""}`;
    const path = this.cachePath(source, key);
    if (!this.opts.refresh) {
      const hit = await readFile(path, "utf8").catch(() => null);
      if (hit !== null) return JSON.parse(hit) as T;
    }
    const data = await this.fetchWithRetry<T>(url, limiter, init);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(data));
    return data;
  }

  private async fetchWithRetry<T>(url: string, limiter: RateLimiter, init: RequestInit): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      await limiter.wait();
      try {
        const res = await this.fetchImpl(url, {
          ...init,
          headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(init.headers ?? {}) },
        });
        if (res.ok) return (await res.json()) as T;
        lastError = new HttpError(res.status, url);
        if (res.status !== 429 && res.status < 500) throw lastError;
        const retryAfter = Number(res.headers.get("retry-after"));
        await this.clock.sleep(
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : backoff(attempt),
        );
      } catch (err) {
        if (err instanceof HttpError && err.status !== 429 && err.status < 500) throw err;
        lastError = err;
        await this.clock.sleep(backoff(attempt));
      }
    }
    throw lastError;
  }
}

function backoff(attempt: number): number {
  return 1000 * 2 ** attempt;
}
