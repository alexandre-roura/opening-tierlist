import { render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db/db";
import { routes } from "./routes";

beforeEach(async () => {
  await db.delete();
  await db.open();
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

// play/pause stay mocked after the test: the player's mount effect may still run after it ends.
afterEach(() => {
  vi.unstubAllGlobals();
});

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe("routes", () => {
  it("/ renders the home without the app header", async () => {
    const router = renderAt("/");

    expect(await screen.findByRole("heading", { level: 1, name: "Tier list Openings" })).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
    expect(document.title).toBe("Openings");
  });

  it("unknown path goes home", async () => {
    const router = renderAt("/nimporte");

    expect(await screen.findByRole("heading", { level: 1, name: "Tier list Openings" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
  });

  it("/intro renders without the app header", async () => {
    renderAt("/intro");

    expect(await screen.findByRole("heading", { level: 1, name: "Intro" })).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(document.title).toBe("Intro · Openings");
  });
});

describe("App", () => {
  it("menu on settings pages", async () => {
    renderAt("/parametres");

    expect(await screen.findByRole("heading", { level: 1, name: "Paramètres" })).toBeInTheDocument();
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("link", { name: "Openings" })).toHaveAttribute("href", "/");
    const menu = within(banner).getByRole("navigation", { name: "Menu principal" });
    expect(within(menu).getByRole("link", { name: "Paramètres" })).toHaveAttribute("aria-current", "page");
    expect(within(menu).getByRole("link", { name: "Critères" })).not.toHaveAttribute("aria-current");
    expect(within(menu).getByRole("link", { name: "Partie" })).toHaveAttribute("href", "/partie");
    expect(document.title).toBe("Paramètres · Openings");
  });

  it("criteria page has the menu", async () => {
    renderAt("/criteres");

    expect(await screen.findByRole("heading", { level: 1, name: "Critères" })).toBeInTheDocument();
    const menu = within(screen.getByRole("banner")).getByRole("navigation", { name: "Menu principal" });
    expect(within(menu).getByRole("link", { name: "Critères" })).toHaveAttribute("aria-current", "page");
    expect(document.title).toBe("Critères · Openings");
  });

  it("game header keeps the name only, without menu or counter", async () => {
    renderAt("/partie");

    expect(await screen.findByRole("heading", { level: 2, name: "Tier list" })).toBeInTheDocument();
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("link", { name: "Openings" })).toHaveAttribute("href", "/");
    expect(within(banner).queryByRole("navigation")).not.toBeInTheDocument();
    expect(within(banner).queryByText(/classé/)).not.toBeInTheDocument();
    expect(document.title).toBe("Partie · Openings");
  });
});
