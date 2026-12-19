import { fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { getCatalog } from "../db/actions";
import { db } from "../db/db";
import { StatsPage } from "./StatsPage";

beforeEach(async () => {
  await db.delete();
  await db.open();
});

function renderPage() {
  const router = createMemoryRouter([{ path: "/stats", element: <StatsPage /> }], {
    initialEntries: ["/stats"],
  });
  return render(<RouterProvider router={router} />);
}

const snapshot = { song: "", anime: "", thumb: "" };
/** Les `n` premiers openings du catalogue, répartis sur les cinq tiers. */
const rank = (n: number) =>
  db.placements.bulkPut(
    getCatalog()
      .themes.slice(0, n)
      .map((t, i) => ({ themeId: t.id, tier: "SABCD"[i % 5] as string, order: `a${i}`, snapshot })),
  );
const headings = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);

describe("StatsPage", () => {
  it("aucun classement : un seul état vide", async () => {
    renderPage();
    expect(await screen.findByText("Aucun opening classé")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lancer la partie" })).toHaveAttribute("href", "/partie");
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(document.title).toBe("Stats · Openings");
  });

  it("peu d'openings : seulement la répartition", async () => {
    await rank(2);
    renderPage();
    const section = (await screen.findByRole("heading", { name: "2 openings classés" })).closest("section");
    expect(within(section as HTMLElement).getAllByRole("listitem")).toHaveLength(5);
    expect(headings()).toHaveLength(1);
  });

  it("tier list remplie : toutes les sections, les franchises à la demande", async () => {
    await rank(getCatalog().themes.length);
    renderPage();
    await screen.findByRole("heading", { name: "Tier moyen par franchise" });
    expect(headings()).toEqual([
      `${getCatalog().themes.length} openings classés`,
      "À contre-courant de la popularité",
      "Tier moyen par décennie",
      "Tier moyen par franchise",
      "Artistes les mieux classés",
    ]);
    const section = screen
      .getByRole("heading", { name: "Tier moyen par franchise" })
      .closest("section") as HTMLElement;
    expect(within(section).getAllByRole("listitem")).toHaveLength(8);
    fireEvent.click(within(section).getByRole("button", { name: /^Les \d+ franchises$/ }));
    expect(within(section).getAllByRole("listitem").length).toBeGreaterThan(8);
    fireEvent.click(within(section).getByRole("button", { name: "Réduire" }));
    expect(within(section).getAllByRole("listitem")).toHaveLength(8);
  });

  it("un opening retiré du catalogue ne casse rien", async () => {
    await db.placements.put({ themeId: "Disparu-OP1", tier: "S", order: "a0", snapshot });
    renderPage();
    expect(await screen.findByRole("heading", { name: "1 opening classé" })).toBeInTheDocument();
  });
});
