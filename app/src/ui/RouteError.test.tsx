import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { RouteError } from "./RouteError";

function Boom(): never {
  throw new Error("boom");
}

describe("RouteError", () => {
  it("replaces a crashed page with a reload button", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const router = createMemoryRouter([{ path: "/", element: <Boom />, errorElement: <RouteError /> }]);
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole("button", { name: "Recharger" })).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
