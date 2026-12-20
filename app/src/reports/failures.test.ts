import { describe, expect, it } from "vitest";
import { watchFailures } from "./failures";

const V = "https://v.animethemes.moe";
const f = (themeId: string, source: string) => ({ themeId, source, at: 1 });

describe("watchFailures", () => {
  it("confirms a failure once the same server delivers another file", () => {
    const w = watchFailures();
    const bad = f("a", `${V}/a.webm`);
    w.failed(bad, true);
    expect(w.loaded(`${V}/a-NC.webm`)).toEqual(bad);
    // once only
    expect(w.loaded(`${V}/b.webm`)).toBeNull();
  });

  it("waits while only another server answers, then confirms with the next opening", () => {
    const w = watchFailures();
    const bad = f("a", `${V}/a.webm`);
    w.failed(bad, true);
    expect(w.loaded("youtube:abc")).toBeNull();
    expect(w.loaded(`${V}/b.webm`)).toEqual(bad);
  });

  it("a server that fails for one opening after the other is down: nothing", () => {
    const w = watchFailures();
    w.failed(f("a", `${V}/a.webm`), true);
    w.loaded("youtube:abc");
    w.failed(f("b", `${V}/b.webm`), true);
    w.loaded("youtube:def");
    w.failed(f("c", `${V}/c.webm`), true);
    expect(w.loaded(`${V}/c-NC.webm`)).toBeNull();
    // back to normal afterwards
    const bad = f("d", `${V}/d.webm`);
    w.failed(bad, true);
    expect(w.loaded(`${V}/d-NC.webm`)).toEqual(bad);
  });

  it("several sources in a row, on different servers, are a network cut: nothing once it is back", () => {
    const w = watchFailures();
    w.failed(f("a", `${V}/a.webm`), true);
    w.failed(f("a", "youtube:abc"), true);
    w.failed(f("a", "https://a.animethemes.moe/a.ogg"), true);
    expect(w.loaded(`${V}/b.webm`)).toBeNull();
    expect(w.loaded("youtube:abc")).toBeNull();
  });

  it("a timeout or an offline error never counts, and clears what was waiting", () => {
    const w = watchFailures();
    w.failed(f("a", `${V}/a.webm`), false);
    expect(w.loaded(`${V}/a-NC.webm`)).toBeNull();
    w.failed(f("a", `${V}/a.webm`), true);
    w.failed(f("a", `${V}/a-NC.webm`), false);
    expect(w.loaded(`${V}/b.webm`)).toBeNull();
  });
});
