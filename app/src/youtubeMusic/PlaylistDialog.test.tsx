import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import { db } from "../db/db";
import { useUi } from "../state/ui";
import { PlaylistDialog } from "./PlaylistDialog";
import { useYtSession } from "./session";
import { getBookmarks } from "./store";
import { VideoActions } from "./VideoActions";

const fake = vi.hoisted(() => ({ client: null as unknown, clients: {} as Record<string, unknown> }));
vi.mock("./session", async (orig) => {
  const real = await orig<typeof import("./session")>();
  return {
    ...real,
    connect: vi.fn(async (account?: string) => (account && fake.clients[account]) ?? fake.client),
    refreshPlaylists: vi.fn(async (yt: { account: string }) => {
      const list =
        yt.account === "B"
          ? [{ id: "Q1", title: "Sport", count: 5, privacy: "private" }]
          : [
              { id: "P1", title: "Openings S/A", count: 38, privacy: "private" },
              { id: "P2", title: "Voiture", count: 112, privacy: "private" },
              { id: "P3", title: "Chill", count: 41, privacy: "private" },
            ];
      real.useYtSession.getState().setPlaylists(yt.account, list);
      return list;
    }),
  };
});

const theme = {
  id: "Idol",
  song: { title: "Idol", artists: ["YOASOBI"] },
  anime: { title: "Oshi no Ko" },
  thumb: "t.webp",
  video: { url: "u", youtube: "tv", youtubeFull: "full" },
} as Theme;

function client(account = "A") {
  return {
    account,
    itemsOf: vi.fn(async (id: string, videos: readonly string[]) =>
      id === "P3" && videos.includes("full") ? [{ itemId: "x", videoId: "full", position: 0 }] : [],
    ),
    addItem: vi.fn(async (id: string) => `item-${id}`),
    removeItem: vi.fn(async () => null),
    createPlaylist: vi.fn(async () => "P4"),
    titles: vi.fn(async (id: string) => ({
      titles: [{ itemId: "a", title: `Titre de ${id}`, artist: "LiSA", thumb: null }],
      next: null,
    })),
  };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  useUi.setState({ toast: null });
  localStorage.clear();
  useYtSession.setState({ accounts: [{ id: "A", title: "Alex", email: null, grant: null }], playlists: {} });
  fake.client = client();
  fake.clients = {};
});

describe("PlaylistDialog", () => {
  it("marks the playlists that already have it, adds to the checked ones, Annuler takes it back", async () => {
    const onClose = vi.fn();
    render(<PlaylistDialog theme={theme} open onClose={onClose} />);
    expect(await screen.findByRole("checkbox", { name: /Chill.*Déjà dedans/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Complète" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Openings S\/A/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Voiture/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter à 2 playlists" }));
    const yt = fake.client as ReturnType<typeof client>;
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 3000 });
    expect(yt.addItem.mock.calls).toEqual([
      ["P1", "full"],
      ["P2", "full"],
    ]);
    const toast = useUi.getState().toast;
    expect(toast?.text).toBe("Idol ajouté à 2 playlists");
    await toast?.onUndo?.();
    expect(yt.removeItem).toHaveBeenCalledTimes(2);
  });

  it("shows the playlists it knows at once, and asks about the one that turns out to have it", async () => {
    let answer = () => {};
    const wait = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const yt = fake.client as ReturnType<typeof client>;
    yt.itemsOf.mockImplementation(async (id) => {
      await wait;
      return id === "P3" ? [{ itemId: "x", videoId: "full", position: 0 }] : [];
    });
    useYtSession.setState({ playlists: { A: [{ id: "P3", title: "Chill", count: 3, privacy: "private" }] } });
    render(<PlaylistDialog theme={theme} open onClose={() => {}} />);
    const chill = screen.getByRole("checkbox", { name: /Chill/ });
    fireEvent.click(chill);
    expect(chill).toBeChecked();
    expect(screen.getByRole("button", { name: "Ajouter" })).toBeDisabled();
    answer();
    await screen.findByText("Déjà dedans");
    expect(chill).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    expect(screen.getByText("Idol est déjà dans « Chill ».")).toBeInTheDocument();
  });

  it("says the addition is under way, then done, before it closes", async () => {
    const yt = fake.client as ReturnType<typeof client>;
    let sent = () => {};
    yt.addItem.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          sent = () => resolve("item");
        }),
    );
    const onClose = vi.fn();
    render(<PlaylistDialog theme={theme} open onClose={onClose} />);
    await screen.findByText("Déjà dedans");
    fireEvent.click(screen.getByRole("checkbox", { name: /Voiture/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    expect(screen.getByRole("button", { name: "Ajout…" })).toBeDisabled();
    await waitFor(() => expect(yt.addItem).toHaveBeenCalled());
    sent();
    expect(await screen.findByRole("button", { name: "Ajouté" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 3000 });
    expect(useUi.getState().toast?.text).toBe("Idol ajouté à « Voiture »");
  });

  it("a failed addition is told in the dialog, which stays open", async () => {
    const yt = fake.client as ReturnType<typeof client>;
    yt.addItem.mockRejectedValue(new Error("offline"));
    const onClose = vi.fn();
    render(<PlaylistDialog theme={theme} open onClose={onClose} />);
    await screen.findByText("Déjà dedans");
    fireEvent.click(screen.getByRole("checkbox", { name: /Voiture/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Échec de YouTube Music");
    expect(screen.getByRole("button", { name: "Ajouter" })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("adds it again only once confirmed; Annuler keeps the boxes", async () => {
    const onClose = vi.fn();
    const yt = fake.client as ReturnType<typeof client>;
    render(<PlaylistDialog theme={theme} open onClose={onClose} />);
    await screen.findByText("Déjà dedans");
    fireEvent.click(screen.getByRole("checkbox", { name: /Chill/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(screen.queryByText("Idol est déjà dans « Chill ».")).toBeNull();
    expect(screen.getByRole("checkbox", { name: /Chill/ })).toBeChecked();
    expect(yt.addItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter quand même" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 3000 });
    expect(yt.addItem.mock.calls).toEqual([["P3", "tv"]]);
  });

  it("a parent re-render (the player's clock) neither reloads nor unchecks", async () => {
    const { rerender } = render(<PlaylistDialog theme={theme} open onClose={() => {}} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: /Voiture/ }));
    await screen.findByText("Déjà dedans");
    const yt = fake.client as ReturnType<typeof client>;
    const reads = yt.itemsOf.mock.calls.length;
    for (let i = 0; i < 3; i++) rerender(<PlaylistDialog theme={theme} open onClose={() => {}} />);
    expect(await screen.findByRole("checkbox", { name: /Voiture/ })).toBeChecked();
    expect(yt.itemsOf).toHaveBeenCalledTimes(reads);
  });
});

describe("PlaylistDialog: two Google accounts", () => {
  it("switches account, lists its playlists and adds with it; remembers account and playlist", async () => {
    useYtSession.setState({
      accounts: [
        { id: "A", title: "Alex", email: null, grant: null },
        { id: "B", title: "Yanik", email: null, grant: null },
      ],
    });
    const b = client("B");
    fake.clients = { B: b };
    const onClose = vi.fn();
    const { rerender } = render(<PlaylistDialog theme={theme} open onClose={onClose} />);
    await screen.findByText("Déjà dedans");
    fireEvent.click(screen.getByRole("button", { name: "Yanik" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /Sport/ }));
    expect(screen.queryByRole("checkbox", { name: /Voiture/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 3000 });
    expect(b.addItem.mock.calls).toEqual([["Q1", "tv"]]);
    expect((fake.client as ReturnType<typeof client>).addItem).not.toHaveBeenCalled();

    // Rouverte : même compte, même playlist cochée, le bouton Ajouter prêt.
    rerender(<PlaylistDialog theme={theme} open={false} onClose={onClose} />);
    rerender(<PlaylistDialog theme={theme} open onClose={onClose} />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Sport/ })).toBeChecked());
    expect(screen.getByRole("button", { name: "Yanik" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("PlaylistDialog: what a playlist holds", () => {
  it("shows its titles, then comes back to the list with the boxes as they were", async () => {
    const onClose = vi.fn();
    render(<PlaylistDialog theme={theme} open onClose={onClose} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: /Voiture/ }));
    const look = screen.getByRole("button", { name: "Voir les titres de Openings S/A" });
    await waitFor(() => expect(look).toBeEnabled());
    fireEvent.click(look);
    expect(await screen.findByText("Titre de P1")).toBeInTheDocument();
    expect(screen.getByText("LiSA")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
    // Escape steps back first; it closes from the list.
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(screen.getByRole("checkbox", { name: /Voiture/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Voir les titres de Openings S/A" })).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps its gestures from what it was opened in (the video)", async () => {
    const heard = vi.fn();
    render(
      // biome-ignore lint/a11y/noStaticElementInteractions: stands for the video
      // biome-ignore lint/a11y/useKeyWithClickEvents: same
      <div onClick={heard} onDoubleClick={heard} onPointerDown={heard} onPointerUp={heard}>
        <PlaylistDialog theme={theme} open onClose={() => {}} />
      </div>,
    );
    const box = await screen.findByRole("checkbox", { name: /Voiture/ });
    for (const fire of [fireEvent.pointerDown, fireEvent.pointerUp, fireEvent.click, fireEvent.doubleClick])
      fire(box);
    expect(box).toBeChecked();
    expect(heard).not.toHaveBeenCalled();
  });
});

describe("VideoActions", () => {
  it("bookmark by button and by Shift+M (M alone is the sound)", async () => {
    render(
      <div>
        <VideoActions theme={theme} shown />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Mettre en signet" }));
    expect(await screen.findByRole("button", { name: "Retirer le signet" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.keyDown(window, { key: "m" });
    await Promise.resolve();
    expect(Object.keys(await getBookmarks())).toEqual([theme.id]);
    fireEvent.keyDown(window, { key: "M", shiftKey: true });
    expect(await screen.findByRole("button", { name: "Mettre en signet" })).toBeInTheDocument();
    expect(await getBookmarks()).toEqual({});
  });
});
