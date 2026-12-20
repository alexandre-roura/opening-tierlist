import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import type { Catalog, Theme } from "../catalog/types";
import { setCatalog } from "../db/actions";
import { db } from "../db/db";
import { readDuel } from "../db/duelRows";
import { byOrder } from "../domain/order";
import { GamePage } from "../game/GamePage";
import { UndoToast } from "../game/UndoToast";
import { initialUiState, useUi } from "../state/ui";

function theme(id: string): Theme {
  return {
    id,
    kind: "OP",
    anime: { title: `Anime ${id}`, anilistId: 1, franchise: id, cover: "c" },
    song: { title: `Song ${id}`, artists: ["x"] },
    sequence: 1,
    year: 2000,
    video: { url: `/v/${id}.webm`, alternates: [`/v/${id}-2.webm`], duration: 90 },
    highlight: { start: 40, source: "default" },
    thumb: `/t/${id}.jpg`,
    popularity: { anilist: 1, score: 1 },
    wave: 1,
  };
}
const fixture: Catalog = {
  schemaVersion: 1,
  generatedAt: "x",
  waves: [1],
  aliases: {},
  themes: ["a", "b", "c", "cur"].map(theme),
};

const place = (id: string, tier: string, order: string) =>
  db.placements.put({ themeId: id, tier, order, snapshot: { song: `Song ${id}`, anime: "x", thumb: "t" } });
const tierIds = async () =>
  (await db.placements.where("tier").equals("S").toArray()).sort(byOrder).map((p) => p.themeId);

// jsdom plays nothing: play() and pause() keep `paused`. Like a browser, they and a closed dialog fire their events
// a moment later, once StrictMode has mounted the effects again.
const fireLater = (el: HTMLElement, type: string) =>
  queueMicrotask(() => act(() => void el.dispatchEvent(new Event(type))));
const paused = new WeakMap<HTMLMediaElement, boolean>();
beforeEach(async () => {
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(function (this: HTMLMediaElement) {
    return paused.get(this) ?? true;
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    if (paused.get(this) !== false) {
      paused.set(this, false);
      fireLater(this, "play");
    }
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
    if (paused.get(this) === false) {
      paused.set(this, true);
      fireLater(this, "pause");
    }
  });
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.spyOn(HTMLDialogElement.prototype, "close").mockImplementation(function (this: HTMLDialogElement) {
    if (!this.open) return;
    this.removeAttribute("open");
    fireLater(this, "close");
  });
  await db.delete();
  await db.open();
  setCatalog(loadCatalog(fixture));
  useUi.setState(initialUiState);
  for (const [i, id] of ["a", "b", "c"].entries()) await place(id, "S", `a${i}`);
});
afterEach(() => vi.restoreAllMocks());

async function renderGame() {
  const page = (
    <>
      <GamePage />
      <UndoToast />
    </>
  );
  const router = createMemoryRouter([{ path: "/", element: page }]);
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  await screen.findByRole("heading", { level: 1 });
  await act(async () => {});
}

const view = () => screen.getByRole("dialog", { name: "Duel S" });
const songs = () =>
  within(view())
    .queryAllByRole("heading", { level: 3 })
    .map((h) => h.textContent);
const videos = () => [...view().querySelectorAll("video")];
const gameVideo = () => document.querySelector<HTMLVideoElement>("[data-drag-handle] video");

async function openDuels() {
  fireEvent.click(screen.getByRole("button", { name: "Duel" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "S" }));
  await waitFor(() => expect(songs()).toHaveLength(2));
}

describe("duels", () => {
  it("offers only the tiers with two openings or more, and no button without any", async () => {
    await place("a", "A", "a0");
    await renderGame();
    fireEvent.click(screen.getByRole("button", { name: "Duel" }));
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["S"]);
    expect(screen.getByRole("menuitem")).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("menuitem"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("button", { name: "Duel" })).toHaveFocus();
    await act(() => place("b", "A", "a1"));
    await act(() => db.placements.delete("c").then(() => db.placements.delete("a")));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Duel" })).toBeNull());
  });

  it("plays one video at a time, the game's player paused, then playing again", async () => {
    await renderGame();
    expect(gameVideo()?.paused).toBe(false);
    await openDuels();
    expect(gameVideo()?.paused).toBe(true);
    await waitFor(() => expect(videos().map((v) => v.paused)).toEqual([false, true]));
    fireEvent.click(within(view()).getByRole("button", { name: "Lecture : Song b" }));
    expect(videos().map((v) => v.paused)).toEqual([true, false]);
    fireEvent.keyDown(view(), { key: " " });
    expect(videos().map((v) => v.paused)).toEqual([true, true]);
    // Its next source answers late: still not over the duels.
    await act(async () => void gameVideo()?.play());
    expect(gameVideo()?.paused).toBe(true);
    fireEvent.click(within(view()).getByRole("button", { name: "Retour à la partie" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(gameVideo()?.paused).toBe(false);
  });

  it("leaves a paused game paused", async () => {
    await renderGame();
    fireEvent.click(await screen.findByRole("button", { name: "Pause" }));
    await screen.findByRole("button", { name: "Lecture" });
    await openDuels();
    fireEvent(view(), new Event("cancel", { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(gameVideo()?.paused).toBe(true);
  });

  it("← and → choose, the tier ends in order, « Annuler » takes it all back", async () => {
    await renderGame();
    await openDuels();
    // c > b > a: the keys always pick the last letter.
    for (let n = 0; n < 5 && songs().length === 2; n++) {
      const [l, r] = songs() as [string, string];
      fireEvent.keyDown(view(), { key: l > r ? "ArrowLeft" : "ArrowRight" });
      // A second press while the choice shows does not answer the next duel.
      fireEvent.keyDown(view(), { key: "ArrowLeft" });
      await waitFor(() => expect(songs()).not.toEqual([l, r]));
    }
    expect(songs()).toHaveLength(0);
    const tiles = () =>
      [...view().querySelectorAll("[data-theme-id]")].map((t) => t.getAttribute("data-theme-id"));
    expect(tiles()).toEqual(["c", "b", "a"]);
    await waitFor(async () => expect(await tierIds()).toEqual(["c", "b", "a"]));
    expect(within(view()).getByRole("progressbar")).toHaveAttribute("aria-valuetext", "3 sur 3");
    // Nothing was ranked or skipped by these keys.
    expect(await db.placements.count()).toBe(3);

    fireEvent.click(within(view()).getByRole("button", { name: "Retour à la partie" }));
    expect(await screen.findByText("Tier « S » ordonné")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(async () => expect(await tierIds()).toEqual(["a", "b", "c"]));
  });

  it("Ctrl+Z takes a choice back; leaving keeps the progress for next time", async () => {
    await renderGame();
    await openDuels();
    const first = songs();
    fireEvent.keyDown(view(), { key: "ArrowRight" });
    await waitFor(() => expect(songs()).not.toEqual(first));
    fireEvent.keyDown(view(), { key: "z", ctrlKey: true });
    expect(songs()).toEqual(first);
    fireEvent.keyDown(view(), { key: "ArrowRight" });
    await waitFor(() => expect(songs()).not.toEqual(first));
    const second = songs();
    fireEvent.click(within(view()).getByRole("button", { name: "Retour à la partie" }));
    expect(await screen.findByText("Tier « S » ordonné")).toBeInTheDocument();
    expect(await tierIds()).toEqual(["b", "a", "c"]);
    expect((await readDuel("S"))?.sorted).toEqual(["b", "a"]);
    await openDuels();
    expect(songs()).toEqual(second);
  });

  it("falls back on the next source, then says so; the choice stays possible", async () => {
    await renderGame();
    await openDuels();
    const [v] = videos() as [HTMLVideoElement];
    expect(v.getAttribute("src")).toBe("/v/a.webm");
    fireEvent.error(v);
    expect(v.getAttribute("src")).toBe("/v/a-2.webm");
    expect(v.paused).toBe(false);
    fireEvent.error(v);
    expect(within(view()).getByText("Vidéo indisponible")).toBeInTheDocument();
    fireEvent.click(within(view()).getByRole("button", { name: "Choisir Song a" }));
    await waitFor(() => expect(songs()).toContain("Song c"));
  });

  it("plays an opening that only has a YouTube clip", async () => {
    const clipOnly = { ...theme("a"), video: { youtube: "abcdefghijk" } };
    setCatalog(loadCatalog({ ...fixture, themes: [clipOnly, ...["b", "c", "cur"].map(theme)] }));
    await renderGame();
    await openDuels();
    const [v] = videos() as [HTMLVideoElement];
    expect(v.getAttribute("src")).toBeNull();
    expect(within(view()).queryByText("Vidéo indisponible")).toBeNull();
    expect(songs()).toContain("Song a");
  });

  it("starts over from the end", async () => {
    await act(() => db.placements.delete("c"));
    await renderGame();
    await openDuels();
    fireEvent.keyDown(view(), { key: "ArrowRight" });
    fireEvent.click(await within(view()).findByRole("button", { name: "Recommencer" }));
    expect(songs()).toHaveLength(2);
  });
});
