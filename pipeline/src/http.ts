import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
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
  /** true : tout refaire ; liste : refaire seulement ces sources (ex. ["mal"]). */
  refresh?: boolean | readonly string[];
  /** Durée de vie du cache par source, en ms (absente : le cache ne périme pas). */
  maxAge?: Readonly<Record<string, number>>;
  /** Délai maximal d'une requête, en ms (30 s par défaut). */
  timeoutMs?: number;
  fetch?: FetchLike;
  clock?: Clock;
  retries?: number;
};

/** Plafond d'attente demandé par un en-tête Retry-After (au-delà, on attend 2 min puis on réessaie). */
const MAX_RETRY_AFTER_MS = 120_000;

/** Une réponse 200 qui est en fait une erreur GraphQL (`errors`, ou `data` nul) : jamais mise en cache. */
export function graphqlError(data: unknown): string | null {
  if (data === null || typeof data !== "object" || Array.isArray(data)) return null;
  const d = data as { errors?: Array<{ message?: string }>; data?: unknown };
  if (Array.isArray(d.errors) && d.errors.length > 0) return d.errors.map((e) => e.message ?? "?").join("; ");
  if ("data" in d && d.data === null) return "data nul";
  return null;
}

/**
 * Client HTTP du pipeline : cache disque par source (avec durée de vie optionnelle), limite de débit,
 * reprises sur 429/5xx/réseau. Seules les réponses 2xx valides sont mises en cache.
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

  private refreshes(source: string): boolean {
    const r = this.opts.refresh;
    return r === true || (Array.isArray(r) && r.includes(source));
  }

  /** Entrée de cache encore valable, ou null (absente, périmée, ou illisible après une coupure). */
  private async readCache<T>(source: string, path: string): Promise<T | null> {
    if (this.refreshes(source)) return null;
    const maxAge = this.opts.maxAge?.[source];
    if (maxAge !== undefined) {
      const st = await stat(path).catch(() => null);
      if (!st || this.clock.now() - st.mtimeMs > maxAge) return null;
    }
    const hit = await readFile(path, "utf8").catch(() => null);
    if (hit === null) return null;
    try {
      return JSON.parse(hit) as T;
    } catch {
      return null;
    }
  }

  async json<T>(
    source: string,
    url: string,
    limiter: RateLimiter,
    init: RequestInit = {},
    check: (data: T) => string | null = graphqlError,
  ): Promise<T> {
    const key = `${init.method ?? "GET"} ${url} ${typeof init.body === "string" ? init.body : ""}`;
    const path = this.cachePath(source, key);
    const hit = await this.readCache<T>(source, path);
    if (hit !== null && check(hit) === null) return hit;
    const data = await this.fresh<T>(url, limiter, init);
    const problem = check(data);
    if (problem !== null) throw new Error(`${source} : réponse invalide pour ${url} (${problem})`);
    await mkdir(dirname(path), { recursive: true });
    // Fichier temporaire puis renommage : un arrêt pendant l'écriture ne laisse pas un cache tronqué.
    const tmp = `${path}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(data));
    await rename(tmp, path);
    return data;
  }

  /** Requête sans cache (avec limite de débit et reprises), pour les vérifications de disponibilité. */
  fresh<T>(url: string, limiter: RateLimiter, init: RequestInit = {}): Promise<T> {
    return this.fetchWithRetry<T>(url, limiter, init);
  }

  private async fetchWithRetry<T>(url: string, limiter: RateLimiter, init: RequestInit): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      await limiter.wait();
      try {
        const res = await this.fetchImpl(url, {
          signal: AbortSignal.timeout(this.opts.timeoutMs ?? 30_000),
          ...init,
          headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(init.headers ?? {}) },
        });
        if (res.ok) return (await res.json()) as T;
        lastError = new HttpError(res.status, url);
        if (res.status !== 429 && res.status < 500) throw lastError;
        const retryAfter = Number(res.headers.get("retry-after"));
        await this.clock.sleep(
          Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(retryAfter * 1000, MAX_RETRY_AFTER_MS)
            : backoff(attempt),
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
