import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { setCatalog } from "../db/actions";
import { db } from "../db/db";
import { useUi } from "../state/ui";
import { GamePage } from "./GamePage";

function theme(id: string): Theme {
  return {
    id,
    kind: "OP",
    anime: { title: `Anime ${id}`, anilistId: 1, franchise: id, cover: "c" },
    song: { title: `Song ${id}`, artists: ["x"] },
    sequence: 1,
    year: 2000,
    video: { url: `/v/${id}.webm`, duration: 90 },
    highlight: { start: 0, source: "default" },
    thumb: `/t/${id}.jpg`,
    popularity: { anilist: 1, score: 1 },
    wave: 1,
  };
}

const IDS = ["T1-OP1", "T2-OP1", "T3-OP1", "T4-OP1"];
const fixture: Catalog = {
  schemaVersion: 1,
  generatedAt: "x",
  waves: [1],
  aliases: {},
  themes: IDS.map(theme),
};
const titles = IDS.map((id) => `Song ${id}`);

async function currentTitle(): Promise<string> {
  const h1 = await screen.findByRole("heading", { level: 1 });
  return h1.textContent ?? "";
}

const tilesOf = (container: HTMLElement, tier: string) =>
  container.querySelectorAll(`[data-tier="${tier}"] [data-theme-id]`);

beforeEach(async () => {
  await db.delete();
  await db.open();
  setCatalog(loadCatalog(fixture));
  useUi.setState({ mode: "clip", clipPos: null, playing: false, videoError: false, toast: null, drag: null });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  // jsdom has no IntersectionObserver: the floating player is checked in e2e.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

// play/pause stay mocked after the test: the player's mount effect may still run after it ends.
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GamePage", () => {
  it("shows current opening title", async () => {
    render(<GamePage />);
    const title = await currentTitle();
    expect(titles).toContain(title);
    for (const other of titles.filter((t) => t !== title)) {
      expect(document.body.textContent).not.toContain(other);
    }
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 2, name: "Tier list" })).toBeInTheDocument();
  });

  it("keyboard rank then undo", async () => {
    const { container } = render(<GamePage />);
    const title = await currentTitle();

    fireEvent.keyDown(document.body, { key: "1" });
    const message = await screen.findByText(/en S$/);
    expect(message).toHaveTextContent(`« ${title} » en S`);
    await waitFor(() => expect(tilesOf(container, "S")).toHaveLength(1));
    await waitFor(async () => expect(await currentTitle()).not.toBe(title));

    const toast = message.parentElement as HTMLElement;
    fireEvent.click(within(toast).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(tilesOf(container, "S")).toHaveLength(0));
    await waitFor(async () => expect(await currentTitle()).toBe(title));
  });

  it("renders the tiers from the database: an added tier is a row and gets a digit", async () => {
    await db.tiers.update("S", { label: "Dieu" });
    await db.tiers.put({ id: "t-new", label: "Pépites", color: "violet", order: "a9" });
    const { container } = render(<GamePage />);
    const title = await currentTitle();
    expect(screen.getByRole("button", { name: "Classer en Pépites" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Classer en Dieu" })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "6" });
    expect(await screen.findByText(`« ${title} » en Pépites`)).toBeInTheDocument();
    await waitFor(() => expect(tilesOf(container, "t-new")).toHaveLength(1));
  });

  it("empty queue", async () => {
    await db.placements.bulkPut(
      IDS.map((id, i) => ({
        themeId: id,
        tier: "B" as const,
        order: `a${i}`,
        snapshot: { song: `Song ${id}`, anime: `Anime ${id}`, thumb: `/t/${id}.jpg` },
      })),
    );
    const { container } = render(<GamePage />);
    expect(await screen.findByText("Tout est classé pour l'instant")).toBeInTheDocument();
    expect(container.querySelector("video")).toBeNull();
    expect(tilesOf(container, "B")).toHaveLength(IDS.length);
    await act(async () => {});
  });
});
