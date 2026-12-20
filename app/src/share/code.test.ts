import { describe, expect, it } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Backup } from "../db/backup";
import type { JournalRow } from "../domain/journal";
import { mergeBackup } from "../domain/merge";
import { Device, legacy, pair } from "../domain/merge.device";
import { MAX_TIERS } from "../domain/tiers";
import { BitWriter, crc32 } from "./bits";
import { decodeBackup, encodeBackup } from "./code";

const catalog = loadCatalog();
const real = catalog.themes.map((t) => t.id);
const T0 = Date.UTC(2026, 11, 12, 20);

/** The same tier list with openings of the catalog, dates of this year and the ids the app gives. */
function lifelike(b: Backup): Backup {
  const salt = (a: string) => [...a].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 46_656, 7);
  const ms = (r: JournalRow) => T0 + r.at * 60_000 + salt(r.action);
  const at = new Map((b.journal ?? []).map((r) => [r.action, ms(r)]));
  const action = (a: string) => {
    const time = at.get(a) as number;
    // A few as the first versions of the journal made them.
    if (a.endsWith("3")) return a.padStart(21, "0");
    return time.toString(36) + (salt(a) % 1296).toString(36).padStart(2, "0");
  };
  const theme = (id: string) => real[Number(id.slice(1)) * 14] as string;
  const date = (n: number | undefined) => (n === undefined ? {} : { placedAt: T0 + n * 60_000 });
  const spot = <T extends { placedAt?: number } | null>(s: T): T => (s ? { ...s, ...date(s.placedAt) } : s);
  return {
    ...b,
    placements: b.placements.map((p) => ({ ...spot(p), themeId: theme(p.themeId) })),
    skipped: b.skipped.map((s) => ({ ...s, themeId: theme(s.themeId) })),
    ratings: [],
    journal: (b.journal ?? []).map((r) => {
      const id = `${action(r.action)}${r.id.slice(r.action.length)}`;
      const base = { id, action: action(r.action), at: ms(r) };
      const undoes = r.undoes === undefined ? {} : { undoes: action(r.undoes) };
      if (!("themeId" in r)) return { ...r, ...base, ...undoes };
      return { ...r, ...base, ...undoes, themeId: theme(r.themeId), from: spot(r.from), to: spot(r.to) };
    }) as JournalRow[],
  };
}

const decoded = (code: Uint8Array): Backup => {
  const d = decodeBackup(code, catalog);
  if ("error" in d) throw new Error(d.error);
  return d.backup;
};
/** Receives `from` the way a device does: each code merged on its own. */
const receive = (to: Backup, from: Backup, room?: number): Backup =>
  encodeBackup(from, catalog, room).reduce((b, code) => mergeBackup(b, decoded(code)).backup, to);

const where = (b: Backup) =>
  Object.fromEntries(b.placements.map((p): [string, string] => [p.themeId, p.tier]).sort());
const lists = (b: Backup) => {
  const d = new Device("x", b);
  return d.tiers.map((t) => [t.id, t.label, t.color, d.inTier(t.id)]);
};
const dates = (b: Backup) =>
  Object.fromEntries(b.placements.map((p): [string, number | undefined] => [p.themeId, p.placedAt]).sort());
const skips = (b: Backup) =>
  b.skipped.map((s) => [s.themeId, Math.min(5, Math.max(0, b.placements.length - s.atRanked))]).sort();

const SEEDS = Array.from({ length: 120 }, (_, i) => i + 1);
const pairs = () =>
  SEEDS.map((seed) => {
    const { a, b } = pair(seed);
    const [x, y] = [lifelike(a), lifelike(b)];
    return { seed, a: seed % 5 === 0 ? legacy(x) : x, b: seed % 7 === 0 ? legacy(y) : y };
  });
const fresh = () => new Device("new").b;

describe("a code says what the backup says", () => {
  it("to a new device: the same tiers, openings, orders, dates and skips", () => {
    for (const { seed, b } of pairs()) {
      const got = receive({ ...fresh(), tiers: b.tiers }, b);
      expect(lists(got), `seed ${seed}`).toEqual(lists(b));
      expect(dates(got), `seed ${seed}`).toEqual(dates(b));
      expect(skips(got), `seed ${seed}`).toEqual(skips(b));
    }
  });

  it("to a device with its own life: the same merge", () => {
    for (const { seed, a, b } of pairs()) {
      const whole = mergeBackup(a, { ...b, highlightOverrides: [] }).backup;
      expect(lists(receive(a, b)), `seed ${seed}`).toEqual(lists(whole));
      expect(skips(receive(a, b)), `seed ${seed}`).toEqual(skips(whole));
    }
  });

  it("received twice, it changes nothing more", () => {
    for (const { seed, a, b } of pairs()) {
      const once = receive(a, b);
      for (const code of encodeBackup(b, catalog))
        expect(mergeBackup(once, decoded(code)).changed, `seed ${seed}`).toBe(false);
    }
  });

  it("there and back: the first device has nothing to learn, and both are alike", () => {
    for (const { seed, b } of pairs()) {
      const phone = receive(fresh(), b);
      const back = mergeBackup(b, decoded(encodeBackup(phone, catalog)[0] as Uint8Array));
      expect(where(back.backup), `seed ${seed}`).toEqual(where(phone));
      if (b.tiers.length === new Set([...b.tiers, ...phone.tiers].map((t) => t.id)).size)
        expect(back.changed, `seed ${seed}`).toBe(false);
    }
  });

  it("two devices that send each other codes end up alike", () => {
    for (const { seed, a, b } of pairs()) {
      const ab = receive(a, b);
      const ba = receive(b, ab);
      expect(where(ba), `seed ${seed}`).toEqual(where(mergeBackup(b, ab).backup));
      if (a.journal && b.journal) expect(where(ba), `seed ${seed}`).toEqual(where(ab));
    }
  });
});

describe("undone since the last code", () => {
  const pc = () => new Device("a").put(1, "x", "S").put(2, "y", "B").skip(3, "z");
  it("a rank, a move, a skip, a tier deletion: the phone follows", () => {
    const steps: [Device, (d: Device) => void][] = [
      [new Device("a").put(1, "x", "S").put(2, "y", "B"), () => {}],
      [pc(), () => {}],
      [pc().put(4, "x", "D"), () => {}],
      [pc().deleteTier(4, "B"), () => {}],
    ];
    for (const [d] of steps) {
      const phone = receive(fresh(), d.b);
      d.undo(9);
      const after = receive(phone, d.b);
      expect(where(after)).toEqual(where(d.b));
      expect(after.skipped.map((s) => s.themeId)).toEqual(d.b.skipped.map((s) => s.themeId));
      expect(after.tiers.map((t) => t.id).sort()).toEqual(d.b.tiers.map((t) => t.id).sort());
    }
  });

  it("what the phone did meanwhile is never undone", () => {
    const d = pc();
    const phone = new Device("b", receive(fresh(), d.b)).put(5, "y", "A");
    d.undo(8).undo(9);
    expect(where(receive(phone.b, d.b))).toEqual({ x: "S", y: "A" });
  });

  it("only the last word on an opening is sent", () => {
    const short = new Device("a").put(1, "x", "S");
    const long = new Device("a");
    for (let i = 1; i < 40; i++) long.put(i, "x", i % 2 ? "S" : "A").undo(i);
    long.put(50, "x", "S");
    const size = (d: Device) => encodeBackup(d.b, catalog)[0]?.length as number;
    expect(size(long) - size(short)).toBeLessThan(4);
  });
});

describe("in several codes", () => {
  const ROOM = 250;
  it("each under the limit, the same tier list at the end", () => {
    for (const { seed, b } of pairs()) {
      const codes = encodeBackup(b, catalog, ROOM);
      // Room for the tiers in each code, whatever the openings.
      const tiers = encodeBackup({ ...b, placements: [], skipped: [] }, catalog)[0] as Uint8Array;
      expect(Math.max(...codes.map((c) => c.length))).toBeLessThanOrEqual(Math.max(ROOM, 2 * tiers.length));
      codes.forEach((c, i) => {
        expect(decodeBackup(c, catalog)).toMatchObject({ part: i + 1, parts: codes.length });
      });
      expect(lists(receive({ ...fresh(), tiers: b.tiers }, b, ROOM)), `seed ${seed}`).toEqual(lists(b));
    }
  });

  it("to a device with its own life, short of too many tiers", () => {
    for (const { seed, a, b } of pairs()) {
      if (new Set([...a.tiers, ...b.tiers].map((t) => t.id)).size > MAX_TIERS) continue;
      const got = receive(a, b, ROOM);
      expect(where(got), `seed ${seed}`).toEqual(where(mergeBackup(a, b).backup));
      expect(where(receive(got, b, ROOM)), `seed ${seed}`).toEqual(where(got));
    }
  });

  it("tiers too big for a code: bigger codes, not one per opening", () => {
    const d = new Device("a");
    for (let i = 0; i < 5; i++) d.addTier(`t-${i}-${i}`).editTier(`t-${i}-${i}`, { label: "Douze lettre" });
    real.slice(0, 100).forEach((id, i) => {
      d.put(i, id, "S");
    });
    expect(encodeBackup(d.b, catalog, 100).length).toBeLessThan(20);
  });
});

describe("openings", () => {
  const one = (id: string) => encodeBackup(lifelikeOf(id), catalog)[0] as Uint8Array;
  const lifelikeOf = (id: string) => {
    const b = new Device("a").put(1, "x", "S").b;
    const snapshot = { song: "Chanson", anime: "Animé", thumb: "https://x.y/z.png" };
    return { ...b, placements: b.placements.map((p) => ({ ...p, themeId: id, snapshot })), journal: [] };
  };

  it("the catalog's ids all have their own hash", () => {
    const b = fresh();
    b.placements = real.map((themeId, i) => ({
      themeId,
      tier: "S",
      order: `a${String(i).padStart(4, "0")}`,
      snapshot: { song: "", anime: "", thumb: "" },
    }));
    expect((encodeBackup(b, catalog)[0] as Uint8Array).length).toBeLessThan(real.length * 3.3 + 40);
    const placed = new Set(
      decoded(encodeBackup(b, catalog)[0] as Uint8Array).placements.map((p) => p.themeId),
    );
    expect(placed).toEqual(new Set(real));
  });

  it("one the sender's catalog no longer has goes in full", () => {
    const [p] = decoded(one("Gone-OP1")).placements;
    expect(p).toMatchObject({ themeId: "Gone-OP1", snapshot: { song: "Chanson", anime: "Animé" } });
  });

  it("the place in the catalog does not matter, a former id neither; an unknown one is refused", () => {
    const [id, other] = real as [string, string];
    const code = one(id);
    const themes = [...catalog.byId.values()].reverse();
    const byId = new Map(themes.map((t) => [t.id, t]));
    expect(decodeBackup(code, { byId, aliases: {} })).toMatchObject({
      backup: { placements: [{ themeId: id }] },
    });
    byId.delete(id);
    expect(decodeBackup(code, { byId, aliases: {} })).toEqual({ error: "version" });
    expect(decodeBackup(code, { byId, aliases: { [id]: other } })).toMatchObject({
      backup: { placements: [{ themeId: id, snapshot: { song: byId.get(other)?.song.title } }] },
    });
  });
});

describe("a code this app cannot read", () => {
  const code = encodeBackup(lifelike(pair(3).b), catalog)[0] as Uint8Array;
  it("cut or altered: unreadable", () => {
    for (let n = 0; n < code.length; n++)
      expect(decodeBackup(code.slice(0, n), catalog)).toEqual({ error: "unreadable" });
    for (let n = 0; n < code.length; n++)
      expect(
        decodeBackup(
          code.map((b, i) => (i === n ? b ^ 4 : b)),
          catalog,
        ),
      ).toEqual({ error: "unreadable" });
  });

  it("another version of the format", () => {
    const body = code.slice(0, -4);
    body[0] = 2;
    const crc = new BitWriter();
    crc.push(crc32(body), 32);
    expect(decodeBackup(Uint8Array.from([...body, ...crc.done()]), catalog)).toEqual({ error: "version" });
  });
});

it("how much room real tier lists take", () => {
  for (const n of [50, 200, 350]) {
    const d = fresh();
    for (let i = 0; i < n; i++) {
      const at = T0 - i * 8 * 3_600_000 - ((i * 7919) % 60_000);
      const action = at.toString(36) + (i % 1296).toString(36).padStart(2, "0");
      const to = { tier: "SABCD"[i % 5] as string, order: `a${String(i).padStart(4, "0")}`, placedAt: at };
      const themeId = real[i] as string;
      d.placements.push({ themeId, ...to, snapshot: { song: "", anime: "", thumb: "" } });
      d.journal?.push({ id: `${action}-0`, action, at, kind: "rank", themeId, from: null, to });
    }
    const [code] = encodeBackup(d, catalog) as [Uint8Array];
    expect(code.length).toBeLessThan(d.placements.length * 9.2 + 40);
  }
});
