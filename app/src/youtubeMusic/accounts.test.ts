import { beforeEach, describe, expect, it } from "vitest";
import { type Account, loadAccounts, loadLast, saveAccounts, saveLast, upsert, validToken } from "./accounts";

const alex: Account = { id: "UC1", title: "Alex", email: "a@x", grant: { token: "t1", until: 2000 } };
const yanik: Account = { id: "UC2", title: "Yanik", email: null, grant: null };

beforeEach(() => localStorage.clear());

describe("accounts", () => {
  it("survive a reload (localStorage), junk ignored", () => {
    saveAccounts([alex, yanik]);
    expect(loadAccounts()).toEqual([alex, yanik]);
    localStorage.setItem("opening-tierlist.yt.accounts", "{oops");
    expect(loadAccounts()).toEqual([]);
    localStorage.setItem("opening-tierlist.yt.accounts", JSON.stringify([{ id: 1 }, { ...yanik, grant: 3 }]));
    expect(loadAccounts()).toEqual([yanik]);
  });

  it("a token only while it is valid", () => {
    expect(validToken(alex, 1999)).toBe("t1");
    expect(validToken(alex, 2000)).toBeNull();
    expect(validToken(yanik)).toBeNull();
    expect(validToken(undefined)).toBeNull();
  });

  it("upsert keeps the order and replaces the same channel", () => {
    expect(upsert([alex], yanik)).toEqual([alex, yanik]);
    expect(upsert([alex, yanik], { ...alex, title: "Alexandre" }).map((a) => a.title)).toEqual([
      "Alexandre",
      "Yanik",
    ]);
  });

  it("remembers the last account and, per account, the ticked playlists", () => {
    saveLast({ account: "UC1", playlists: { UC1: ["P1"] } });
    saveLast({ playlists: { UC2: ["Q1"] } });
    expect(loadLast()).toEqual({ account: "UC1", playlists: { UC1: ["P1"], UC2: ["Q1"] } });
  });
});
