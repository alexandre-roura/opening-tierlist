import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { getCatalog } from "../db/actions";
import { db } from "../db/db";
import { ListPage } from "./ListPage";

beforeEach(async () => {
  await db.delete();
  await db.open();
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
});
