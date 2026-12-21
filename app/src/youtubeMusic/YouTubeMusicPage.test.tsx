import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import { getCatalog } from "../db/actions";
import { db } from "../db/db";
import { useUi } from "../state/ui";
import type { YouTubeClient } from "./api";
import { getOptions, KEYS } from "./store";
import { YouTubeMusicPage } from "./YouTubeMusicPage";

const fake = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("./session", async (orig) => ({
  ...(await orig<typeof import("./session")>()),
  connect: vi.fn(async () => fake.client),
  refreshPlaylists: vi.fn(async () => []),
}));

function client(): YouTubeClient & { account: string } {
  let n = 0;
  return {
    account: "A",
    myChannel: vi.fn(async () => ({ id: "UC1", title: "Alex" })),
    myPlaylists: vi.fn(async () => []),
    playlistExists: vi.fn(async () => false),
    createPlaylist: vi.fn(async () => "PLnew"),
    listItems: vi.fn(async () => []),
    itemsOf: vi.fn(async () => []),
    addItem: vi.fn(async () => `i${++n}`),
    moveItem: vi.fn(async () => null),
    titles: vi.fn(async () => ({ titles: [], next: null })),
    removeItem: vi.fn(async () => null),
  };
}

const themes = getCatalog()
  .themes.filter((t) => t.video.youtube)
  .slice(0, 3) as Theme[];

function renderPage() {
  const router = createMemoryRouter([{ path: "/youtube-music", element: <YouTubeMusicPage /> }], {
    initialEntries: ["/youtube-music"],
  });
  return render(<RouterProvider router={router} />);
}

async function rank(themeId: string, tier: string, order: string) {
  await db.placements.put({ themeId, tier, order, snapshot: { song: "s", anime: "a", thumb: "t" } });
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  useUi.setState({ toast: null });
  fake.client = client();
});

describe("YouTubeMusicPage", () => {
  it("settings are saved", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Une par tier" }));
    fireEvent.click(screen.getByRole("button", { name: "B" }));
    fireEvent.click(screen.getByRole("switch", { name: "Après chaque classement" }));
    await waitFor(async () =>
      expect(await getOptions()).toMatchObject({ perTier: true, tiers: ["S", "A", "B"], autoSync: true }),
    );
  });

  it("preview, uncheck one, apply, then the summary", async () => {
    const [a, b] = themes as [Theme, Theme];
    await rank(a.id, "S", "a0");
    await rank(b.id, "A", "a0");
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Synchroniser" }));
    expect(await screen.findByRole("heading", { name: "Aperçu" })).toBeInTheDocument();
    const adds = screen.getByRole("heading", { name: "À ajouter" }).parentElement as HTMLElement;
    fireEvent.click(within(adds).getByRole("checkbox", { name: b.song.title }));
    fireEvent.click(screen.getByRole("button", { name: "Appliquer 1 changement" }));
    expect(await screen.findByRole("heading", { name: "Playlist à jour" })).toBeInTheDocument();
    const yt = fake.client as ReturnType<typeof client>;
    expect(yt.addItem).toHaveBeenCalledTimes(1);
    expect(yt.addItem).toHaveBeenCalledWith("PLnew", a.video.youtube, 0);
    expect((await db.settings.get(KEYS.history))?.value).toMatchObject([{ added: 1, created: true }]);
    expect(screen.getByRole("link", { name: "Ouvrir dans YouTube Music" })).toHaveAttribute(
      "href",
      "https://music.youtube.com/playlist?list=PLnew",
    );
  });

  it("bookmarks: listed, added together to the chosen playlist", async () => {
    const [a, b] = themes as [Theme, Theme];
    await db.settings.put({ key: KEYS.bookmarks, value: { [a.id]: 2, [b.id]: 1 } });
    const yt = fake.client as ReturnType<typeof client>;
    const session = await import("./session");
    session.useYtSession.setState({
      accounts: [{ id: "A", title: "Alex", email: null, grant: null }],
      playlists: { A: [{ id: "P1", title: "Ma liste", count: 3, privacy: "private" }] },
    });
    renderPage();
    expect(await screen.findByRole("heading", { name: "Signets · 2" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter les 2" }));
    await waitFor(() => expect(yt.addItem).toHaveBeenCalledTimes(2));
    expect(yt.addItem).toHaveBeenCalledWith("P1", a.video.youtube);
    await waitFor(() => expect(useUi.getState().toast?.text).toBe("2 ajoutés à « Ma liste »"));
  });
});
