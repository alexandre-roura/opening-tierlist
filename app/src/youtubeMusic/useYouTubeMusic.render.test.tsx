import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/db";
import { useUi } from "../state/ui";
import { useYouTubeMusic } from "./useYouTubeMusic";

vi.mock("./auth", async (orig) => ({
  ...(await orig<typeof import("./auth")>()),
  getToken: vi.fn(async () => "tok"),
}));
vi.mock("./sync", async (orig) => ({
  ...(await orig<typeof import("./sync")>()),
  syncPlaylist: vi.fn(async () => {
    await db.settings.put({ key: "ytPlaylist", value: "PL1" });
    return { playlistId: "PL1", added: 2, removed: 0, missing: 0 };
  }),
}));

function Row() {
  const { label, control } = useYouTubeMusic();
  return (
    <div>
      <span>{label}</span>
      {control}
    </div>
  );
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  useUi.setState({ toast: null });
});

describe("useYouTubeMusic", () => {
  it("names the top tiers, syncs, then offers to open the playlist", async () => {
    render(<Row />);
    expect(await screen.findByText("Playlist S et A")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ouvrir" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Synchroniser" }));
    await waitFor(() => expect(useUi.getState().toast?.text).toBe("Playlist à jour : 2 ajoutés"));
    expect(await screen.findByRole("link", { name: "Ouvrir" })).toHaveAttribute(
      "href",
      "https://music.youtube.com/playlist?list=PL1",
    );
  });
});
