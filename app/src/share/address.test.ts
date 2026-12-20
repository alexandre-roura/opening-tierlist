import { generate } from "lean-qr";
import { describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import { mergeBackup } from "../domain/merge";
import { Device } from "../domain/merge.device";
import { addressesOf, QR_VERSION, readAddress, receiveUrl, roomAfter } from "./address";

const ids = loadCatalog().themes.map((t) => t.id);
const T0 = Date.UTC(2026, 0, 1);
/** `n` openings ranked over the year, as the app writes them. */
function ranked(n: number) {
  const d = new Device("a");
  ids.slice(0, n).forEach((id, i) => {
    d.put(T0 + i * 12_345_678, id, "SABCD"[i % 5] as string);
  });
  d.b.history = [];
  d.b.journal = d.b.journal?.map((r) => {
    const action = `${r.at.toString(36)}zz`;
    return { ...r, action, id: `${action}-0` };
  });
  return d.b;
}

describe("receiveUrl", () => {
  it("the address of this app when another device can reach it, else the public one", () => {
    const at = (url: string) => receiveUrl(new URL(url));
    const tail = "https://desktop-knv16qc.tailb4162d.ts.net";
    const lan = "http://192.168.1.20:5173";
    const base = import.meta.env.BASE_URL;
    expect(at(`${tail}/opening-tierlist/parametres?mute#x`)).toBe(`${tail}${base}recevoir#`);
    expect(at(lan)).toBe(`${lan}${base}recevoir#`);
    for (const url of [
      "http://localhost:5227",
      "http://127.0.0.1:8787",
      "http://[::1]:80",
      "http://a.localhost",
    ])
      expect(at(url)).toBe(`https://alexandre-roura.github.io${base}recevoir#`);
  });
});

describe("addressesOf", () => {
  const url = "https://desktop-knv16qc.tailb4162d.ts.net/opening-tierlist/recevoir#";

  it("the room announced is the one a QR code of that version has", () => {
    const digits = "7".repeat(Math.floor((roomAfter(url) / 7) * 17));
    expect(generate(url + digits).size).toBe(17 + 4 * QR_VERSION);
    expect(generate(`${url + digits}${"7".repeat(20)}`).size).toBeGreaterThan(17 + 4 * QR_VERSION);
  });

  it("codes no denser than that, that add up to the whole; the link says it all at once", () => {
    for (const [n, count] of [
      [0, 1],
      [50, 1],
      [200, 3],
      [350, 4],
    ] as const) {
      const b = ranked(n);
      const { codes, link } = addressesOf(b, url);
      expect([n, codes.length]).toEqual([n, count]);
      let got = new Device("new").b;
      codes.forEach((code, i) => {
        expect(generate(code).size).toBeLessThanOrEqual(17 + 4 * QR_VERSION);
        const part = readAddress(new URL(code).hash);
        if ("error" in part) throw new Error(part.error);
        expect(part).toMatchObject({ part: i + 1, parts: count });
        got = mergeBackup(got, part.backup).backup;
      });
      const of = (x: typeof b) => [..."SABCD"].map((t) => new Device("x", x).inTier(t));
      expect(of(got)).toEqual(of(b));
      const whole = readAddress(new URL(link).hash);
      if ("error" in whole) throw new Error(whole.error);
      expect(of(whole.backup)).toEqual(of(b));
    }
  });

  it("anything else in the address is unreadable", () => {
    for (const hash of ["", "#", "#bonjour", "#12345678901234567", "#%E9"])
      expect(readAddress(hash)).toEqual({ error: "unreadable" });
  });
});
