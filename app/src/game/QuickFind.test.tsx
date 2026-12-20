import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Theme } from "../catalog/types";
import { ensureCurrent, rank, setCatalog, undo } from "../db/actions";
import { db } from "../db/db";
import { initialUiState, useUi } from "../state/ui";
import { GamePage } from "./GamePage";

const theme = (id: string, title: string): Theme => ({
  id,
  kind: "OP",
  anime: { title, anilistId: 1, franchise: id, cover: "c" },
  song: { title: `Song ${id}`, artists: ["Band"] },
  sequence: 1,
  year: 2000,
  video: { url: `/v/${id}.webm`, duration: 90 },
  highlight: { start: 0, source: "default" },
  thumb: `/t/${id}.jpg`,
  popularity: { anilist: 1, score: 1 },
  wave: 1,
});
const themes = ["T1", "T2", "T3", "T4"].map((id) => theme(id, `Anime ${id}`));

async function renderGame(ranked = 2) {
  const done: string[] = [];
  for (let i = 0; i < ranked; i++) {
    const id = (await ensureCurrent()) as string;
    await rank(id, i === 0 ? "S" : "A");
    done.push(id);
  }
  const router = createMemoryRouter([{ path: "/partie", element: <GamePage /> }], {
    initialEntries: ["/partie"],
  });
  const view = render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  await screen.findByRole("heading", { level: 1 });
  await act(async () => {});
  return { ...view, done };
}

const field = () => screen.getByRole("combobox", { name: "Rechercher un opening classé" });
const closed = () => expect(screen.queryByRole("combobox")).toBeNull();
const options = () => screen.queryAllByRole("option");
const slash = () => fireEvent.keyDown(document.body, { key: "/", shiftKey: true });

beforeEach(async () => {
  await db.delete();
  await db.open();
  setCatalog(loadCatalog({ schemaVersion: 1, generatedAt: "x", waves: [1], aliases: {}, themes }));
  useUi.setState({ ...initialUiState });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("QuickFind", () => {
  it("finds the ranked openings only, announces their number and gives nothing else away", async () => {
    const { done } = await renderGame();
    slash();
    expect(field()).toHaveFocus();
    expect(options()).toHaveLength(0);
    await userEvent.type(field(), "anime");
    expect(options().map((o) => o.dataset.found)).toEqual(done);
    expect(screen.getByText("2 résultats")).toHaveAttribute("aria-live", "polite");
    for (const t of themes.filter((x) => !done.includes(x.id))) {
      await userEvent.clear(field());
      await userEvent.type(field(), t.id);
      expect(options()).toHaveLength(0);
      expect(screen.getByText("Aucun résultat")).toBeInTheDocument();
    }
  });

  it("↑ and ↓ move the active option (around the ends), Enter replays it", async () => {
    const { done } = await renderGame();
    slash();
    await userEvent.type(field(), "anime");
    const activeId = () => field().getAttribute("aria-activedescendant");
    expect(field()).toHaveAttribute("aria-controls", screen.getByRole("listbox").id);
    expect(activeId()).toBe(options()[0]?.id);
    await userEvent.keyboard("{ArrowUp}");
    expect(activeId()).toBe(options()[1]?.id);
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(options()[1]).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    closed();
    expect(useUi.getState().replay?.themeId).toBe(done[1]);
  });

  it("typing triggers no game shortcut", async () => {
    await renderGame();
    slash();
    await userEvent.type(field(), "1sifn /");
    expect(field()).toHaveValue("1sifn /");
    expect(await db.placements.count()).toBe(2);
    expect(useUi.getState()).toMatchObject({ mode: "clip", ratingOpen: false, toast: null });
  });

  it("Escape closes it only, and gives the focus back", async () => {
    const { container, done } = await renderGame();
    act(() =>
      useUi.getState().startReplay(done[0] as string, {
        mode: "clip",
        time: 0,
        themeId: null,
        positions: {},
        playing: true,
      }),
    );
    const tile = container.querySelector<HTMLElement>(`[data-theme-id="${done[1]}"]`);
    tile?.focus();
    fireEvent.keyDown(tile as HTMLElement, { key: "/" });
    await userEvent.keyboard("{Escape}");
    closed();
    expect(tile).toHaveFocus();
    expect(useUi.getState().replay?.themeId).toBe(done[0]);
  });

  it("another result during a replay keeps the first resume point", async () => {
    const { done } = await renderGame();
    const pick = async (id: string) => {
      slash();
      await userEvent.type(field(), id);
      await userEvent.click(options()[0] as HTMLElement);
    };
    await pick(done[0] as string);
    const resume = useUi.getState().replay?.resume;
    await pick(done[1] as string);
    expect(useUi.getState().replay).toEqual({ themeId: done[1], resume });
  });

  it("the magnifier toggles it; a press or a Tab outside closes it", async () => {
    await renderGame();
    const button = screen.getByRole("button", { name: "Rechercher" });
    await userEvent.click(button);
    expect(field()).toHaveFocus();
    expect(button).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(button);
    closed();
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("heading", { name: "Tier list" }));
    closed();
    await userEvent.click(button);
    await userEvent.tab({ shift: false });
    expect(screen.getByRole("button", { name: "Fermer" })).toHaveFocus();
    await userEvent.tab();
    closed();
  });

  it("there is no search with nothing ranked, nor while the tiers are edited", async () => {
    await renderGame(0);
    slash();
    closed();
    expect(screen.queryByRole("button", { name: "Rechercher" })).toBeNull();
    await act(async () => void (await rank((await ensureCurrent()) as string, "S")));
    await screen.findByRole("button", { name: "Rechercher" });
    act(() => useUi.getState().setEditingTiers(true));
    slash();
    closed();
    expect(screen.queryByRole("button", { name: "Rechercher" })).toBeNull();
  });

  it("follows the board: a placement undone leaves the results, the last one closes the search", async () => {
    await renderGame();
    slash();
    await userEvent.type(field(), "anime");
    await userEvent.keyboard("{ArrowDown}");
    await act(async () => void (await undo()));
    await waitFor(() => expect(options()).toHaveLength(1));
    expect(options()[0]).toHaveAttribute("aria-selected", "true");
    await act(async () => void (await undo()));
    await waitFor(closed);
  });

  it("does not open behind a fullscreen video", async () => {
    await renderGame();
    Object.defineProperty(document, "fullscreenElement", { value: document.body, configurable: true });
    slash();
    closed();
    Reflect.deleteProperty(document, "fullscreenElement");
    slash();
    expect(field()).toBeInTheDocument();
  });
});
