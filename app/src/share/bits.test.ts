import { describe, expect, it } from "vitest";
import { BitReader, BitWriter, bytesIn, crc32, fromAddress, toBase64Url, toDigits } from "./bits";

const bytes = (n: number, seed = 1) => Uint8Array.from({ length: n }, (_, i) => (i * 97 + seed * 41) % 256);

describe("bits", () => {
  it("numbers of any width and texts come back", () => {
    const w = new BitWriter();
    w.push(5, 3);
    w.push(2 ** 53 - 1, 53);
    for (const n of [0, 7, 8, 63, 64, 1e12]) w.uint(n);
    w.flag(true);
    w.text("É 👨‍👩‍👧");
    const r = new BitReader(w.done());
    expect([r.pull(3), r.pull(53)]).toEqual([5, 2 ** 53 - 1]);
    expect([0, 7, 8, 63, 64, 1e12].map(() => r.uint())).toEqual([0, 7, 8, 63, 64, 1e12]);
    expect(r.flag()).toBe(true);
    expect(r.text()).toBe("É 👨‍👩‍👧");
    expect(() => r.pull(8)).toThrow(RangeError);
  });

  it("crc32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});

describe("in an address", () => {
  it("digits and base64url: any length comes back", () => {
    for (let n = 1; n < 40; n++)
      for (const b of [bytes(n), new Uint8Array(n), new Uint8Array(n).fill(255)]) {
        b[0] = 1;
        expect(toDigits(b)).toMatch(/^\d+$/);
        expect(toBase64Url(b)).toMatch(/^A[\w-]+$/);
        expect(fromAddress(toDigits(b))).toEqual(b);
        expect(fromAddress(toBase64Url(b))).toEqual(b);
        expect(bytesIn(toDigits(b).length)).toBe(n);
        expect(bytesIn(toDigits(b).length - 1)).toBe(n - 1);
      }
  });

  it("anything else is refused", () => {
    for (const text of ["", "é", "a b", "A", "1", "999", "99999999999999999"])
      expect(fromAddress(text)).toBeNull();
  });
});
