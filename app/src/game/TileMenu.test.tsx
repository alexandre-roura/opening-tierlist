import { act, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Theme } from "../catalog/types";
import { ensureCurrent, rank, setCatalog } from "../db/actions";
import { db } from "../db/db";
import { initialUiState, useUi } from "../state/ui";
import { GamePage } from "./GamePage";
import { UndoToast } from "./UndoToast";

const theme = (id: string): Theme => ({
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
});

const tile = (id: string) => document.querySelector(`[data-tiles] [data-theme-id="${id}"]`) as HTMLElement;
const order = (tier: string) =>
  [...document.querySelectorAll(`[data-tier="${tier}"] [data-theme-id]`)].map((t) =>
    t.getAttribute("data-theme-id"),
  );
const item = (name: string | RegExp) => within(screen.getByRole("menu")).getByText(name);
let ids: string[] = [];

/** Three openings in A, in that order, then the menu of the one at `index`. */
async function openOn(index: number) {
  render(
    <RouterProvider
      router={createMemoryRouter(
        [
          {
            path: "/partie",
            element: (
              <>
                <GamePage />
                <UndoToast />
              </>
            ),
          },
        ],
        { initialEntries: [{ pathname: "/partie", state: {} }] },
      )}
    />,
  );
  await waitFor(() => expect(order("A")).toEqual(ids));
  tile(ids[index] as string).focus();
  fireEvent.contextMenu(tile(ids[index] as string));
  return screen.findByRole("menu");
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  useUi.setState(initialUiState);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  setCatalog(
    loadCatalog({
      schemaVersion: 1,
      generatedAt: "x",
      waves: [1],
      aliases: {},
      themes: Array.from({ length: 6 }, (_, i) => theme(`T${i}-OP1`)),
    }),
  );
  ids = [];
  for (let i = 0; i < 3; i++) {
    const id = (await ensureCurrent()) as string;
    await rank(id, "A");
    ids.push(id);
  }
});
afterEach(() => vi.restoreAllMocks());

describe("TileMenu", () => {
  it("opens again at the same place while the notes play their way out", async () => {
    const played: { onfinish: (() => void) | null; cancel: () => void }[] = [];
    const had = Element.prototype.animate;
    Element.prototype.animate = () => {
      const a = { onfinish: null, cancel() {} };
      played.push(a);
      return a as unknown as Animation;
    };
    try {
      await openOn(1);
      fireEvent.click(item("Noter"));
      const notes = await screen.findByRole("dialog", { name: /^Notes de/ });
      const score = (await within(notes).findAllByRole("radio"))[0] as HTMLElement;
      fireEvent.keyDown(score, { key: "Escape" });
      expect(tile(ids[1] as string)).toHaveAttribute("data-menu");
      fireEvent.contextMenu(tile(ids[1] as string));
      expect(await screen.findByRole("menu")).toBeVisible();
      act(() => {
        for (const a of played) a.onfinish?.();
      });
      expect(screen.getByRole("menu")).toBeVisible();
    } finally {
      Element.prototype.animate = had;
    }
  });

  it("replaces the browser's menu, names the opening, focuses its tier; Escape gives the focus back", async () => {
    const menu = await openOn(1);
    expect(menu).toHaveAccessibleName(`« Song ${ids[1]} »`);
    expect(screen.getByRole("menuitemradio", { name: "Déplacer en A" })).toHaveFocus();
    expect(tile(ids[1] as string)).toHaveAttribute("data-menu");
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    expect(screen.getByRole("menuitemradio", { name: "Déplacer en B" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    expect(item("Réécouter")).toHaveFocus();
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(tile(ids[1] as string)).toHaveFocus();
    const e = createEvent.contextMenu(tile(ids[0] as string));
    fireEvent(tile(ids[0] as string), e);
    expect(e.defaultPrevented).toBe(true);
  });

  it("moves to the end of another tier; its own tier changes nothing", async () => {
    await openOn(0);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Déplacer en A" }));
    expect(order("A")).toEqual(ids);
    fireEvent.contextMenu(tile(ids[0] as string));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Déplacer en S" }));
    await waitFor(() => expect(order("S")).toEqual([ids[0]]));
    expect(order("A")).toEqual(ids.slice(1));
    expect(await db.history.count()).toBe(4);
  });

  it("up and down, several places in a row, not past the ends", async () => {
    const [a, b, c] = ids;
    await openOn(0);
    expect(item("Monter d'une place")).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(item("Descendre d'une place"));
    await waitFor(() => expect(order("A")).toEqual([b, a, c]));
    fireEvent.click(item("Descendre d'une place"));
    await waitFor(() => expect(order("A")).toEqual([b, c, a]));
    expect(item("Descendre d'une place")).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(item("Monter d'une place"));
    await waitFor(() => expect(order("A")).toEqual([b, a, c]));
  });

  it("replays, marks, bookmarks and reports", async () => {
    const id = ids[1] as string;
    await openOn(1);
    fireEvent.click(item("À revoir"));
    await waitFor(() => expect(tile(id)).toHaveAttribute("data-flagged"));
    fireEvent.contextMenu(tile(id));
    expect(await screen.findByRole("menuitemcheckbox", { name: "À revoir", checked: true })).toBeVisible();
    fireEvent.click(item("Signet"));
    expect(await screen.findByText("Signet ajouté")).toBeInTheDocument();
    fireEvent.contextMenu(tile(id));
    fireEvent.click(item("Signaler"));
    expect(item("Mauvaise vidéo")).toHaveFocus();
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(item("Signaler")).toHaveFocus();
    fireEvent.click(item("Signaler"));
    fireEvent.click(item("Mauvaise vidéo"));
    await waitFor(async () => expect(await db.reports.count()).toBe(1));
    fireEvent.contextMenu(tile(id));
    fireEvent.click(item("Réécouter"));
    expect(await screen.findByRole("heading", { level: 1, name: `Song ${id}` })).toBeInTheDocument();
  });

  it("rates it without playing it; the game's keys wait", async () => {
    const id = ids[1] as string;
    await openOn(1);
    const playing = screen.getByRole("heading", { level: 1 }).textContent;
    fireEvent.click(item("Noter"));
    const notes = await screen.findByRole("dialog", { name: `Notes de « Song ${id} »` });
    fireEvent.click(within(notes).getAllByRole("radio", { name: "5" })[0] as HTMLElement);
    await waitFor(async () => expect((await db.ratings.get(id))?.scores).toEqual({ 1: 5 }));
    fireEvent.keyDown(document.body, { key: "b" });
    fireEvent.click(within(notes).getByRole("button", { name: "Afficher la note" }));
    fireEvent.click(await within(notes).findByRole("button", { name: "Classer en S" }));
    await waitFor(() => expect(order("S")).toEqual([id]));
    expect(order("B")).toEqual([]);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(playing as string);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Notes/ })).toBeNull());
  });

  it("offers nothing that would do nothing", async () => {
    await openOn(0);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Déplacer en S" }));
    await waitFor(() => expect(order("S")).toEqual([ids[0]]));
    fireEvent.contextMenu(tile(ids[0] as string));
    expect(screen.queryByText(/d'une place|Duels/)).toBeNull();
    fireEvent.click(item("Réécouter"));
    await screen.findByRole("heading", { level: 1, name: `Song ${ids[0]}` });
    fireEvent.contextMenu(tile(ids[0] as string));
    expect(screen.queryByText("Réécouter")).toBeNull();
  });

  it("on the current opening: ranks it, without what the card already shows", async () => {
    await openOn(0);
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    const title = screen.getByRole("heading", { level: 1 });
    const song = title.textContent as string;
    fireEvent.contextMenu(title);
    expect(screen.getByRole("menu")).toHaveAccessibleName(`« ${song} »`);
    const items = within(screen.getByRole("menu"));
    for (const name of [/Réécouter/, /Noter/, /d'une place/, /Duels/, /Retirer/])
      expect(items.queryByText(name)).toBeNull();
    expect(document.querySelector("[data-menu]")).toBeNull();
    fireEvent.click(items.getByRole("menuitemcheckbox", { name: "À revoir" }));
    await waitFor(async () => expect(await db.flags.count()).toBe(1));
    fireEvent.contextMenu(title);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Classer en C" }));
    await waitFor(() => expect(order("C")).toHaveLength(1));
    expect(screen.queryByRole("menu")).toBeNull();
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent(song));
  });

  it("on a replayed opening: moves it or takes it out, which goes back to the game", async () => {
    await openOn(1);
    const playing = screen.getByRole("heading", { level: 1 }).textContent as string;
    fireEvent.click(item("Réécouter"));
    const title = await screen.findByRole("heading", { level: 1, name: `Song ${ids[1]}` });
    fireEvent.contextMenu(title);
    expect(screen.getByRole("menuitemradio", { name: "Déplacer en A", checked: true })).toHaveFocus();
    fireEvent.click(item("Retirer du classement"));
    await waitFor(() => expect(order("A")).toEqual([ids[0], ids[2]]));
    expect(await screen.findByRole("heading", { level: 1, name: playing })).toBeInTheDocument();
  });

  it("takes it out of the tier list, and Annuler puts it back where it was", async () => {
    await openOn(1);
    fireEvent.click(item("Retirer du classement"));
    await waitFor(() => expect(order("A")).toEqual([ids[0], ids[2]]));
    expect(tile(ids[2] as string)).toHaveFocus();
    expect(screen.queryByRole("menu")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    });
    await waitFor(() => expect(order("A")).toEqual(ids));
  });
});
