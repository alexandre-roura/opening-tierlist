import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { CRITERIA } from "../content/media";
import { CriteriaPage } from "./CriteriaPage";

function renderPage() {
  const router = createMemoryRouter([{ path: "/criteres", element: <CriteriaPage /> }], {
    initialEntries: ["/criteres"],
  });
  return render(<RouterProvider router={router} />);
}

describe("CriteriaPage", () => {
  it("five criteria", () => {
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Critères" })).toBeInTheDocument();
    expect(screen.queryByText(/Facultatifs/)).not.toBeInTheDocument();
    const titles = screen.getAllByRole("heading", { level: 2 });
    expect(titles).toHaveLength(5);
    CRITERIA.forEach((c, i) => {
      expect(titles[i]?.textContent?.endsWith(c.title)).toBe(true);
    });
    expect(document.title).toBe("Critères · Openings");
  });

  it("media per criterion", () => {
    const { container } = renderPage();

    expect(container.querySelector('[aria-label="K-On!, le groupe qui joue"] img')).not.toBeNull();
    expect(container.querySelectorAll("video")).toHaveLength(1);
    expect(container.querySelectorAll("img")).toHaveLength(4);
  });
});
