/** Appends integers of any width, most significant bit first. */
export class BitWriter {
  private bytes: number[] = [];
  private used = 0;

  /** The `width` low bits of `value`, a whole number up to 2^53. */
  push(value: number, width: number): void {
    for (let i = width - 1; i >= 0; i--) {
      if (this.used % 8 === 0) this.bytes.push(0);
      const bit = Math.floor(value / 2 ** i) % 2;
      this.bytes[this.bytes.length - 1] = (this.bytes.at(-1) as number) | (bit << (7 - (this.used % 8)));
      this.used++;
    }
  }
  flag(on: boolean): void {
    this.push(on ? 1 : 0, 1);
  }
  /** A whole number, small ones in few bits: groups of 3 bits, each after a « more to come » bit. */
  uint(value: number): void {
    const groups = [value % 8];
    for (let rest = Math.floor(value / 8); rest > 0; rest = Math.floor(rest / 8)) groups.push(rest % 8);
    groups.reverse().forEach((g, i) => {
      this.push(i < groups.length - 1 ? 8 + g : g, 4);
    });
  }
  text(value: string): void {
    const utf8 = new TextEncoder().encode(value);
    this.uint(utf8.length);
    for (const b of utf8) this.push(b, 8);
  }
  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/** Reads back what a BitWriter wrote; throws past the end. */
export class BitReader {
  private at = 0;
  constructor(private readonly bytes: Uint8Array) {}

  pull(width: number): number {
    if (this.at + width > this.bytes.length * 8) throw new RangeError("past the end");
    let value = 0;
    for (let i = 0; i < width; i++, this.at++) {
      value = value * 2 + (((this.bytes[this.at >> 3] as number) >> (7 - (this.at % 8))) & 1);
    }
    return value;
  }
  flag(): boolean {
    return this.pull(1) === 1;
  }
  uint(): number {
    let value = 0;
    for (;;) {
      const group = this.pull(4);
      value = value * 8 + (group % 8);
      if (group < 8) return value;
    }
  }
  text(): string {
    const utf8 = Uint8Array.from({ length: this.uint() }, () => this.pull(8));
    return new TextDecoder("utf-8", { fatal: true }).decode(utf8);
  }
}

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// --- Bytes in an address -----------------------------------------------------------------------------------

/** Bytes per group of digits, and digits for a last group of 0 to 7 bytes. */
const GROUP = 7;
const DIGITS = [0, 3, 5, 8, 10, 13, 15, 17];

/** How many bytes fit in `digits` digits. */
export const bytesIn = (digits: number): number =>
  Math.floor(digits / 17) * GROUP + DIGITS.findLastIndex((d) => d <= digits % 17);

/** Digits only: a QR code packs them almost as tightly as raw bytes (3 digits in 10 bits). */
export function toDigits(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += GROUP) {
    const group = bytes.subarray(i, i + GROUP);
    const value = group.reduce((n, b) => n * 256n + BigInt(b), 0n);
    out += value.toString().padStart(DIGITS[group.length] as number, "0");
  }
  return out;
}

/** Shorter than the digits: for a link. */
export function toBase64Url(bytes: Uint8Array): string {
  const binary = Array.from(bytes, (b) => String.fromCharCode(b)).join("");
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** The bytes behind either writing (a version byte below 208 keeps base64url from being all digits); null: neither. */
export function fromAddress(text: string): Uint8Array | null {
  if (/^\d+$/.test(text)) {
    const bytes: number[] = [];
    for (let i = 0; i < text.length; i += 17) {
      const group = text.slice(i, i + 17);
      const size = DIGITS.indexOf(group.length);
      let value = BigInt(group);
      if (size < 1 || value >= 256n ** BigInt(size)) return null;
      const out: number[] = [];
      for (let k = 0; k < size; k++, value /= 256n) out.unshift(Number(value % 256n));
      bytes.push(...out);
    }
    return Uint8Array.from(bytes);
  }
  if (!/^[\w-]+$/.test(text) || text.length % 4 === 1) return null;
  return Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
}
