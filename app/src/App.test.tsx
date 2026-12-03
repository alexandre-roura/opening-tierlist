import { render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { routes } from "./routes";

describe("App", () => {
  it("redirige / vers /partie et affiche l'en-tête", async () => {
    const router = createMemoryRouter(routes, { initialEntries: ["/"] });
    render(<RouterProvider router={router} />);

    expect(await screen.findByRole("heading", { name: "Partie" })).toBeInTheDocument();
    const link = within(screen.getByRole("banner")).getByRole("link", { name: "Openings" });
    expect(link).toHaveAttribute("href", "/");
    expect(router.state.location.pathname).toBe("/partie");
  });
});
