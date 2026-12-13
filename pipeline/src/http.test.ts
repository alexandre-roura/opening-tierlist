import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Http, HttpError, RateLimiter } from "./http.ts";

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
  async function setup(responses: Array<() => Response | Promise<Response>>) {
    const dir = await mkdtemp(join(tmpdir(), "http-"));
    const calls: string[] = [];
    const clock = fakeClock();
    const http = new Http({
      cacheDir: dir,
      clock,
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
});
