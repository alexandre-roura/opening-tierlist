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
  useUi.setState({
    mode: "clip",
    clipPos: null,
    playing: false,
    videoError: false,
    toast: null,
    drag: null,
    editingTiers: false,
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

const rowIds = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-tier]")].map((r) => r.getAttribute("data-tier"));

async function enterEdit() {
  const page = render(<GamePage />);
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
    expect(screen.getByText("10 tiers maximum")).toBeInTheDocument();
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

  it("leaving the page leaves edit mode", async () => {
    const { unmount } = await enterEdit();
    unmount();
    expect(useUi.getState().editingTiers).toBe(false);
  });
});
