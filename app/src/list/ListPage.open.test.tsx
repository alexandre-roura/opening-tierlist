import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ensureCurrent, getCatalog, setCatalog } from "../db/actions";
import { db } from "../db/db";
import { useUi } from "../state/ui";
import { ListPage } from "./ListPage";

const scrollTo = vi.fn();

beforeEach(async () => {
  await db.delete();
  await db.open();
  // Every opening, whoever saw its series: these tests pick theirs anywhere in the catalogue.
  await db.settings.put({ key: "unseen", value: "all" });
  sessionStorage.clear();
  useUi.setState({ toast: null });
  scrollTo.mockReset();
  vi.stubGlobal("scrollTo", scrollTo);
  vi.stubGlobal("scrollBy", vi.fn());
  // jsdom plays nothing.
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function place(themeId: string, tier = "S") {
  const snapshot = { song: "x", anime: "x", thumb: "x" };
  await db.placements.put({ themeId, tier, order: "a0", snapshot });
}

/** A few rows: the queries by role are slow over the whole catalogue. */
function fewRows() {
  const whole = getCatalog();
  setCatalog({ ...whole, themes: whole.themes.slice(0, 5) });
  onTestFinished(() => setCatalog(whole));
}

function renderApp() {
  const router = createMemoryRouter(
    [
      { path: "/liste", element: <ListPage /> },
      { path: "/partie", element: <h1>Partie</h1> },
    ],
    { initialEntries: ["/liste"] },
  );
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  return router;
}

/** The whole catalogue re-renders in jsdom meanwhile: slower than the default wait on a busy machine. */
const onGame = (router: ReturnType<typeof renderApp>) =>
  waitFor(() => expect(router.state.location.pathname).toBe("/partie"), { timeout: 8000 });
const rows = () => document.querySelectorAll("li[data-theme-id]");
const rowButton = (id: string) =>
  document.querySelector(`li[data-theme-id="${id}"] button`) as HTMLButtonElement;
/** Opens a row's player, then « Ouvrir dans la partie ». */
const toGame = async (id: string) => {
  fireEvent.click(rowButton(id));
  fireEvent.click(await screen.findByRole("button", { name: "Ouvrir dans la partie" }));
};
const ids = () => getCatalog().themes.map((t) => t.id) as [string, string, string];

describe("ListPage: play a row", () => {
  it("plays in the list; another row takes its place; Fermer gives the focus back", async () => {
    fewRows();
    const [a, b] = ids();
    const router = renderApp();
    await waitFor(() => expect(rowButton(a)).toHaveTextContent("À classer"));
    fireEvent.click(rowButton(a));
    expect(await screen.findByRole("heading", { level: 2 })).toBeInTheDocument();
    expect(document.querySelectorAll("video")).toHaveLength(1);
    fireEvent.click(rowButton(b));
    expect(document.querySelector(`li[data-theme-id="${b}"] video`)).not.toBeNull();
    expect(document.querySelectorAll("video")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(document.querySelector("video")).toBeNull();
    expect(rowButton(b)).toHaveFocus();
    expect(router.state.location.pathname).toBe("/liste");
    expect(await db.history.count()).toBe(0);
  });

  it("ranks, then moves; the row stays in place, even out of the filter, until it closes", async () => {
    fewRows();
    const [id, , c] = ids();
    renderApp();
    await waitFor(() => expect(rowButton(id)).toHaveTextContent("À classer"));
    fireEvent.click(screen.getByRole("button", { name: "À classer" }));
    const before = [...rows()].map((r) => r.getAttribute("data-theme-id"));
    fireEvent.click(rowButton(id));
    // The player waits for the settings.
    const letter = await screen.findByRole("button", { name: "Classer en A" });
    const video = document.querySelector("video");
    expect(video).not.toBeNull();
    fireEvent.click(letter);
    // Over a second on a busy machine.
    await waitFor(
      () =>
        expect(screen.getByRole("button", { name: "Classer en A" })).toHaveAttribute("aria-pressed", "true"),
      { timeout: 4000 },
    );
    fireEvent.keyDown(document.body, { key: "b" });
    await waitFor(async () => expect((await db.placements.get(id))?.tier).toBe("B"));
    expect([...rows()].map((r) => r.getAttribute("data-theme-id"))).toEqual(before);
    expect(document.querySelector("video")).toBe(video);
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(document.querySelector(`li[data-theme-id="${id}"]`)).toBeNull());
    expect(rowButton(c)).toBeInTheDocument();
  });

  it("another filter that leaves it out closes it", async () => {
    fewRows();
    const [id] = ids();
    renderApp();
    await waitFor(() => expect(rowButton(id)).toHaveTextContent("À classer"));
    fireEvent.click(rowButton(id));
    await waitFor(() => expect(document.querySelector("video")).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Passés" }));
    await waitFor(() => expect(document.querySelector("video")).toBeNull());
  });
});

describe("ListPage: open in the game", () => {
  it("a ranked row opens the game on its replay; nothing is written", async () => {
    fewRows();
    const [id] = ids();
    await place(id);
    const router = renderApp();
    await waitFor(() => expect(rowButton(id)).toHaveAccessibleName(/^Réécouter/));
    await toGame(id);
    await onGame(router);
    expect(router.state.location.state).toEqual({ replay: id });
    expect(await db.history.count()).toBe(0);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  });

  it("à revoir: the filter, then the ranked ones shown are replayed one after the other", async () => {
    const [a, b, c] = ids();
    fewRows();
    await place(a);
    await place(b, "A");
    for (const [at, themeId] of [a, b, c].entries()) await db.flags.put({ themeId, at });
    const router = renderApp();
    const chip = await screen.findByRole("button", { name: "À revoir 3" });
    expect(screen.queryByRole("button", { name: "Réécouter à la suite" })).toBeNull();
    fireEvent.click(chip);
    expect(rows()).toHaveLength(3);
    const order = [...rows()].map((r) => r.getAttribute("data-theme-id")).filter((id) => id !== c);
    fireEvent.click(screen.getByRole("button", { name: "Réécouter à la suite" }));
    await onGame(router);
    expect(router.state.location.state).toEqual({ replay: order[0], review: [order[1]] });
  });

  it("an unranked row becomes the current opening, once even on a double click", async () => {
    fewRows();
    const current = await ensureCurrent();
    const id = ids().find((x) => x !== current) as string;
    const router = renderApp();
    await waitFor(() => expect(rowButton(current as string)).toHaveTextContent("En cours"));
    expect(rowButton(id)).toHaveAccessibleName(/^Jouer/);
    expect(rowButton(id)).toHaveAccessibleName(/^Jouer/);
    await toGame(id);
    const again = screen.queryByRole("button", { name: "Ouvrir dans la partie" });
    if (again) fireEvent.click(again);
    await onGame(router);
    expect(router.state.location.state).toBeNull();
    expect((await db.meta.get("queue"))?.value.current).toBe(id);
    expect(await db.history.count()).toBe(1);
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe("/liste");
  });

  it("ranked meanwhile in another tab: stays on the list", async () => {
    fewRows();
    const [id] = ids();
    const router = renderApp();
    await waitFor(() => expect(rowButton(id)).toHaveTextContent("À classer"));
    fireEvent.click(rowButton(id));
    const button = await screen.findByRole("button", { name: "Ouvrir dans la partie" });
    await act(async () => {
      const placed = place(id);
      fireEvent.click(button);
      await placed;
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Classer en S" })).toHaveAttribute("aria-pressed", "true"),
    );
    expect(router.state.location.pathname).toBe("/liste");
  });
});

describe("ListPage: back", () => {
  it("finds the filters, the scroll and the focused row; the menu opens a fresh list", async () => {
    const [first, second] = ids();
    await place(first);
    await place(second, "A");
    const router = renderApp();
    const progress = await screen.findByRole("group", { name: "Progression" });
    fireEvent.click(await within(progress).findByRole("button", { name: /^A 1$/ }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    vi.stubGlobal("scrollY", 420);
    rowButton(second).focus();
    await toGame(second);
    await onGame(router);

    await act(() => router.navigate(-1));
    await waitFor(() => expect(scrollTo).toHaveBeenLastCalledWith(0, 420));
    expect(rows()).toHaveLength(1);
    expect(rowButton(second)).toHaveFocus();

    await act(() => router.navigate("/partie"));
    await act(() => router.navigate("/liste"));
    await waitFor(() => expect(rows()).toHaveLength(getCatalog().themes.length));
  });

  it("drops the filter of a tier deleted meanwhile", async () => {
    const [id] = ids();
    await place(id);
    const router = renderApp();
    const progress = await screen.findByRole("group", { name: "Progression" });
    fireEvent.click(await within(progress).findByRole("button", { name: /^S 1$/ }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    await act(() => router.navigate("/partie"));
    await db.placements.clear();
    await db.tiers.delete("S");
    await act(() => router.navigate(-1));
    await waitFor(() => expect(rows()).toHaveLength(getCatalog().themes.length));
  });
});
