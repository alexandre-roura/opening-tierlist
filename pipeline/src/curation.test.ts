import { readFile } from "node:fs/promises";
import { parseCuration, parseSeen } from "./curation.ts";
import { DEFAULT_WEIGHTS } from "./model.ts";

describe("parseCuration", () => {
  it("empty file gives defaults", () => {
    const c = parseCuration("");
    expect(c.weights).toEqual(DEFAULT_WEIGHTS);
    expect(c.seenShare).toBe(0.5);
    expect(c.force).toEqual([]);
  });

  it("reads every section", () => {
    const c = parseCuration(`
weights: { yt: 0.5 }
seenShare: 0.4
caps: { one-piece: 8 }
franchises: { 16498: attack-on-titan }
force: [TokyoGhoul-OP1]
exclude: [boruto]
highlight: { TokyoGhoul-OP1: 12.5 }
retire: [Old-OP1]
aliases: { Old-OP2: New-OP2 }
`);
    expect(c.weights.yt).toBe(0.5);
    expect(c.weights.al).toBe(DEFAULT_WEIGHTS.al);
    expect(c.caps["one-piece"]).toBe(8);
    expect(c.franchises[16498]).toBe("attack-on-titan");
    expect(c.highlight["TokyoGhoul-OP1"]).toBe(12.5);
    expect(c.aliases["Old-OP2"]).toBe("New-OP2");
  });

  it("reads the classics", () => {
    expect(parseCuration("").classics).toEqual([]);
    expect(parseCuration("classics: [cowboy-bebop, Toradora-OP1]").classics).toEqual([
      "cowboy-bebop",
      "Toradora-OP1",
    ]);
    expect(() => parseCuration("classics: { a: 1 }")).toThrow(/classics/);
  });

  it("reads frozen waves", () => {
    expect(parseCuration("").frozenWaves).toEqual([]);
    expect(parseCuration("frozenWaves: [1, 2]").frozenWaves).toEqual([1, 2]);
    expect(() => parseCuration("frozenWaves: [un]")).toThrow(/frozenWaves/);
  });

  it("rejects unknown keys and bad values", () => {
    expect(() => parseCuration("forced: [a]")).toThrow(/clé inconnue forced/);
    expect(() => parseCuration("weights: { youtube: 1 }")).toThrow(/clé inconnue youtube/);
    expect(() => parseCuration("highlight: { A: -3 }")).toThrow(/highlight/);
    expect(() => parseCuration("seenShare: 2")).toThrow(/seenShare/);
  });

  it("the committed curation.yaml parses", async () => {
    expect(() => parseCuration("")).not.toThrow();
    const text = await readFile(new URL("../curation.yaml", import.meta.url), "utf8");
    expect(() => parseCuration(text)).not.toThrow();
  });
});

describe("parseSeen", () => {
  it("reads players", () => {
    const s = parseSeen("players:\n  - name: Alex\n    mal: yokhinta\n  - name: Yanik\n    anilist: []\n");
    expect(s.players).toEqual([
      { name: "Alex", mal: "yokhinta", anilist: [], malIds: [] },
      { name: "Yanik", mal: undefined, anilist: [], malIds: [] },
    ]);
  });

  it("rejects a player without name", () => {
    expect(() => parseSeen("players:\n  - mal: x\n")).toThrow(/sans nom/);
  });

  it("the committed seen.yaml parses with yokhinta", async () => {
    const text = await readFile(new URL("../seen.yaml", import.meta.url), "utf8");
    expect(parseSeen(text).players.find((p) => p.mal === "yokhinta")?.name).toBe("Alex");
  });
});

describe("seenByFranchise", () => {
  it("defaults to false and reads a boolean", () => {
    expect(parseCuration("").seenByFranchise).toBe(false);
    expect(parseCuration("seenByFranchise: true").seenByFranchise).toBe(true);
    expect(() => parseCuration("seenByFranchise: 3")).toThrow(/seenByFranchise/);
  });
});

describe("minSeenBy and manual", () => {
  const entry = "{ id: A-OP1-FR, anilistId: 1, title: A, song: S, year: 1999, youtube: abcdefghijk";

  it("reads them with their defaults", () => {
    expect(parseCuration("")).toMatchObject({ minSeenBy: {}, manual: [] });
    const c = parseCuration(`minSeenBy: { Yanik: 40 }\nmanual:\n  - ${entry} }`);
    expect(c.minSeenBy).toEqual({ Yanik: 40 });
    expect(c.manual).toEqual([
      {
        id: "A-OP1-FR",
        anilistId: 1,
        title: "A",
        song: "S",
        artists: [],
        year: 1999,
        sequence: 1,
        youtube: "abcdefghijk",
      },
    ]);
  });

  it("reads the length to keep of a manual opening", () => {
    expect(parseCuration(`manual:\n  - ${entry}, duration: 60 }`).manual[0]?.duration).toBe(60);
    expect(() => parseCuration(`manual:\n  - ${entry}, duration: longue }`)).toThrow(/duration/);
  });

  it("refuses an unsafe id, a bad YouTube id or an unknown key", () => {
    expect(() => parseCuration(`manual: [${entry.replace("A-OP1-FR", '"../x"')} }]`)).toThrow(/manual/);
    expect(() => parseCuration(`manual: [${entry.replace("abcdefghijk", "abc")} }]`)).toThrow(/youtube/);
    expect(() => parseCuration(`manual: [${entry}, url: x }]`)).toThrow(/clé inconnue url/);
  });
});

describe("unseenSeasonMinViews", () => {
  it("is off by default and reads a number", () => {
    expect(parseCuration("").unseenSeasonMinViews).toBe(0);
    expect(parseCuration("unseenSeasonMinViews: 20000000").unseenSeasonMinViews).toBe(20_000_000);
    expect(() => parseCuration("unseenSeasonMinViews: beaucoup")).toThrow(/unseenSeasonMinViews/);
  });
});
