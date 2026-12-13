import { act, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db/db";
import { routes } from "./routes";
import { useUi } from "./state/ui";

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

    expect(await screen.findByRole("region", { name: "Intro" })).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(document.title).toBe("Intro · Openings");
  });

  it("/intro has a visually hidden level 1 heading", async () => {
    renderAt("/intro");

    const h1 = await screen.findByRole("heading", { level: 1, name: "Intro" });
    expect(h1.className).toMatch(/_sr_/);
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

  it("game header has the same menu, without counter", async () => {
    renderAt("/partie");

    expect(await screen.findByRole("heading", { level: 2, name: "Tier list" })).toBeInTheDocument();
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("link", { name: "Openings" })).toHaveAttribute("href", "/");
    const menu = within(banner).getByRole("navigation", { name: "Menu principal" });
    expect(within(menu).getByRole("link", { name: "Partie" })).toHaveAttribute("aria-current", "page");
    expect(within(banner).queryByText(/classé/)).not.toBeInTheDocument();
    expect(document.title).toBe("Partie · Openings");
  });

  it("/partie/ (trailing slash) is the game too, with the menu", async () => {
    renderAt("/partie/");

    expect(await screen.findByRole("heading", { level: 2, name: "Tier list" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).getByRole("navigation", { name: "Menu principal" }),
    ).toBeInTheDocument();
  });
});

/** The app's toast regions (dnd-kit adds its own status region on the game page). */
const toastRegions = () => screen.queryAllByRole("status").filter((el) => !el.id.startsWith("DndLiveRegion"));

describe("toast", () => {
  it("one toast for the whole app: it follows navigation and still expires on time", async () => {
    const router = renderAt("/parametres");
    await screen.findByRole("heading", { level: 1, name: "Paramètres" });
    act(() => useUi.getState().showActionToast("Tier list effacée", async () => {}, 1500));
    expect(toastRegions()[0]).toHaveTextContent("Tier list effacée");

    for (const path of ["/criteres", "/", "/intro"]) {
      await act(() => router.navigate(path));
      expect(toastRegions()).toHaveLength(1);
      expect(toastRegions()[0]).toHaveTextContent("Tier list effacée");
    }
    await waitFor(() => expect(toastRegions()[0]).toBeEmptyDOMElement(), { timeout: 4000 });
    expect(useUi.getState().toast).toBeNull();
  });

  it("the game page has a single toast region", async () => {
    renderAt("/partie");
    await screen.findByRole("heading", { level: 2, name: "Tier list" });
    expect(toastRegions()).toHaveLength(1);
  });
});
