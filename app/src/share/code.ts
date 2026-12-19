import { generateNKeysBetween } from "fractional-indexing";
import { resolveId } from "../catalog/catalog";
import type { Theme } from "../catalog/types";
import { snapshotOf } from "../db/actions";
import { type Backup, parseBackup } from "../db/backup";
import type { Placement } from "../db/db";
import {
  byDate,
  isThemeRow,
  type JournalRow,
  type Spot,
  standingRows,
  type ThemeRow,
  type TierRow,
} from "../domain/journal";
import { lastPlaces } from "../domain/merge";
import { byOrder } from "../domain/order";
import { SKIP_COOLDOWN } from "../domain/queue";
import { DEFAULT_TIERS, MAX_TIERS, TIER_COLORS, type TierColor, type TierDef } from "../domain/tiers";
import { BitReader, BitWriter, crc32 } from "./bits";

/**
 * A tier list in as few bytes as a QR code asks for. First byte: the version of the format; last four: a CRC-32 of the
 * rest, in every version. In between, what `mergeBackup` needs, so that merging the code or the whole backup gives the
 * same tier list: tiers, openings in order, skipped ones, and of the journal only the rows that can still decide
 * something. Scores, highlights and settings stay where they are.
 */
const VERSION = 1;

type Catalog = { byId: ReadonlyMap<string, Theme>; aliases: Record<string, string> };

export type Decoded =
  /** `part` (from 1) of `parts`: each one merges on its own, in any number. */
  | { backup: Backup; part: number; parts: number }
  /** « unreadable »: cut or mistyped. « version »: made by an app whose format or catalog is not this one's. */
  | { error: "unreadable" | "version" };

/** All a code says of one opening. */
type Entry = {
  themeId: string;
  placement?: Placement;
  /** Skipped: how many openings were ranked since. */
  since?: number;
  rows: ThemeRow[];
};
type Digest = { tiers: TierDef[]; tierRows: TierRow[]; entries: Entry[] };

// --- What to send ------------------------------------------------------------------------------------------

/**
 * An undone action goes with its undo, since the other device may have received the action before; but only if it came
 * after the last one that holds, which wins over it anyway.
 */
function digestOf(b: Backup): Digest {
  const journal = b.journal ?? [];
  const standing = standingRows(journal);
  const places = lastPlaces(standing);
  const skips = new Map(
    standing.filter(isThemeRow).flatMap((r) => (r.kind === "skip" ? [[r.themeId, r] as const] : [])),
  );
  const undos = new Map<string, JournalRow[]>();
  for (const r of journal)
    if (r.undoes !== undefined) undos.set(r.undoes, [...(undos.get(r.undoes) ?? []), r]);

  const tierRows = new Map<string, TierRow>();
  for (const r of standing) if (!isThemeRow(r)) tierRows.set(r.tier.id, r);
  const sentTierRows = [...tierRows.values()];
  /** Tier deletions undone: their two tier rows are enough to cancel the rows of every opening they moved. */
  const tierActions = new Set<string>();
  for (const r of journal) {
    const undo = undos.get(r.action)?.find((u) => !isThemeRow(u)) as TierRow | undefined;
    if (isThemeRow(r) || !undo) continue;
    tierActions.add(r.action);
    sentTierRows.push(r, undo);
  }

  const entries = new Map<string, Entry>();
  const entry = (themeId: string): Entry => {
    const known = entries.get(themeId) ?? { themeId, rows: [] };
    entries.set(themeId, known);
    return known;
  };
  const tiers = [...b.tiers].sort(byOrder);
  for (const t of tiers)
    for (const p of b.placements.filter((p) => p.tier === t.id).sort(byOrder)) entry(p.themeId).placement = p;
  for (const s of b.skipped) {
    const e = entry(s.themeId);
    if (e.placement) continue;
    // Rested enough is rested enough, however long ago.
    e.since = Math.max(0, Math.min(SKIP_COOLDOWN, b.placements.length - s.atRanked));
    const row = skips.get(s.themeId);
    if (row) e.rows.push(row);
  }
  for (const [themeId, row] of places) entry(themeId).rows.unshift(row);
  for (const r of journal.filter(isThemeRow).sort(byDate)) {
    const undo = undos.get(r.action)?.find((u) => isThemeRow(u) && u.themeId === r.themeId) as
      | ThemeRow
      | undefined;
    if (!undo || tierActions.has(r.action)) continue;
    const beaten = r.kind === "skip" && !places.has(r.themeId) ? skips.get(r.themeId) : places.get(r.themeId);
    if (!beaten || byDate(r, beaten) > 0) entry(r.themeId).rows.push(r, undo);
  }
  return { tiers, tierRows: sentTierRows, entries: [...entries.values()] };
}

// --- Openings: a hash of the id ----------------------------------------------------------------------------

const HASH_BITS = 24;

/** FNV-1a folded to 24 bits. An id never changes, when its place in the catalog does. 0 is kept for « in full ». */
function hashOf(id: string): number {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(id)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return ((h >>> HASH_BITS) ^ (h & 0xffffff)) >>> 0;
}

/** The opening behind each hash, former ids included; null when several share it. */
type Hashes = ReadonlyMap<number, string | null>;
function hashesOf({ byId, aliases }: Catalog): Hashes {
  const out = new Map<number, string | null>([[0, null]]);
  for (const id of new Set([...byId.keys(), ...Object.keys(aliases)])) {
    const h = hashOf(id);
    out.set(h, out.has(h) ? null : id);
  }
  return out;
}

// --- Both ways ---------------------------------------------------------------------------------------------

const KINDS = ["rank", "move", "skip", "tier-delete", "undo", "align"] as const satisfies ThemeRow["kind"][];
const DATE_BITS = 53;

/** Action ids. DATED: the action's date and 2 characters. LEGACY: 3 random numbers (a few early journals). */
const DATED = /^[0-9a-z]{8}([0-9a-z]{2})$/;
const LEGACY = /^([0-9a-z]{7})([0-9a-z]{7})([0-9a-z]{7})$/;
const base36 = (n: number, length: number) => n.toString(36).padStart(length, "0");
const isDated = (action: string, at: number) => DATED.test(action) && action.startsWith(base36(at, 8));
const asLegacy = (action: string) => {
  const parts = LEGACY.exec(action)
    ?.slice(1)
    .map((p) => Number.parseInt(p, 36));
  return parts?.every((n) => n < 2 ** 32) ? parts : null;
};
const ADDED_TIER = /^t-(0|[1-9]\d{0,9})-(0|[1-9]\d{0,9})$/;
const isSeed = (t: TierDef) =>
  DEFAULT_TIERS.findIndex((d) => d.id === t.id && d.label === t.label && d.color === t.color);

/** How an opening is written: « PLAIN » is one just ranked, « BARE » one placed before the journal. */
const PLAIN = 0;
const BARE = 1;
const FULL = 2;
/** A placement's date. */
const UNDATED = 0;
const AS_ROW = 1;
const OWN_DATE = 2;

type Part = { part: number; parts: number; time: number };

/** `dateBits`: the width of every date, as the time since `time`. Resolves to the bytes and the width that was needed. */
function write(d: Digest, { part, parts, time }: Part, hashes: Hashes, dateBits: number) {
  const w = new BitWriter();
  let oldest = 0;
  const date = (at: number) => {
    const ago = Math.max(0, time - Math.round(at));
    oldest = Math.max(oldest, ago);
    w.push(ago, dateBits);
  };
  const action = (id: string, at: number) => {
    const legacy = asLegacy(id);
    if (isDated(id, at)) {
      w.push(0, 2);
      w.push(Number.parseInt(id.slice(8), 36), 11);
    } else if (legacy) {
      w.push(1, 2);
      for (const n of legacy) w.push(n, 32);
    } else {
      w.push(2, 2);
      w.text(id);
    }
  };
  const tierId = (id: string) => {
    const added = ADDED_TIER.exec(id)?.slice(1).map(Number);
    const short = added?.every((n) => n < 2 ** 32);
    w.flag(short === true);
    if (short) for (const n of added ?? []) w.push(n, 32);
    else w.text(id);
  };
  const tierDef = (t: TierDef) => {
    const seed = isSeed(t);
    w.flag(seed !== -1);
    if (seed !== -1) return w.push(seed, 3);
    tierId(t.id);
    w.text(t.label);
    w.push(TIER_COLORS.indexOf(t.color), 4);
  };

  /** Tiers named by their place in a list: the current ones, then those only the journal remembers. */
  const ids = d.tiers.map((t) => t.id);
  const spots = d.entries.flatMap((e) => e.rows.flatMap((r) => [r.from, r.to]));
  for (const id of [...spots.map((s) => s?.tier), ...d.tierRows.map((r) => r.into)])
    if (id !== undefined && !ids.includes(id)) ids.push(id);
  const tierRef = (id: string | undefined) => w.uint(id === undefined ? 0 : ids.indexOf(id) + 1);

  const row = (r: JournalRow) => {
    date(r.at);
    action(r.action, r.at);
    const n = r.id.startsWith(`${r.action}-`) ? r.id.slice(r.action.length + 1) : "";
    const numbered = /^(0|[1-9]\d{0,8})$/.test(n);
    w.flag(numbered);
    if (numbered) w.uint(Number(n));
    else w.text(r.id);
    w.flag(r.undoes !== undefined);
    if (r.undoes !== undefined) {
      const at = DATED.test(r.undoes) ? Number.parseInt(r.undoes.slice(0, 8), 36) : time;
      // Its date is in its id: an id that looks dated but comes from the future goes in full.
      const dated = DATED.test(r.undoes) && at <= time;
      w.flag(dated);
      if (dated) date(at);
      if (dated) action(r.undoes, at);
      else w.text(r.undoes);
    }
  };
  const themeRow = (r: ThemeRow) => {
    w.push(KINDS.indexOf(r.kind), 3);
    tierRef(r.from?.tier);
    tierRef(r.to?.tier);
    row(r);
  };
  const isPlain = ({ placement: p, rows: [r, ...more] }: Entry) =>
    p !== undefined &&
    r?.kind === "rank" &&
    more.length === 0 &&
    r.from === null &&
    r.to?.tier === p.tier &&
    p.placedAt === r.at &&
    r.undoes === undefined &&
    isDated(r.action, r.at) &&
    r.id === `${r.action}-0`;
  const entry = (e: Entry) => {
    const hash = hashOf(e.themeId);
    const known = hashes.get(hash) === e.themeId;
    w.push(known ? hash : 0, HASH_BITS);
    if (!known) {
      const { song, anime, thumb } = e.placement?.snapshot ?? { song: "", anime: "", thumb: "" };
      // A file of this very build means nothing elsewhere.
      for (const text of [e.themeId, song, anime, thumb.startsWith("https://") ? thumb : ""]) w.text(text);
    }
    const { placement: p, rows } = e;
    const [first] = rows;
    if (isPlain(e) && first) {
      w.push(PLAIN, 2);
      date(first.at);
      w.push(Number.parseInt(first.action.slice(8), 36), 11);
      return;
    }
    if (p && p.placedAt === undefined && rows.length === 0) return w.push(BARE, 2);
    w.push(FULL, 2);
    if (p) {
      const mode = p.placedAt === undefined ? UNDATED : p.placedAt === first?.at ? AS_ROW : OWN_DATE;
      w.push(mode, 2);
      if (mode === OWN_DATE) date(p.placedAt as number);
    } else {
      w.flag(e.since !== undefined);
      if (e.since !== undefined) w.push(e.since, 3);
    }
    w.uint(rows.length);
    for (const r of rows) themeRow(r);
  };

  w.push(VERSION, 8);
  w.uint(part);
  w.uint(parts);
  w.push(time, DATE_BITS);
  w.push(dateBits, 6);
  w.uint(d.tiers.length);
  for (const t of d.tiers) tierDef(t);
  w.uint(ids.length - d.tiers.length);
  for (const id of ids.slice(d.tiers.length)) tierId(id);
  w.uint(d.tierRows.length);
  for (const r of d.tierRows) {
    w.flag(r.kind === "undo");
    tierDef(r.tier);
    tierRef(r.into);
    row(r);
  }
  // Tier by tier, then the openings that are in none.
  for (const tier of [...d.tiers.map((t) => t.id), undefined]) {
    const here = d.entries.filter((e) => e.placement?.tier === tier);
    w.uint(here.length);
    for (const e of here) entry(e);
  }
  return { bytes: w.done(), dateBits: Math.max(1, Math.ceil(Math.log2(oldest + 1))) };
}

function pack(d: Digest, part: Part, hashes: Hashes): Uint8Array {
  const { dateBits } = write(d, part, hashes, DATE_BITS);
  const { bytes } = write(d, part, hashes, dateBits);
  const crc = new BitWriter();
  crc.push(crc32(bytes), 32);
  return Uint8Array.from([...bytes, ...crc.done()]);
}

/**
 * The tier list as one or several codes of at most `room` bytes, as equal as can be. Each carries every tier, and
 * shares its first and last openings with its neighbours, which keeps the order of a tier cut in two. Should the tiers
 * alone take half the room, the codes are as much bigger as it takes.
 */
export function encodeBackup(b: Backup, catalog: Catalog, room = Number.POSITIVE_INFINITY): Uint8Array[] {
  const hashes = hashesOf(catalog);
  const digest = digestOf(b);
  const { entries, tierRows } = digest;
  const rows = [...tierRows, ...entries.flatMap((e) => e.rows)];
  const dates = [Date.parse(b.exportedAt) || 0, ...rows.map((r) => r.at)];
  for (const { placement } of entries) if (placement?.placedAt !== undefined) dates.push(placement.placedAt);
  const time = Math.ceil(Math.max(...dates));
  const cut = (parts: number) =>
    Array.from({ length: parts }, (_, i) => {
      const from = Math.floor((entries.length * i) / parts);
      const to = Math.floor((entries.length * (i + 1)) / parts);
      const slice = entries.slice(Math.max(0, from - 1), to + 1);
      return pack({ ...digest, entries: slice }, { part: i + 1, parts, time }, hashes);
    });
  let codes = cut(1);
  const whole = (codes[0] as Uint8Array).length;
  if (whole <= room) return codes;
  const tiersAlone = pack({ ...digest, entries: [] }, { part: 1, parts: 1, time }, hashes).length;
  const most = Math.max(room, 2 * tiersAlone);
  for (let parts = Math.ceil(whole / most); codes.some((c) => c.length > most); parts++) {
    if (parts > entries.length) break;
    codes = cut(parts);
  }
  return codes;
}

class UnknownOpening extends Error {}

function read(r: BitReader, catalog: Catalog): Exclude<Decoded, { error: string }> {
  const hashes = hashesOf(catalog);
  r.pull(8);
  const part = r.uint();
  const parts = r.uint();
  const time = r.pull(DATE_BITS);
  const dateBits = r.pull(6);
  const date = () => time - r.pull(dateBits);
  const dated = (at: number) => base36(at, 8) + base36(r.pull(11), 2);
  const action = (at: number) => {
    const form = r.pull(2);
    if (form === 0) return dated(at);
    if (form === 1) return [0, 1, 2].map(() => base36(r.pull(32), 7)).join("");
    return r.text();
  };
  const tierId = () => (r.flag() ? `t-${r.pull(32)}-${r.pull(32)}` : r.text());
  const tierDef = (order: string): TierDef => {
    if (r.flag()) return { ...(DEFAULT_TIERS[r.pull(3)] as TierDef), order };
    return { id: tierId(), label: r.text(), color: TIER_COLORS[r.pull(4)] as TierColor, order };
  };
  /** `count` calls of `one`, refused as soon as the code runs out. */
  const list = <T>(one: (i: number) => T, count = r.uint()): T[] => {
    const out: T[] = [];
    for (let i = 0; i < count; i++) out.push(one(i));
    return out;
  };

  const [first] = generateNKeysBetween(null, null, 1) as [string];
  const count = r.uint();
  const keys = generateNKeysBetween(null, null, Math.min(count, MAX_TIERS));
  const tiers = list((i) => tierDef(keys[i] as string), count);
  const ids = [...tiers.map((t) => t.id), ...list(tierId)];
  const tierRef = () => ids[r.uint() - 1];
  /** Where a row says the opening was: the place in the tier is not sent. */
  const spot = (): Spot | null => {
    const tier = tierRef();
    return tier === undefined ? null : { tier, order: first };
  };
  const row = () => {
    const at = date();
    const act = action(at);
    const id = r.flag() ? `${act}-${r.uint()}` : r.text();
    const undoes = r.flag() ? { undoes: r.flag() ? action(date()) : r.text() } : {};
    return { id, action: act, at, ...undoes };
  };
  const tierRows = list((): TierRow => {
    const kind = r.flag() ? "undo" : "tier-delete";
    const tier = tierDef(first);
    const into = tierRef();
    return { ...row(), kind, tier, ...(into === undefined ? {} : { into }) };
  });
  const themeRow = (themeId: string): ThemeRow => {
    const kind = KINDS[r.pull(3)] as ThemeRow["kind"];
    const [from, to] = [spot(), spot()];
    return { ...row(), kind, themeId, from, to };
  };

  const journal: JournalRow[] = [...tierRows];
  const placements: Placement[] = [];
  const since = new Map<string, number>();
  const entry = (tier: string | undefined) => {
    const hash = r.pull(HASH_BITS);
    const themeId = hash === 0 ? r.text() : hashes.get(hash);
    if (!themeId) throw new UnknownOpening();
    const theme = catalog.byId.get(resolveId(themeId, catalog.aliases));
    const sent = hash === 0 ? { song: r.text(), anime: r.text(), thumb: r.text() } : null;
    const snapshot = theme ? snapshotOf(theme) : sent;
    if (!snapshot) throw new UnknownOpening();
    const place = (placedAt?: number) => {
      const p = { themeId, tier: tier as string, order: "", snapshot };
      placements.push(placedAt === undefined ? p : { ...p, placedAt });
    };
    const form = r.pull(2);
    if (form === PLAIN) {
      const at = date();
      const act = dated(at);
      const to = { tier: tier as string, order: first, placedAt: at };
      journal.push({ id: `${act}-0`, action: act, at, kind: "rank", themeId, from: null, to });
      return place(at);
    }
    if (form === BARE) return place();
    const mode = tier === undefined ? UNDATED : r.pull(2);
    const own = mode === OWN_DATE ? date() : undefined;
    if (tier === undefined && r.flag()) since.set(themeId, r.pull(3));
    const rows = list(() => themeRow(themeId));
    journal.push(...rows);
    if (tier !== undefined) place(mode === AS_ROW ? rows[0]?.at : own);
  };
  for (const tier of [...tiers.map((t) => t.id), undefined]) {
    const start = placements.length;
    list(() => entry(tier));
    const keys = generateNKeysBetween(null, null, placements.length - start);
    for (const [i, key] of keys.entries()) (placements[start + i] as Placement).order = key;
  }
  // A journal row ends where the opening is: same place, same date.
  const placed = new Map(placements.map((p) => [p.themeId, p]));
  for (const j of journal) {
    const p = isThemeRow(j) ? placed.get(j.themeId) : undefined;
    if (!p || !isThemeRow(j) || j.to?.tier !== p.tier || j.undoes !== undefined) continue;
    j.to = { tier: p.tier, order: p.order, ...(p.placedAt === undefined ? {} : { placedAt: p.placedAt }) };
  }
  return {
    part,
    parts,
    backup: {
      app: "opening-tierlist",
      schemaVersion: 1,
      exportedAt: new Date(time).toISOString(),
      tiers,
      placements,
      history: [],
      skipped: [...since].map(([themeId, n]) => ({ themeId, atRanked: placements.length - n })),
      queue: null,
      settings: [],
      highlightOverrides: [],
      journal,
    },
  };
}

export function decodeBackup(bytes: Uint8Array, catalog: Catalog): Decoded {
  const body = bytes.slice(0, -4);
  if (body.length === 0 || new BitReader(bytes.slice(-4)).pull(32) !== crc32(body))
    return { error: "unreadable" };
  if (body[0] !== VERSION) return { error: "version" };
  try {
    const { part, parts, backup } = read(new BitReader(body), catalog);
    const valid = parseBackup(JSON.stringify(backup));
    return valid ? { backup: valid, part, parts } : { error: "unreadable" };
  } catch (e) {
    return { error: e instanceof UnknownOpening ? "version" : "unreadable" };
  }
}
