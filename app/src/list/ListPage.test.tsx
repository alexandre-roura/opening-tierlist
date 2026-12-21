import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCatalog } from "../db/actions";
import { db } from "../db/db";
import { getBookmarks } from "../youtubeMusic/store";
import { ListPage } from "./ListPage";

// The whole catalogue is rendered: slow when every test file runs at once.
vi.setConfig({ testTimeout: 20_000 });

beforeEach(async () => {
  await db.delete();
  await db.open();
  // Every opening, whoever saw its series: these tests pick theirs anywhere in the catalogue.
  await db.settings.put({ key: "unseen", value: "all" });
  sessionStorage.clear();
});

function renderPage() {
  const router = createMemoryRouter([{ path: "/liste", element: <ListPage /> }], {
    initialEntries: ["/liste"],
  });
  return render(<RouterProvider router={router} />);
}

const rows = () => screen.getByRole("list").querySelectorAll("li");

describe("ListPage", () => {
  it("lists every opening of the catalog", async () => {
    renderPage();
    const total = getCatalog().themes.length;
    expect(screen.getByRole("heading", { level: 1, name: "Liste" })).toBeInTheDocument();
    await waitFor(() => expect(rows()).toHaveLength(total));
    expect(document.title).toBe("Liste · Openings");
  });

  it("« Classiques seulement »: series nobody saw leave the list, unless classic or ranked", async () => {
    await db.settings.put({ key: "unseen", value: "classics" });
    const { byId, themes } = getCatalog();
    const left = themes.filter((t) => !t.classic && !t.franchiseSeenBy?.length);
    const [ranked, gone] = left;
    if (!ranked || !gone || !byId.get("CowboyBebop-OP1")?.classic) throw new Error("catalogue inattendu");
    await db.placements.put({
      themeId: ranked.id,
      tier: "B",
      order: "a0",
      snapshot: { song: ranked.song.title, anime: ranked.anime.title, thumb: ranked.thumb },
    });
    renderPage();
    await waitFor(() => expect(rows()).toHaveLength(themes.length - left.length + 1));
    const shown = (id: string) => document.querySelector(`[data-theme-id="${id}"]`) !== null;
    expect(shown(ranked.id)).toBe(true);
    expect(shown(gone.id)).toBe(false);
    expect(shown("CowboyBebop-OP1")).toBe(true);
  });

  it("shows one catalogue: no wave anywhere", async () => {
    renderPage();
    await waitFor(() => expect(rows().length).toBeGreaterThan(0));
    expect(screen.queryByLabelText(/vague/i)).toBeNull();
    expect(document.body.textContent).not.toMatch(/vague/i);
  });

  it("searches and filters by tier", async () => {
    const [first] = getCatalog().themes;
    if (!first) throw new Error("catalogue vide");
    await db.placements.put({
      themeId: first.id,
      tier: "S",
      order: "a0",
      snapshot: { song: first.song.title, anime: first.anime.title, thumb: first.thumb },
    });
    renderPage();
    const progress = await screen.findByRole("group", { name: "Progression" });
    // named by a visually hidden legend, not aria-label
    expect(progress.querySelector("legend")?.textContent).toBe("Progression");
    expect(progress).not.toHaveAttribute("aria-label");
    await waitFor(() => expect(within(progress).getByRole("button", { name: /^S 1$/ })).toBeInTheDocument());

    fireEvent.click(within(progress).getByRole("button", { name: /^S 1$/ }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]?.getAttribute("data-theme-id")).toBe(first.id);

    fireEvent.click(within(progress).getByRole("button", { name: /^S 1$/ }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher" }), { target: { value: "zzzzzz" } });
    await waitFor(() => expect(rows()).toHaveLength(0));
  });

  it("filters by status with buttons, without a tier menu", async () => {
    const [first] = getCatalog().themes;
    if (!first) throw new Error("catalogue vide");
    await db.placements.put({
      themeId: first.id,
      tier: "S",
      order: "a0",
      snapshot: { song: first.song.title, anime: first.anime.title, thumb: first.thumb },
    });
    renderPage();
    const status = await screen.findByRole("group", { name: "Statut" });
    expect(screen.queryByRole("combobox", { name: "Tier" })).not.toBeInTheDocument();
    fireEvent.click(within(status).getByRole("button", { name: "Classés" }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(within(status).getByRole("button", { name: "Classés" })).toHaveAttribute("aria-pressed", "true");
  });

  it("dates the ranked openings that have one, with the year when it is not this one", async () => {
    const [a, b, c] = getCatalog().themes;
    if (!a || !b || !c) throw new Error("catalogue vide");
    const year = new Date().getFullYear();
    const snapshot = { song: "s", anime: "a", thumb: "t" };
    await db.placements.bulkPut([
      { themeId: a.id, tier: "S", order: "a0", snapshot, placedAt: new Date(year, 0, 5, 12).getTime() },
      { themeId: b.id, tier: "S", order: "a1", snapshot, placedAt: new Date(2021, 11, 12, 12).getTime() },
      { themeId: c.id, tier: "S", order: "a2", snapshot },
    ]);
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelectorAll("time")).toHaveLength(2));
    fireEvent.change(screen.getByRole("combobox", { name: "Tri" }), { target: { value: "recent" } });
    const first = [...rows()].slice(0, 3);
    expect(first.map((li) => li.getAttribute("data-theme-id"))).toEqual([a.id, b.id, c.id]);
    expect(first.map((li) => li.querySelector("time")?.textContent)).toEqual([
      "Classé le 5 janv.",
      "Classé le 12 déc. 2021",
      undefined,
    ]);
  });

  it("shows the report filter only when something is reported, and marks the rows", async () => {
    const [first, second] = getCatalog().themes;
    if (!first || !second) throw new Error("catalogue vide");
    renderPage();
    await waitFor(() => expect(rows().length).toBeGreaterThan(2));
    expect(screen.queryByRole("combobox", { name: "Signalement" })).not.toBeInTheDocument();
    await db.reports.bulkPut([
      { themeId: first.id, type: "video", at: 1, auto: true },
      { themeId: first.id, type: "clip", at: 1, auto: false },
      { themeId: second.id, type: "version", at: 1, auto: false },
    ]);
    fireEvent.click(screen.getByText("Filtres"));
    const select = await screen.findByRole("combobox", { name: "Signalement" });
    fireEvent.change(select, { target: { value: "any" } });
    // closed, the button still says that a filter is set
    fireEvent.click(screen.getByText("Filtres"));
    expect(screen.getByText("Filtres")).toHaveTextContent("Filtres 1");
    expect(select).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Filtres"));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.getByRole("img", { name: "Signalé : vidéo, extrait" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Signalement" }), { target: { value: "version" } });
    await waitFor(() => expect(rows()).toHaveLength(1));
    // the last report goes away: no filter left, and the whole list again
    await db.reports.clear();
    await waitFor(() => expect(rows().length).toBeGreaterThan(2));
    expect(screen.queryByRole("combobox", { name: "Signalement" })).not.toBeInTheDocument();
    expect(screen.getByText("Filtres").textContent?.trim()).toBe("Filtres");
  });

  it("a finger slides a row: right marks « à revoir », left bookmarks, and neither opens it", async () => {
    renderPage();
    await waitFor(() => expect(rows().length).toBeGreaterThan(2));
    const id = rows()[0]?.getAttribute("data-theme-id") ?? "";
    const button = within(rows()[0] as HTMLElement).getByRole("button");
    const finger = { pointerType: "touch", pointerId: 1, isPrimary: true, clientY: 100 };
    const slide = (to: number, clientY = 100) => {
      fireEvent.pointerDown(button, { ...finger, clientX: 200 });
      fireEvent.pointerMove(button, { ...finger, clientX: 200 + to / 2, clientY });
      fireEvent.pointerMove(button, { ...finger, clientX: 200 + to, clientY });
      fireEvent.pointerUp(button, { ...finger, clientX: 200 + to, clientY });
      fireEvent.click(button);
    };
    slide(90);
    await waitFor(async () => expect(await db.flags.get(id)).toBeDefined());
    slide(-90);
    await waitFor(async () => expect(Object.keys(await getBookmarks())).toEqual([id]));
    // not far enough: nothing
    slide(40);
    await new Promise((r) => setTimeout(r, 50));
    expect(await db.flags.get(id)).toBeDefined();
    expect(Object.keys(await getBookmarks())).toEqual([id]);
    expect(document.querySelector("article")).toBeNull();
  });
});
