import { getCatalog } from "../db/actions";
import type { Backup } from "../db/backup";
import { bytesIn, fromAddress, toBase64Url, toDigits } from "./bits";
import { type Decoded, decodeBackup, encodeBackup } from "./code";

/** The public app, for a code made at an address no other device can reach. */
const PUBLIC_ORIGIN = "https://alexandre-roura.github.io";
const THIS_DEVICE = /^(localhost|.+\.localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1\])$/;

/** `…/recevoir#` on the address this app is served from: each address has its own tier list. */
export function receiveUrl({ origin, hostname }: Pick<Location, "origin" | "hostname">): string {
  const reachable = THIS_DEVICE.test(hostname) ? PUBLIC_ORIGIN : origin;
  return `${reachable}${import.meta.env.BASE_URL}recevoir#`;
}

/**
 * The densest code shown: version 22, 105 modules a side. Measured with two decoders, blurred at 350 pixels a side:
 * this one is nearly always read by both, version 25 mostly by one only.
 */
export const QR_VERSION = 22;
/** Its capacity at the lowest correction level (L), in bits. */
const QR_BITS = 8048;

/** How many bytes a QR code of that size carries after `url`. */
export function roomAfter(url: string): number {
  // Two segments, text then digits (3 in 10 bits), their headers, and the end mark.
  const bits = QR_BITS - (4 + 16 + 8 * url.length) - (4 + 12) - 4;
  return bytesIn(Math.floor((bits * 3) / 10));
}

/** The addresses to show as QR codes, and the whole tier list as one link. */
export type Sending = { codes: string[]; link: string };

export function addressesOf(backup: Backup, url = receiveUrl(location)): Sending {
  const catalog = getCatalog();
  return {
    codes: encodeBackup(backup, catalog, roomAfter(url)).map((bytes) => url + toDigits(bytes)),
    link: url + toBase64Url(encodeBackup(backup, catalog)[0] as Uint8Array),
  };
}

/** What `hash`, the « # » included, carries. */
export function readAddress(hash: string): Decoded {
  const bytes = fromAddress(hash.slice(1));
  return bytes ? decodeBackup(bytes, getCatalog()) : { error: "unreadable" };
}
