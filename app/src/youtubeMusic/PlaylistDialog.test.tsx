import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import { db } from "../db/db";
import { useUi } from "../state/ui";
import type { YouTubeClient } from "./api";
import { PlaylistDialog } from "./PlaylistDialog";
import { useYtSession } from "./session";
import { getBookmarks } from "./store";
import { VideoActions } from "./VideoActions";

const fake = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("./session", async (orig) => {
  const real = await orig<typeof import("./session")>();
  return {
    ...real,
    connect: vi.fn(async () => fake.client as YouTubeClient),
    refreshPlaylists: vi.fn(async () => {
      const list = [
        { id: "P1", title: "Openings S/A", count: 38, privacy: "private" },
        { id: "P2", title: "Voiture", count: 112, privacy: "private" },
        { id: "P3", title: "Chill", count: 41, privacy: "private" },
      ];
      real.useYtSession.getState().setPlaylists(list);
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

function client() {
  return {
    itemsOf: vi.fn(async (id: string, videos: readonly string[]) =>
      id === "P3" && videos.includes("full") ? [{ itemId: "x", videoId: "full", position: 0 }] : [],
    ),
    addItem: vi.fn(async (id: string) => `item-${id}`),
    removeItem: vi.fn(async () => null),
    createPlaylist: vi.fn(async () => "P4"),
  };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  useUi.setState({ toast: null });
  useYtSession.setState({ playlists: null });
  fake.client = client();
});

describe("PlaylistDialog", () => {
  it("greys the playlists that already have it, adds to the checked ones, Annuler takes it back", async () => {
    const onClose = vi.fn();
    render(<PlaylistDialog theme={theme} open onClose={onClose} />);
    const chill = await screen.findByRole("checkbox", { name: /Chill/ });
    await waitFor(() => expect(chill).toBeDisabled());
    expect(screen.getByText("Déjà dedans")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Complète" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Openings S\/A/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Voiture/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter à 2 playlists" }));
    const yt = fake.client as ReturnType<typeof client>;
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(yt.addItem.mock.calls).toEqual([
      ["P1", "full"],
      ["P2", "full"],
    ]);
    const toast = useUi.getState().toast;
    expect(toast?.text).toBe("Idol ajouté à 2 playlists");
    await toast?.onUndo?.();
    expect(yt.removeItem).toHaveBeenCalledTimes(2);
  });

  it("shows the playlists it knows at once, and unchecks the one that turns out to have it", async () => {
    let answer = () => {};
    const wait = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const yt = fake.client as ReturnType<typeof client>;
    yt.itemsOf.mockImplementation(async (id) => {
      await wait;
      return id === "P3" ? [{ itemId: "x", videoId: "full", position: 0 }] : [];
    });
    useYtSession.setState({ playlists: [{ id: "P3", title: "Chill", count: 3, privacy: "private" }] });
    render(<PlaylistDialog theme={theme} open onClose={() => {}} />);
    const chill = screen.getByRole("checkbox", { name: /Chill/ });
    fireEvent.click(chill);
    expect(chill).toBeChecked();
    expect(screen.getByRole("button", { name: "Ajouter" })).toBeDisabled();
    answer();
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Chill/ })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Ajouter" })).toBeDisabled();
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
