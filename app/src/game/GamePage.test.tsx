import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { CRITERIA } from "../content/media";
import { setCatalog } from "../db/actions";
import { db } from "../db/db";
import { EVENING_GAP_MS } from "../domain/evening";
import { saveSetting } from "../settings/settings";
import { useUi } from "../state/ui";
import { RouteError } from "../ui/RouteError";
import { GamePage } from "./GamePage";
import { UndoToast } from "./UndoToast";

// Set by a test: the next ensureCurrent() rejects (IndexedDB blocked, say).
const failEnsure = vi.hoisted(() => ({ on: false }));
vi.mock("../db/actions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db/actions")>();
  return {
    ...actual,
    ensureCurrent: () =>
      failEnsure.on ? Promise.reject(new Error("IndexedDB blocked")) : actual.ensureCurrent(),
  };
});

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
  // The render that showed it came from IndexedDB, outside act: its effects (the store subscriptions among them)
  // may not have run yet, and a click right now would be missed by the card.
  await act(async () => {});
  return h1.textContent ?? "";
}

/** The page at /partie in a memory router, with the navigation `state` given (none by default). */
function renderGame(state: unknown = null, strict = false) {
  const page = (
    <>
      <GamePage />
      <UndoToast />
    </>
  );
  const router = createMemoryRouter([{ path: "/partie", element: page }], {
    initialEntries: [{ pathname: "/partie", state }],
  });
  const app = <RouterProvider router={router} />;
  return { ...render(strict ? <StrictMode>{app}</StrictMode> : app), router };
}

const tilesOf = (container: HTMLElement, tier: string) =>
  container.querySelectorAll(`[data-tier="${tier}"] [data-theme-id]`);

beforeEach(async () => {
  localStorage.clear();
  await db.delete();
  await db.open();
  setCatalog(loadCatalog(fixture));
  useUi.setState({
    mode: "clip",
    positions: {},
    playing: false,
    videoError: false,
    toast: null,
    drag: null,
    editingTiers: false,
    replay: null,
    review: null,
    markedHere: null,
    returning: null,
    ratingOpen: false,
    noteShownFor: null,
  });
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
  failEnsure.on = false;
});

describe("GamePage", () => {
  it("uses saved settings", async () => {
    await saveSetting("clipLen", 15);
    await saveSetting("startMode", "intro");
    renderGame();
    await currentTitle();
    expect(screen.getByRole("button", { name: "Intro" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows current opening title", async () => {
    renderGame();
    const title = await currentTitle();
    expect(titles).toContain(title);
    for (const other of titles.filter((t) => t !== title)) {
      expect(document.body.textContent).not.toContain(other);
    }
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 2, name: "Tier list" })).toBeInTheDocument();
  });

  it("keyboard rank then undo", async () => {
    const { container } = renderGame();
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
    const { container } = renderGame();
    const title = await currentTitle();
    expect(screen.getByRole("button", { name: "Classer en Pépites" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Classer en Dieu" })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "6" });
    expect(await screen.findByText(`« ${title} » en Pépites`)).toBeInTheDocument();
    await waitFor(() => expect(tilesOf(container, "t-new")).toHaveLength(1));
  });

  it("Ctrl+Shift+Z ranks again and brings the same next opening", async () => {
    const { container } = renderGame();
    const { current } = await rankWith(container, "2", "A");
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    await waitFor(() => expect(tilesOf(container, "A")).toHaveLength(0));
    await screen.findByText("Annulé");
    fireEvent.keyDown(document.body, { key: "Z", ctrlKey: true, shiftKey: true });
    await screen.findByText("Rétabli");
    await waitFor(() => expect(tilesOf(container, "A")).toHaveLength(1));
    await waitFor(async () => expect(await currentTitle()).toBe(current));
  });

  it("a redo that fails shows « Rétablissement impossible »", async () => {
    renderGame();
    await currentTitle();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const tx = vi.spyOn(db, "transaction").mockRejectedValueOnce(new Error("bloquée"));
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    expect(await screen.findByText("Rétablissement impossible")).toBeInTheDocument();
    tx.mockRestore();
    error.mockRestore();
  });

  it("redo while another opening is replayed: the replay goes on, the way back is the next opening", async () => {
    const { container } = renderGame();
    const { ranked: replayed } = await rankWith(container, "1", "S");
    const { ranked, current } = await rankWith(container, "2", "A");
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    await waitFor(async () => expect(await currentTitle()).toBe(ranked));
    await clickTile(container, "S", replayed);
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    await waitFor(() => expect(tilesOf(container, "A")).toHaveLength(1));
    expect(await currentTitle()).toBe(replayed);
    expect(useUi.getState().replay).not.toBeNull();
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(async () => expect(await currentTitle()).toBe(current));
  });

  it("undo then redo of the rank of the opening replayed: back to the game, on the next opening", async () => {
    const { container } = renderGame();
    const { ranked, current } = await rankWith(container, "2", "A");
    await clickTile(container, "A", ranked);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    await waitFor(() => expect(useUi.getState().replay).toBeNull());
    await waitFor(async () => expect(await currentTitle()).toBe(ranked));
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    await waitFor(async () => expect(await currentTitle()).toBe(current));
    expect(useUi.getState().replay).toBeNull();
    expect(tilesOf(container, "A")).toHaveLength(1);
  });

  it("redo of a move follows the replayed opening", async () => {
    const { container } = renderGame();
    const { ranked } = await rankWith(container, "2", "A");
    await clickTile(container, "A", ranked);
    fireEvent.keyDown(document.body, { key: "3" });
    await waitFor(() => expect(tilesOf(container, "B")).toHaveLength(1));
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    await waitFor(() => expect(tilesOf(container, "A")).toHaveLength(1));
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    await waitFor(() => expect(tilesOf(container, "B")).toHaveLength(1));
    await waitFor(() => expect(screen.getByText(/^Réécoute/).parentElement).toHaveTextContent("B"));
    expect(await currentTitle()).toBe(ranked);
  });

  it("a Ctrl+Z that fails shows « Annulation impossible », as the toast's button", async () => {
    const { container } = renderGame();
    await currentTitle();
    fireEvent.keyDown(document.body, { key: "1" });
    await screen.findByText(/en S$/);
    await waitFor(() => expect(tilesOf(container, "S")).toHaveLength(1));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const tx = vi.spyOn(db, "transaction").mockRejectedValueOnce(new Error("bloquée"));
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(await screen.findByText("Annulation impossible")).toBeInTheDocument();
    expect(tilesOf(container, "S")).toHaveLength(1);
    tx.mockRestore();
    error.mockRestore();
  });

  it("shortcuts do nothing until the page has synced (an early Ctrl+Z does not undo)", async () => {
    const { ensureCurrent, rank } = await import("../db/actions");
    const first = (await ensureCurrent()) as string;
    await rank(first, "S");
    renderGame();
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "2" });
    await currentTitle();
    await act(async () => {});
    expect((await db.placements.get(first))?.tier).toBe("S");
    expect(await db.placements.count()).toBe(1);
    expect(useUi.getState().toast).toBeNull();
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
    const { container } = renderGame();
    expect(await screen.findByText("Tout est classé pour l'instant")).toBeInTheDocument();
    // the page keeps one h1: the empty message takes the title's place
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tout est classé pour l'instant");
    expect(container.querySelector("video")).toBeNull();
    expect(tilesOf(container, "B")).toHaveLength(IDS.length);
    await act(async () => {});
  });

  it("a failed start shows the route's error screen, not a blank page", async () => {
    failEnsure.on = true;
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const router = createMemoryRouter(
      [{ path: "/partie", element: <GamePage />, errorElement: <RouteError /> }],
      {
        initialEntries: ["/partie"],
      },
    );
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole("button", { name: "Recharger" })).toBeInTheDocument();
    quiet.mockRestore();
  });
});

const rowIds = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-tier]")].map((r) => r.getAttribute("data-tier"));

async function enterEdit() {
  const page = renderGame();
  await currentTitle();
  fireEvent.click(screen.getByRole("button", { name: "Modifier les tiers" }));
  return page;
}

describe("GamePage: editing the tiers", () => {
  it("the edit button sits by the heading and toggles to « Terminé »", async () => {
    await enterEdit();
    expect(useUi.getState().editingTiers).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Terminé" }));
    expect(useUi.getState().editingTiers).toBe(false);
    expect(screen.getByRole("button", { name: "Modifier les tiers" })).toBeInTheDocument();
  });

  it("rename S to GOAT: the row shows GOAT, and « Classer en GOAT » out of edit mode", async () => {
    const { container } = await enterEdit();
    const field = screen.getByRole("textbox", { name: "Nom du tier S" });
    fireEvent.change(field, { target: { value: "GOAT" } });
    fireEvent.blur(field);
    await waitFor(async () => expect((await db.tiers.get("S"))?.label).toBe("GOAT"));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Nom du tier GOAT" })).toHaveValue("GOAT"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Terminé" }));
    const label = screen.getByRole("button", { name: "Classer en GOAT" });
    expect(label).toHaveTextContent("GOAT");
    expect(container.querySelector('[data-tier="S"]')).toContainElement(label);
  });

  it("add a tier: a « Nouveau » row at the bottom, first unused colour, its field focused", async () => {
    const { container } = await enterEdit();
    fireEvent.click(screen.getByRole("button", { name: /Ajouter un tier/ }));
    const field = await screen.findByRole("textbox", { name: "Nom du tier Nouveau" });
    await waitFor(() => expect(field).toHaveFocus());
    const ids = rowIds(container);
    expect(ids).toHaveLength(6);
    const added = await db.tiers.get(ids[5] as string);
    expect(added).toMatchObject({ label: "Nouveau", color: "violet" });
  });

  it("10 tiers at most: the add button is disabled with its reason", async () => {
    for (let i = 0; i < 5; i++)
      await db.tiers.put({ id: `t-${i}`, label: `T${i}`, color: "grey", order: `b${i}` });
    await enterEdit();
    const add = screen.getByRole("button", { name: /Ajouter un tier/ });
    expect(add).toBeDisabled();
    // the reason is for screen readers (and a tooltip) only
    expect(add).toHaveAccessibleDescription("10 tiers maximum");
    expect(add).toHaveAttribute("title", "10 tiers maximum");
  });

  it("Monter / Descendre change the order", async () => {
    const { container } = await enterEdit();
    expect(screen.getByRole("button", { name: "Monter S" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Descendre D" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Descendre S" }));
    await waitFor(() => expect(rowIds(container)).toEqual(["A", "S", "B", "C", "D"]));
    fireEvent.click(screen.getByRole("button", { name: "Monter C" }));
    await waitFor(() => expect(rowIds(container)).toEqual(["A", "S", "C", "B", "D"]));
  });

  it("change a tier's colour from the palette", async () => {
    const { container } = await enterEdit();
    fireEvent.click(screen.getByRole("button", { name: "Couleur de A" }));
    const group = screen.getByRole("radiogroup", { name: "Couleur de A" });
    expect(within(group).getAllByRole("radio")).toHaveLength(10);
    expect(within(group).getByRole("radio", { name: "orange" })).toBeChecked();
    fireEvent.click(within(group).getByRole("radio", { name: "turquoise" }));
    await waitFor(async () => expect((await db.tiers.get("A"))?.color).toBe("teal"));
    expect(screen.queryByRole("radiogroup")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Terminé" }));
    const row = container.querySelector('[data-tier="A"]') as HTMLElement;
    await waitFor(() => expect(row.style.getPropertyValue("--c")).toBe("var(--tier-teal)"));
  });

  it("delete a tier that has openings, then Annuler restores it", async () => {
    const { container } = await enterEdit();
    // ranking still works from the store while editing: put an opening in A first
    const title = await currentTitle();
    fireEvent.click(screen.getByRole("button", { name: "Terminé" }));
    fireEvent.click(screen.getByRole("button", { name: "Classer en A" }));
    await waitFor(() => expect(tilesOf(container, "A")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Modifier les tiers" }));

    fireEvent.click(screen.getByRole("button", { name: "Supprimer A" }));
    const message = await screen.findByText("Tier « A » supprimé");
    await waitFor(() => expect(rowIds(container)).toEqual(["S", "B", "C", "D"]));
    expect(tilesOf(container, "B")).toHaveLength(1);
    fireEvent.click(within(message.parentElement as HTMLElement).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(rowIds(container)).toEqual(["S", "A", "B", "C", "D"]));
    expect(tilesOf(container, "A")).toHaveLength(1);
    expect(tilesOf(container, "A")[0]?.textContent).toContain(title);
  });

  it("Supprimer puts the focus on the label field of the tier that took its tiles", async () => {
    await enterEdit();
    fireEvent.click(screen.getByRole("button", { name: "Supprimer B" }));
    const c = screen.getByRole("textbox", { name: "Nom du tier C" }) as HTMLInputElement;
    await waitFor(() => expect(c).toHaveFocus());
    // focused, not selected (only a fresh tier's « Nouveau » is selected)
    expect(c.selectionStart).toBe(c.selectionEnd);
    // the last tier hands over to the one above
    fireEvent.click(screen.getByRole("button", { name: "Supprimer D" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Nom du tier C" })).toHaveFocus());
  });

  it("the only tier left cannot be deleted", async () => {
    await db.tiers.bulkDelete(["A", "B", "C", "D"]);
    await enterEdit();
    expect(screen.getByRole("button", { name: "Supprimer S" })).toBeDisabled();
  });

  it("« 1 » does not rank while editing; Escape leaves edit mode", async () => {
    const { container } = await enterEdit();
    fireEvent.keyDown(document.body, { key: "1" });
    await act(async () => {});
    expect(tilesOf(container, "S")).toHaveLength(0);
    expect(useUi.getState().toast).toBeNull();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(useUi.getState().editingTiers).toBe(false);
    expect(screen.getByRole("button", { name: "Modifier les tiers" })).toBeInTheDocument();
  });

  it("opens in tier edit mode from settings, then forgets the request", async () => {
    const { router } = renderGame({ editTiers: true });
    expect(await screen.findByRole("button", { name: "Terminé" })).toBeInTheDocument();
    expect(useUi.getState().editingTiers).toBe(true);
    await waitFor(() => expect(router.state.location.state).toBeNull());
    expect(router.state.location.pathname).toBe("/partie");
  });

  it("the edit request survives StrictMode's double mount", async () => {
    renderGame({ editTiers: true }, true);
    expect(await screen.findByRole("button", { name: "Terminé" })).toBeInTheDocument();
    await act(async () => {});
    expect(useUi.getState().editingTiers).toBe(true);
  });

  it("without the request, the page opens out of edit mode", async () => {
    renderGame();
    expect(await screen.findByRole("button", { name: "Modifier les tiers" })).toBeInTheDocument();
  });

  it("leaving the page leaves edit mode", async () => {
    const { unmount } = await enterEdit();
    unmount();
    expect(useUi.getState().editingTiers).toBe(false);
  });
});

/** Ranks the current opening with `key`: resolves to its title and the next current one's. */
async function rankWith(container: HTMLElement, key: string, tier: string) {
  const ranked = await currentTitle();
  fireEvent.keyDown(document.body, { key });
  await waitFor(() => expect(tilesOf(container, tier)).toHaveLength(1));
  await waitFor(async () => expect(await currentTitle()).not.toBe(ranked));
  return { ranked, current: await currentTitle() };
}

async function clickTile(container: HTMLElement, tier: string, title: string) {
  fireEvent.click(tilesOf(container, tier)[0] as HTMLElement);
  await waitFor(async () => expect(await currentTitle()).toBe(title));
}

/** Ranks the current opening with `key`, then clicks its tile: resolves to the replayed and current titles. */
async function replayAfterRank(container: HTMLElement, key: string, tier: string) {
  const titles = await rankWith(container, key, tier);
  await clickTile(container, tier, titles.ranked);
  return titles;
}

const banner = () => screen.getByText(/^Réécoute · classé en/).closest("p") as HTMLElement;

describe("GamePage: replay a ranked opening", () => {
  it("click tile starts replay", async () => {
    const { container } = renderGame();
    const { ranked, current } = await replayAfterRank(container, "2", "A");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(ranked);
    expect(banner()).toHaveTextContent("Réécoute · classé en A");
    expect(within(banner()).getByRole("button", { name: "Retour à la partie" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Passer" })).toBeNull();
    expect(document.body.textContent).not.toContain(current);
    expect(tilesOf(container, "A")[0]).toHaveAttribute("data-replaying");
    expect(useUi.getState().mode).toBe("clip");
    for (const name of ["Intro", "Extrait", "Complet"]) {
      expect(screen.getByRole("button", { name })).toBeEnabled();
    }
  });

  it("replays in the version of the settings, then gives the game its own back", async () => {
    await saveSetting("startMode", "full");
    const { container } = renderGame();
    const { ranked } = await rankWith(container, "2", "A");
    fireEvent.click(screen.getByRole("button", { name: "Intro" }));
    await clickTile(container, "A", ranked);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Complet" })).toHaveAttribute("aria-pressed", "true"),
    );
    fireEvent.click(within(banner()).getByRole("button", { name: "Retour à la partie" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Intro" })).toHaveAttribute("aria-pressed", "true"),
    );
  });

  it("key 2 during replay moves the replayed tile to A, current untouched", async () => {
    const { container } = renderGame();
    const { ranked, current } = await replayAfterRank(container, "1", "S");
    const currentId = IDS[titles.indexOf(current)] as string;
    fireEvent.keyDown(document.body, { key: "2" });
    await waitFor(() => expect(tilesOf(container, "A")).toHaveLength(1));
    expect(tilesOf(container, "S")).toHaveLength(0);
    expect(await screen.findByText(`« ${ranked} » déplacé en A`)).toBeInTheDocument();
    expect(await db.placements.get(currentId)).toBeUndefined();
    expect(await db.placements.count()).toBe(1);
    expect((await db.meta.get("queue"))?.value.current).toBe(currentId);
    // still replaying, and the banner follows the new tier
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(ranked);
    await waitFor(() => expect(banner()).toHaveTextContent("Réécoute · classé en A"));
  });

  it("Retour restores current with its mode and time", async () => {
    const { container } = renderGame();
    const { ranked, current } = await rankWith(container, "2", "A");
    const video = container.querySelector("video") as HTMLVideoElement;
    let at = 0;
    Object.defineProperty(video, "currentTime", {
      configurable: true,
      get: () => at,
      set: (t: number) => {
        at = t;
      },
    });
    Object.defineProperty(video, "duration", { configurable: true, value: 90 });
    fireEvent.loadedMetadata(video);
    fireEvent.click(screen.getByRole("button", { name: "Complet" }));
    at = 42;

    await clickTile(container, "A", ranked);
    expect(useUi.getState().mode).toBe("clip");
    fireEvent.loadedMetadata(video);
    expect(at).toBe(0);
    at = 12;

    // the current opening comes back in the same <video>, in its version and at its time
    fireEvent.click(screen.getByRole("button", { name: "Retour à la partie" }));
    await waitFor(async () => expect(await currentTitle()).toBe(current));
    expect(container.querySelector("video")).toBe(video);
    expect(useUi.getState().replay).toBeNull();
    expect(useUi.getState().mode).toBe("full");
    fireEvent.loadedMetadata(video);
    expect(at).toBe(42);
    expect(screen.getByRole("button", { name: "Passer" })).toBeInTheDocument();
    expect(screen.queryByText(/^Réécoute/)).toBeNull();
    expect(await db.placements.count()).toBe(1);
    expect(await db.skipped.count()).toBe(0);
  });

  it("Retour brings back the positions the current opening had before the replay", async () => {
    const { container } = renderGame();
    const { ranked } = await rankWith(container, "2", "A");
    useUi.setState({ positions: { intro: 4 } });
    await clickTile(container, "A", ranked);
    expect(useUi.getState().positions).toEqual({});
    useUi.setState({ positions: { full: 70 } });
    fireEvent.click(screen.getByRole("button", { name: "Retour à la partie" }));
    await waitFor(() => expect(useUi.getState().replay).toBeNull());
    await act(async () => {});
    expect(useUi.getState().positions).toEqual({ intro: 4 });
  });

  it("Escape ends replay", async () => {
    const { container } = renderGame();
    const { current } = await replayAfterRank(container, "2", "A");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(async () => expect(await currentTitle()).toBe(current));
    expect(useUi.getState().replay).toBeNull();
    expect(tilesOf(container, "A")[0]).not.toHaveAttribute("data-replaying");
  });

  it("asked by the Liste: opens on the replay, then forgets the request; Retour plays the current one", async () => {
    const placed = { tier: "B", order: "a0", snapshot: { song: "x", anime: "x", thumb: "x" } };
    await db.placements.put({ themeId: "T2-OP1", ...placed });
    const { router } = renderGame({ replay: "T2-OP1" }, true);
    expect(await currentTitle()).toBe("Song T2-OP1");
    expect(banner()).toHaveTextContent("Réécoute · classé en B");
    expect(router.state.location.state).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retour à la partie" }));
    await waitFor(async () => expect(await currentTitle()).not.toBe("Song T2-OP1"));
    expect(screen.getByRole("button", { name: "Passer" })).toBeInTheDocument();
    expect(await db.placements.count()).toBe(1);
  });

  it("asked by the Liste for an opening not ranked any more, or unknown: the game, no replay", async () => {
    for (const replay of ["T2-OP1", "retiré-OP1"]) {
      const { unmount } = renderGame({ replay });
      expect(titles).toContain(await currentTitle());
      await waitFor(() => expect(useUi.getState().replay).toBeNull());
      expect(screen.queryByText(/^Réécoute/)).toBeNull();
      unmount();
    }
  });

  it("ArrowRight ends replay without skipping", async () => {
    const { container } = renderGame();
    const { current } = await replayAfterRank(container, "2", "A");
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await waitFor(async () => expect(await currentTitle()).toBe(current));
    expect(await db.skipped.count()).toBe(0);
  });

  it("undo removing replayed tile ends replay", async () => {
    const { container } = renderGame();
    const { ranked } = await rankWith(container, "2", "A");
    // the opening waiting during the replay was in Complet
    fireEvent.click(screen.getByRole("button", { name: "Complet" }));
    await clickTile(container, "A", ranked);
    fireEvent.click(screen.getByRole("button", { name: "Intro" }));
    const video = container.querySelector("video") as HTMLVideoElement;
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const plays = play.mock.calls.length;

    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    await waitFor(() => expect(tilesOf(container, "A")).toHaveLength(0));
    await waitFor(() => expect(useUi.getState().replay).toBeNull());
    // the undone rank put that opening back as the current one: it keeps playing as it was, nothing restored
    await waitFor(async () => expect(await currentTitle()).toBe(ranked));
    await act(async () => {});
    expect(screen.queryByText(/^Réécoute/)).toBeNull();
    expect(useUi.getState().mode).toBe("intro");
    expect(useUi.getState().returning).toBeNull();
    expect(container.querySelector("video")).toBe(video);
    expect(play.mock.calls.length).toBe(plays);
  });

  it("Retour keeps a paused opening paused, and a playing one playing", async () => {
    const { container } = renderGame();
    const { ranked, current } = await rankWith(container, "2", "A");
    const play = vi.mocked(HTMLMediaElement.prototype.play);

    useUi.setState({ playing: false });
    await clickTile(container, "A", ranked);
    let plays = play.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Retour à la partie" }));
    await waitFor(async () => expect(await currentTitle()).toBe(current));
    await act(async () => {});
    expect(play.mock.calls.length).toBe(plays);
    expect(screen.getByRole("button", { name: "Lecture" })).toBeInTheDocument();

    useUi.setState({ playing: true });
    await clickTile(container, "A", ranked);
    plays = play.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Retour à la partie" }));
    await waitFor(async () => expect(await currentTitle()).toBe(current));
    await act(async () => {});
    expect(play.mock.calls.length).toBeGreaterThan(plays);
  });

  it("a tier-letter click moves the replayed tile; while editing the tiers a tile click does nothing", async () => {
    const { container } = renderGame();
    const { ranked } = await replayAfterRank(container, "2", "A");
    fireEvent.click(screen.getByRole("button", { name: "Déplacer en C" }));
    await waitFor(() => expect(tilesOf(container, "C")).toHaveLength(1));
    expect(await db.placements.count()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Retour à la partie" }));
    await waitFor(() => expect(useUi.getState().replay).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Modifier les tiers" }));
    fireEvent.click(tilesOf(container, "C")[0] as HTMLElement);
    await act(async () => {});
    expect(useUi.getState().replay).toBeNull();
    expect(await currentTitle()).not.toBe(ranked);
  });

  it("the banner follows a renamed tier", async () => {
    const { container } = renderGame();
    await replayAfterRank(container, "2", "A");
    await db.tiers.update("A", { label: "Top" });
    await waitFor(() => expect(banner()).toHaveTextContent("Réécoute · classé en Top"));
  });
});

describe("GamePage: notes", () => {
  const radio = (criterion: string, score: string) =>
    within(screen.getByRole("radiogroup", { name: criterion })).getByRole("radio", { name: score });

  const showNote = () => fireEvent.click(screen.getByRole("button", { name: "Afficher la note" }));

  it("Noter opens the notes; the revealed suggestion marks its tier letter and stays once closed", async () => {
    renderGame();
    await currentTitle();
    const noter = screen.getByRole("button", { name: "Noter" });
    expect(noter).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(noter);
    expect(noter).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("dialog", { name: "Notes" })).toBeInTheDocument();

    fireEvent.click(radio("Musicalité", "4"));
    fireEvent.click(radio("Visuel", "4"));
    await waitFor(async () => expect((await db.ratings.toArray())[0]?.scores).toEqual({ 1: 4, 4: 4 }));
    expect(screen.queryByRole("button", { name: /suggéré/ })).toBeNull();
    showNote();
    expect(await screen.findByRole("button", { name: "Classer en A (suggéré)" })).toHaveAttribute(
      "data-suggested",
    );
    expect(screen.getByRole("button", { name: "Classer en S" })).not.toHaveAttribute("data-suggested");

    await waitFor(() => expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(noter);
    expect(screen.getByRole("button", { name: "Classer en A (suggéré)" })).toBeInTheDocument();
  });

  it("a complete note pulses the suggested letter once, and ranks nothing", async () => {
    renderGame();
    await currentTitle();
    fireEvent.click(screen.getByRole("button", { name: "Noter" }));
    const [last, ...first] = [...CRITERIA].reverse();
    for (const c of first) fireEvent.click(radio(c.short, "4"));
    // four of five: nothing on the board hints at the note yet
    await waitFor(async () =>
      expect(Object.keys((await db.ratings.toArray())[0]?.scores ?? {})).toHaveLength(4),
    );
    expect(screen.queryByRole("button", { name: /suggéré/ })).toBeNull();
    fireEvent.click(radio(last?.short ?? "", "4"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Classer en A (suggéré)" })).toHaveAttribute("data-pulse"),
    );
    expect(await db.placements.count()).toBe(0);
    // it stops on its own, and a re-render does not start it again
    await waitFor(
      () =>
        expect(screen.getByRole("button", { name: "Classer en A (suggéré)" })).not.toHaveAttribute(
          "data-pulse",
        ),
      {
        timeout: 3000,
      },
    );
    // the note points elsewhere while complete: it pulses again, on the new tier
    fireEvent.click(radio(last?.short ?? "", "1"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Classer en B (suggéré)" })).toHaveAttribute("data-pulse"),
    );
    expect(await db.placements.count()).toBe(0);
  });

  it("the video keeps playing while rating", async () => {
    renderGame();
    await currentTitle();
    act(() => useUi.setState({ playing: true }));
    // Let the player finish loading the opening (its own pause calls) before counting.
    await act(() => new Promise((r) => setTimeout(r, 100)));
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    const before = pause.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Noter" }));
    fireEvent.click(radio("Émotions", "5"));
    await waitFor(() => expect(radio("Émotions", "5")).toHaveAttribute("aria-checked", "true"));
    expect(pause.mock.calls.length).toBe(before);
    expect(useUi.getState().playing).toBe(true);
  });

  it("N toggles the notes; digits inside them rate, they do not rank", async () => {
    const { container } = renderGame();
    await currentTitle();
    fireEvent.keyDown(document.body, { key: "n" });
    const dialog = screen.getByRole("dialog", { name: "Notes" });
    // the focus goes to the first criterion: « 2 » rates it
    await waitFor(() => expect(document.activeElement).toBe(radio("Musicalité", "1")));
    fireEvent.keyDown(document.activeElement as Element, { key: "2", code: "Digit2" });
    await waitFor(() => expect(radio("Musicalité", "2")).toHaveAttribute("aria-checked", "true"));
    expect(tilesOf(container, "A")).toHaveLength(0);
    fireEvent.keyDown(document.activeElement as Element, { key: "n" });
    expect(dialog).not.toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "N" });
    expect(screen.getByRole("dialog", { name: "Notes" })).toBeInTheDocument();
  });

  it("ranking closes the notes; they are kept for a replay of that opening", async () => {
    const { container } = renderGame();
    const title = await currentTitle();
    fireEvent.click(screen.getByRole("button", { name: "Noter" }));
    fireEvent.click(radio("Musicalité", "1"));
    showNote();
    await screen.findByRole("button", { name: "Classer en D (suggéré)" });

    fireEvent.click(screen.getByRole("button", { name: "Classer en B" }));
    await waitFor(() => expect(tilesOf(container, "B")).toHaveLength(1));
    await waitFor(async () => expect(await currentTitle()).not.toBe(title));
    expect(screen.queryByRole("dialog")).toBeNull();
    // the next opening has no notes: no letter is marked
    expect(screen.queryByRole("button", { name: /suggéré/ })).toBeNull();

    await clickTile(container, "B", title);
    expect(await screen.findByRole("button", { name: "Déplacer en D (suggéré)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Noter" }));
    await waitFor(() => expect(radio("Musicalité", "1")).toHaveAttribute("aria-checked", "true"));
  });

  it("Escape closes the notes before it ends a replay", async () => {
    const { container } = renderGame();
    await replayAfterRank(container, "2", "A");
    fireEvent.click(screen.getByRole("button", { name: "Noter" }));
    screen.getByRole("button", { name: "Fermer" }).focus();
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(useUi.getState().replay).not.toBeNull();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(useUi.getState().replay).toBeNull();
  });
});

describe("GamePage, a new evening", () => {
  const placed = (themeId: string, placedAt?: number) => ({
    themeId,
    tier: "S",
    order: `a${themeId[1]}`,
    snapshot: { song: `Song ${themeId}`, anime: "x", thumb: "" },
    ...(placedAt === undefined ? {} : { placedAt }),
  });
  /** T1 then T2 ranked, the last one `ago` milliseconds ago. */
  async function ranked(ago: number) {
    const at = Date.now() - ago;
    const rows = [placed("T1-OP1", at - 1000), placed("T2-OP1", at)];
    await db.placements.bulkPut(rows);
    await db.journal.bulkAdd(
      rows.map(({ themeId, tier, order, placedAt = 0 }) => ({
        id: themeId,
        action: themeId,
        at: placedAt,
        kind: "rank" as const,
        themeId,
        from: null,
        to: { tier, order, placedAt },
      })),
    );
  }
  const resume = () => screen.findByRole("button", { name: "Reprendre" });
  const inGame = () => screen.findByRole("button", { name: "Passer" });
  const noScreen = () => expect(screen.queryByRole("button", { name: "Reprendre" })).toBeNull();

  it("shows the last ranked openings, no video, and nothing of the one that waits", async () => {
    await ranked(EVENING_GAP_MS);
    const { container } = renderGame(null, true);
    await resume();
    expect(
      [...container.querySelectorAll("[data-theme-id]")].map((t) => t.getAttribute("data-theme-id")),
    ).toEqual(["T2-OP1", "T1-OP1"]);
    expect(container.querySelector("video")).toBeNull();
    expect(container.innerHTML).not.toMatch(/T[34]-OP1/);
  });

  it("ignores the game's keys, then resumes with Enter or Space", async () => {
    for (const key of ["Enter", " "]) {
      localStorage.clear();
      await db.placements.clear();
      await db.journal.clear();
      await ranked(EVENING_GAP_MS);
      const before = await db.meta.get("queue");
      const { unmount } = renderGame();
      await resume();
      for (const k of ["s", "1", "ArrowRight", "n", "f", "i", "Escape"])
        fireEvent.keyDown(document.body, { key: k });
      fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
      await act(async () => {});
      await resume();
      expect(await db.journal.count()).toBe(2);
      if (before) expect(await db.meta.get("queue")).toEqual(before);
      fireEvent.keyDown(document.body, { key });
      await inGame();
      noScreen();
      unmount();
    }
  });

  it("does not come back in the same evening, even when nothing was ranked since", async () => {
    await ranked(EVENING_GAP_MS * 5);
    const first = renderGame();
    fireEvent.click(await resume());
    await inGame();
    first.unmount();
    renderGame();
    await inGame();
    noScreen();
  });

  it("comes back when it was left without resuming", async () => {
    await ranked(EVENING_GAP_MS);
    const first = renderGame(null, true);
    await resume();
    first.unmount();
    renderGame(null, true);
    await resume();
  });

  it("stays away: first visit, recent action, edit request, nothing left to play", async () => {
    const first = renderGame();
    await inGame();
    noScreen();
    first.unmount();

    localStorage.clear();
    await ranked(EVENING_GAP_MS - 60_000);
    const second = renderGame();
    await inGame();
    noScreen();
    second.unmount();

    localStorage.clear();
    await db.journal.clear();
    await ranked(EVENING_GAP_MS);
    const third = renderGame({ editTiers: true });
    await screen.findByRole("button", { name: "Terminé" });
    noScreen();
    third.unmount();

    localStorage.clear();
    await db.placements.bulkPut([placed("T3-OP1", 1), placed("T4-OP1", 1)]);
    renderGame();
    await screen.findByText("Tout est classé pour l'instant");
    noScreen();
  });

  it("without any date, goes straight to the game", async () => {
    await db.placements.bulkPut([placed("T1-OP1"), placed("T2-OP1")]);
    renderGame();
    await inGame();
    noScreen();
  });

  it("keeps an opening removed from the catalogue", async () => {
    await ranked(EVENING_GAP_MS);
    await db.placements.put({ ...placed("T9-OP1", Date.now() - EVENING_GAP_MS), tier: "A" });
    renderGame();
    await resume();
    expect(screen.getByRole("img", { name: /Song T9-OP1.*retiré du catalogue/ })).toBeInTheDocument();
  });

  it("comes back on a tab left open, unless an opening is playing", async () => {
    await ranked(60_000);
    renderGame();
    await inGame();
    const later = Date.now() + EVENING_GAP_MS;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    try {
      act(() => useUi.setState({ playing: true }));
      fireEvent.focus(window);
      noScreen();
      act(() => useUi.setState({ playing: false }));
      fireEvent.focus(window);
      await resume();
    } finally {
      clock.mockRestore();
    }
  });
});

describe("GamePage: à revoir", () => {
  const card = () => screen.getByRole("heading", { level: 1 });
  const reviewButton = () => screen.findByRole("button", { name: "Réécouter les openings à revoir" });

  it("V marks the opening on screen, which keeps its mark once ranked", async () => {
    const { container } = renderGame();
    const title = await currentTitle();
    fireEvent.keyDown(document.body, { key: "v" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "À revoir" })).toHaveAttribute("aria-pressed", "true"),
    );
    expect(screen.getByText(`« ${title} » à revoir`)).toBeInTheDocument();
    // Not ranked yet: nothing to replay.
    expect(screen.queryByRole("button", { name: "Réécouter les openings à revoir" })).toBeNull();
    fireEvent.keyDown(document.body, { key: "3" });
    await waitFor(() => expect(tilesOf(container, "B")[0]).toHaveAttribute("data-flagged"));
    expect(await reviewButton()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "À revoir" })).toHaveAttribute("aria-pressed", "false");
  });

  it("reviews one after the other: → keeps the mark, Garder takes it off, then back to the game", async () => {
    const { container } = renderGame();
    const marked: string[] = [];
    for (const n of [1, 2]) {
      marked.push(await currentTitle());
      fireEvent.keyDown(document.body, { key: "v" });
      fireEvent.keyDown(document.body, { key: "3" });
      await waitFor(() => expect(tilesOf(container, "B")).toHaveLength(n));
      await waitFor(() => expect(card()).not.toHaveTextContent(marked[n - 1] as string));
    }
    const current = await currentTitle();
    fireEvent.click(await reviewButton());
    await waitFor(() => expect(card()).toHaveTextContent(marked[0] as string));
    expect(screen.getByText(/^À revoir · classé en/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Réécouter les openings à revoir" })).toBeNull();
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await waitFor(() => expect(card()).toHaveTextContent(marked[1] as string));
    fireEvent.click(await screen.findByRole("button", { name: "Garder en B" }));
    await waitFor(() => expect(card()).toHaveTextContent(current));
    await waitFor(() => expect(container.querySelectorAll("[data-flagged]")).toHaveLength(1));
    expect(tilesOf(container, "B")).toHaveLength(2);
    expect(await db.skipped.count()).toBe(0);
  });

  it("a replay of an opening marked on the spot offers no Garder; one marked before does", async () => {
    const { container } = renderGame();
    await replayAfterRank(container, "2", "A");
    fireEvent.keyDown(document.body, { key: "v" });
    await waitFor(() => expect(tilesOf(container, "A")[0]).toHaveAttribute("data-flagged"));
    expect(screen.queryByRole("button", { name: /^Garder/ })).toBeNull();
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(useUi.getState().replay).toBeNull());
    fireEvent.click(tilesOf(container, "A")[0] as HTMLElement);
    expect(await screen.findByRole("button", { name: "Garder en A" })).toBeInTheDocument();
  });
});
