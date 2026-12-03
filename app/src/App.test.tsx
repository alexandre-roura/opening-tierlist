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

const placement = (id: string) => ({
  themeId: id,
  tier: "A" as const,
  order: `a${id}`,
  snapshot: { song: id, anime: id, thumb: "" },
});

describe("App", () => {
  it("redirige / vers /partie et affiche l'en-tête", async () => {
    const router = createMemoryRouter(routes, { initialEntries: ["/"] });
    render(<RouterProvider router={router} />);

    expect(await screen.findByRole("heading", { level: 2, name: "Tier list" })).toBeInTheDocument();
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("link", { name: "Openings" })).toHaveAttribute("href", "/");
    expect(within(banner).getByText("0 classés")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/partie");
  });

  it("compte les openings classés, au singulier pour un seul", async () => {
    await db.placements.put(placement("x"));
    const router = createMemoryRouter(routes, { initialEntries: ["/partie"] });
    render(<RouterProvider router={router} />);
    const banner = screen.getByRole("banner");
    expect(await within(banner).findByText("1 classé")).toBeInTheDocument();

    await db.placements.put(placement("y"));
    expect(await within(banner).findByText("2 classés")).toBeInTheDocument();
  });
});
