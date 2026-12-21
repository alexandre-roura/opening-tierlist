import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadAccounts, saveAccounts } from "./accounts";

const auth = vi.hoisted(() => ({
  requestToken: vi.fn(),
  fetchEmail: vi.fn(async () => "y@x"),
  revoke: vi.fn(async () => {}),
}));
vi.mock("./auth", async (orig) => ({ ...(await orig<typeof import("./auth")>()), ...auth }));

const calls: string[] = [];
function youtube(channel: { id: string; title: string }) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url.split("?")[0]?.split("/").pop()}`);
    if (url.includes("/channels"))
      return new Response(JSON.stringify({ items: [{ id: channel.id, snippet: { title: channel.title } }] }));
    if (url.includes("/playlists") && init?.method === "POST")
      return new Response(JSON.stringify({ id: "PL" }));
    if (url.includes("/playlists")) return new Response(JSON.stringify({ items: [] }));
    return new Response(null, { status: 401 });
  });
}

async function session() {
  vi.resetModules();
  return import("./session");
}

beforeEach(() => {
  localStorage.clear();
  calls.length = 0;
  auth.requestToken.mockReset();
});

afterEach(() => vi.unstubAllGlobals());

describe("session", () => {
  it("still connected after a reload: the stored token is used, no Google window", async () => {
    saveAccounts([
      { id: "UC1", title: "Alex", email: "a@x", grant: { token: "t", until: Date.now() + 60_000 } },
    ]);
    vi.stubGlobal("fetch", youtube({ id: "UC1", title: "Alex" }));
    const s = await session();
    expect(s.useYtSession.getState().accounts.map((a) => a.title)).toEqual(["Alex"]);
    const yt = await s.connect();
    expect(yt.account).toBe("UC1");
    await yt.myPlaylists();
    expect(auth.requestToken).not.toHaveBeenCalled();
    expect(s.silentClient("UC1")).not.toBeNull();
  });

  it("an expired token is renewed for that very account (its e-mail as hint)", async () => {
    saveAccounts([{ id: "UC1", title: "Alex", email: "a@x", grant: { token: "old", until: 1 } }]);
    vi.stubGlobal("fetch", youtube({ id: "UC1", title: "Alex" }));
    auth.fetchEmail.mockResolvedValueOnce("a@x");
    auth.requestToken.mockResolvedValue({ token: "new", until: Date.now() + 60_000 });
    const s = await session();
    expect(s.silentClient("UC1")).toBeNull();
    await s.connect("UC1");
    expect(auth.requestToken).toHaveBeenCalledWith({ hint: "a@x" });
    expect(loadAccounts()[0]?.grant?.token).toBe("new");
  });

  it("a second account is added next to the first, each with its own token; disconnect forgets one", async () => {
    saveAccounts([
      { id: "UC1", title: "Alex", email: "a@x", grant: { token: "t1", until: Date.now() + 60_000 } },
    ]);
    vi.stubGlobal("fetch", youtube({ id: "UC2", title: "Yanik" }));
    auth.requestToken.mockResolvedValue({ token: "t2", until: Date.now() + 60_000 });
    const s = await session();
    const yt = await s.addAccount();
    expect(auth.requestToken).toHaveBeenCalledWith({ choose: true });
    expect(yt.account).toBe("UC2");
    expect(loadAccounts().map((a) => [a.title, a.email, a.grant?.token])).toEqual([
      ["Alex", "a@x", "t1"],
      ["Yanik", "y@x", "t2"],
    ]);
    await s.disconnect("UC2");
    expect(auth.revoke).toHaveBeenCalledWith("t2");
    expect(loadAccounts().map((a) => a.id)).toEqual(["UC1"]);
  });

  it("a token refused by YouTube is forgotten: the next click reconnects", async () => {
    saveAccounts([
      { id: "UC1", title: "Alex", email: "a@x", grant: { token: "t", until: Date.now() + 60_000 } },
    ]);
    vi.stubGlobal("fetch", youtube({ id: "UC1", title: "Alex" }));
    const s = await session();
    const yt = await s.connect();
    await expect(yt.removeItem("x")).rejects.toThrow();
    expect(loadAccounts()[0]?.grant).toBeNull();
    expect(s.useYtSession.getState().accounts[0]?.grant).toBeNull();
  });
});
