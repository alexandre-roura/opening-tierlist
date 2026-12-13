import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { graphqlError, Http, HttpError, RateLimiter } from "./http.ts";

function fakeClock() {
  let t = 0;
  const sleeps: number[] = [];
  return {
    sleeps,
    now: () => t,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      t += ms;
    },
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("RateLimiter", () => {
  it("spaces calls by 60s / perMinute", async () => {
    const clock = fakeClock();
    const lim = new RateLimiter(60, clock);
    await lim.wait();
    await lim.wait();
    await lim.wait();
    expect(clock.sleeps).toEqual([1000, 1000]);
  });
});

describe("Http", () => {
  async function setup(
    responses: Array<() => Response | Promise<Response>>,
    extra: { maxAge?: Record<string, number>; refresh?: boolean | string[] } = {},
  ) {
    const dir = await mkdtemp(join(tmpdir(), "http-"));
    const calls: string[] = [];
    const clock = fakeClock();
    const http = new Http({
      cacheDir: dir,
      clock,
      ...extra,
      fetch: async (url) => {
        calls.push(url);
        const next = responses.shift();
        if (!next) throw new Error("no more responses");
        return next();
      },
    });
    return { http, calls, clock, lim: new RateLimiter(6000, clock) };
  }

  it("hits the network once, then reads the disk cache", async () => {
    const { http, calls, lim } = await setup([() => json({ a: 1 })]);
    expect(await http.json("s", "https://x/1", lim)).toEqual({ a: 1 });
    expect(await http.json("s", "https://x/1", lim)).toEqual({ a: 1 });
    expect(calls).toHaveLength(1);
  });

  it("retries after 503 and network errors", async () => {
    const { http, calls } = await setup([
      () => json({}, 503),
      () => {
        throw new TypeError("fetch failed");
      },
      () => json({ ok: true }),
    ]);
    expect(await http.json("s", "https://x/2", new RateLimiter(6000, fakeClock()))).toEqual({ ok: true });
    expect(calls).toHaveLength(3);
  });

  it("honours Retry-After on 429", async () => {
    const { http, clock, lim } = await setup([
      () => new Response("", { status: 429, headers: { "retry-after": "7" } }),
      () => json({ ok: 1 }),
    ]);
    await http.json("s", "https://x/3", lim);
    expect(clock.sleeps).toContain(7000);
  });

  it("does not retry a 404 and does not cache it", async () => {
    const { http, calls, lim } = await setup([() => json({}, 404), () => json({ late: 1 })]);
    await expect(http.json("s", "https://x/4", lim)).rejects.toBeInstanceOf(HttpError);
    expect(calls).toHaveLength(1);
    expect(await http.json("s", "https://x/4", lim)).toEqual({ late: 1 });
  });

  it("gives up after the retries", async () => {
    const { http, calls, lim } = await setup(Array.from({ length: 4 }, () => () => json({}, 502)));
    await expect(http.json("s", "https://x/5", lim)).rejects.toBeInstanceOf(HttpError);
    expect(calls).toHaveLength(4);
  });

  it("caps Retry-After at two minutes", async () => {
    const { http, clock, lim } = await setup([
      () => new Response("", { status: 429, headers: { "retry-after": "3600" } }),
      () => json({ ok: 1 }),
    ]);
    await http.json("s", "https://x/6", lim);
    expect(clock.sleeps).toContain(120_000);
    expect(clock.sleeps).not.toContain(3_600_000);
  });

  it("never caches a GraphQL error answered with 200", async () => {
    const { http, calls, lim } = await setup([
      () => json({ errors: [{ message: "boom" }], data: null }),
      () => json({ data: { ok: 1 } }),
    ]);
    await expect(http.json("g", "https://x/gql", lim)).rejects.toThrow(/boom/);
    expect(await http.json("g", "https://x/gql", lim)).toEqual({ data: { ok: 1 } });
    expect(calls).toHaveLength(2);
  });

  it("refetches an expired source only", async () => {
    const { http, calls, clock, lim } = await setup(
      [() => json({ v: 1 }), () => json({ w: 1 }), () => json({ v: 2 })],
      { maxAge: { mal: 1000 } },
    );
    await http.json("mal", "https://x/mal", lim);
    await http.json("anilist", "https://x/al", lim);
    clock.now = () => Date.now() + 10_000;
    expect(await http.json("mal", "https://x/mal", lim)).toEqual({ v: 2 });
    expect(await http.json("anilist", "https://x/al", lim)).toEqual({ w: 1 });
    expect(calls).toHaveLength(3);
  });

  it("refreshes only the listed sources", async () => {
    const dir = await mkdtemp(join(tmpdir(), "http-"));
    const answers = [json({ a: 1 }), json({ b: 1 }), json({ a: 2 })];
    const fetch = async () => answers.shift() as Response;
    const lim = new RateLimiter(6000, fakeClock());
    const first = new Http({ cacheDir: dir, clock: fakeClock(), fetch });
    await first.json("mal", "https://x/a", lim);
    await first.json("anilist", "https://x/b", lim);
    const second = new Http({ cacheDir: dir, clock: fakeClock(), fetch, refresh: ["mal"] });
    expect(await second.json("mal", "https://x/a", lim)).toEqual({ a: 2 });
    expect(await second.json("anilist", "https://x/b", lim)).toEqual({ b: 1 });
  });

  it("treats a truncated cache file as a miss", async () => {
    const { http, calls, lim } = await setup([() => json({ a: 1 })]);
    const path = http.cachePath("s", "GET https://x/7 ");
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, "{tronqu");
    expect(await http.json("s", "https://x/7", lim)).toEqual({ a: 1 });
    expect(calls).toHaveLength(1);
  });
});

describe("graphqlError", () => {
  it("spots errors and null data only", () => {
    expect(graphqlError({ errors: [{ message: "x" }] })).toBe("x");
    expect(graphqlError({ data: null })).toBe("data nul");
    expect(graphqlError({ data: {} })).toBeNull();
    expect(graphqlError([1, 2])).toBeNull();
    expect(graphqlError({ anime: [] })).toBeNull();
  });
});
