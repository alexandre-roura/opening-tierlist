import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { HomePage } from "./HomePage";

function renderHome() {
  const router = createMemoryRouter(
    [
      { path: "/", element: <HomePage /> },
      { path: "/intro", element: <h1>Intro</h1> },
      { path: "/partie", element: <h1>Partie</h1> },
    ],
    { initialEntries: ["/"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

async function openDialog() {
  const user = userEvent.setup();
  const router = renderHome();
  await user.click(screen.getByRole("button", { name: "Commencer la Tier list" }));
  const dialog = screen.getByRole("dialog", { name: "Avez-vous déjà joué avant ?" });
  return { user, router, dialog };
}

describe("StartDialog", () => {
  it("opens from home", async () => {
    const { dialog } = await openDialog();

    expect(dialog).toHaveAttribute("open");
  });

  it("never played goes to intro", async () => {
    const { user, router } = await openDialog();

    await user.click(screen.getByRole("button", { name: "Je n'ai jamais joué" }));

    expect(router.state.location.pathname).toBe("/intro");
  });

  it("already played goes to game", async () => {
    const { user, router } = await openDialog();

    await user.click(screen.getByRole("button", { name: "J'ai déjà joué à ce jeu avant" }));

    expect(router.state.location.pathname).toBe("/partie");
  });

  it("Fermer closes", async () => {
    const { user, router, dialog } = await openDialog();

    await user.click(screen.getByRole("button", { name: "Fermer" }));

    expect(dialog).not.toHaveAttribute("open");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
  });

  it("opens again after closing", async () => {
    const { user } = await openDialog();
    await user.click(screen.getByRole("button", { name: "Fermer" }));

    await user.click(screen.getByRole("button", { name: "Commencer la Tier list" }));

    expect(screen.getByRole("dialog", { name: "Avez-vous déjà joué avant ?" })).toHaveAttribute("open");
  });

  it("Escape closes", async () => {
    const { dialog } = await openDialog();

    const cancel = new Event("cancel", { cancelable: true });
    dialog.dispatchEvent(cancel);

    await screen.findByRole("button", { name: "Commencer la Tier list" });
    expect(dialog).not.toHaveAttribute("open");
  });

  it("backdrop click closes", async () => {
    const { user, dialog } = await openDialog();

    await user.click(dialog);

    expect(dialog).not.toHaveAttribute("open");
  });

  it("no extra copy", async () => {
    const { dialog } = await openDialog();

    const text = dialog.textContent ?? "";
    expect(text).not.toMatch(/Question/);
    expect(text).not.toMatch(/Voir l'intro/);
    expect(text).not.toMatch(/directement/);
    expect(text).toBe("Avez-vous déjà joué avant ?Je n'ai jamais jouéJ'ai déjà joué à ce jeu avant");
  });

  it("keeps its own reduced-motion fade", async () => {
    const { dialog } = await openDialog();

    expect(dialog).toHaveAttribute("data-own-motion");
  });
});
