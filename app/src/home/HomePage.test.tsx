import { render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../db/db";
import { HomePage } from "./HomePage";

beforeEach(async () => {
  await db.delete();
  await db.open();
});

function renderHome() {
  const router = createMemoryRouter([{ path: "/", element: <HomePage /> }], { initialEntries: ["/"] });
  render(<RouterProvider router={router} />);
}

const snapshot = { song: "S", anime: "A", thumb: "" };

describe("HomePage", () => {
  it("menu", () => {
    renderHome();

    expect(screen.getByRole("heading", { level: 1, name: "Tier list Openings" })).toBeInTheDocument();
    const menu = screen.getByRole("navigation", { name: "Menu principal" });
    expect(within(menu).getByRole("button", { name: "Commencer la Tier list" })).toBeInTheDocument();
    expect(within(menu).getByRole("link", { name: "Liste" })).toHaveAttribute("href", "/liste");
    expect(within(menu).getByRole("link", { name: "Critères" })).toHaveAttribute("href", "/criteres");
    expect(within(menu).getByRole("link", { name: "Paramètres" })).toHaveAttribute("href", "/parametres");
  });

  it("ranked count: none shown, even with placements", async () => {
    await db.placements.put({ themeId: "t1", tier: "S", order: "a0", snapshot });
    await db.placements.put({ themeId: "t2", tier: "A", order: "a1", snapshot });
    renderHome();

    await screen.findByRole("link", { name: "Reprendre" });
    expect(screen.queryByText(/classé/)).not.toBeInTheDocument();
    expect(document.body.textContent).toBe("Tier list OpeningsReprendreListeCritèresParamètres");
  });

  it("a game on: « Reprendre » leads straight to it, among the ranked animes", async () => {
    await db.placements.put({ themeId: "t1", tier: "S", order: "a0", snapshot });
    renderHome();

    expect(await screen.findByRole("link", { name: "Reprendre" })).toHaveAttribute("href", "/partie");
    expect(screen.queryByRole("button", { name: "Commencer la Tier list" })).toBeNull();
    expect(document.querySelectorAll("[data-constellation] img")).toHaveLength(1);
  });

  it("the theme button, as on the other pages", () => {
    renderHome();

    expect(screen.getByRole("button", { name: "Thème sombre" })).toBeInTheDocument();
  });

  it("nothing ranked: no constellation", async () => {
    renderHome();

    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelector("[data-constellation]")).toBeNull();
  });
});
