import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renameTier } from "../db/actions";
import { exportBackup } from "../db/backup";
import { db, type Placement } from "../db/db";
import { UndoToast } from "../game/UndoToast";
import { useUi } from "../state/ui";
import { SettingsPage } from "./SettingsPage";
import { readSettings } from "./settings";

function placement(themeId: string, tier: string): Placement {
  return { themeId, tier, order: "a0", snapshot: { song: `Song ${themeId}`, anime: "x", thumb: "t" } };
}

function renderPage() {
  const page = (
    <>
      <SettingsPage />
      <UndoToast />
    </>
  );
  const router = createMemoryRouter([{ path: "/parametres", element: page }], {
    initialEntries: ["/parametres"],
  });
  return render(<RouterProvider router={router} />);
}

const settings = async () => readSettings(await db.settings.toArray());
const tierOf = async (id: string) => (await db.placements.get(id))?.tier;

/** Imports `text` as the chosen file. */
function importFile(container: HTMLElement, text: string) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("no file input");
  const file = new File([text], "sauvegarde.json", { type: "application/json" });
  fireEvent.change(input, { target: { files: [file] } });
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  useUi.setState({ toast: null, replay: null, returning: null });
});

afterEach(() => {
  vi.restoreAllMocks();
  const url = URL as Partial<Pick<typeof URL, "createObjectURL" | "revokeObjectURL">>;
  delete url.createObjectURL;
  delete url.revokeObjectURL;
});

describe("SettingsPage", () => {
  it("title and sections", async () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Paramètres" })).toBeInTheDocument();
    for (const name of ["Partie", "Tiers", "Sauvegarde"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    expect(document.title).toBe("Paramètres · Openings");
    // The Google OAuth client is set, so the YouTube Music section shows.
    expect(screen.getByRole("heading", { level: 2, name: "YouTube Music" })).toBeInTheDocument();
  });

  it("clip length saves", async () => {
    renderPage();
    const group = await screen.findByRole("group", { name: "Durée de l'extrait" });
    expect(group).toHaveTextContent("15 s20 s25 s30 s");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "25 s" })).toHaveAttribute("aria-pressed", "true"),
    );
    fireEvent.click(screen.getByRole("button", { name: "15 s" }));
    await waitFor(async () => expect((await settings()).clipLen).toBe(15));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "15 s" })).toHaveAttribute("aria-pressed", "true"),
    );
  });

  it("start version saves", async () => {
    renderPage();
    await screen.findByRole("group", { name: "Version au lancement" });
    fireEvent.click(screen.getByRole("button", { name: "Complet" }));
    await waitFor(async () => expect((await settings()).startMode).toBe("full"));
  });

  it("unseen series: « Classiques seulement » by default, « Toutes » saves", async () => {
    renderPage();
    const group = await screen.findByRole("group", { name: "Séries non vues" });
    await waitFor(() =>
      expect(within(group).getByRole("button", { name: "Classiques seulement" })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );
    fireEvent.click(within(group).getByRole("button", { name: "Toutes" }));
    await waitFor(async () => expect((await settings()).unseen).toBe("all"));
  });

  it("tier names", async () => {
    await renameTier("S", "GOAT");
    renderPage();
    expect(await screen.findByText("GOAT, A, B, C, D")).toBeInTheDocument();
  });

  it("export downloads a dated file", async () => {
    const createObjectURL = vi.fn(() => "blob:x");
    const revokeObjectURL = vi.fn();
    // jsdom has neither: defined for this test, removed after it.
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Exporter" }));
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(clicked[0]?.download).toMatch(/^opening-tierlist-\d{4}-\d{2}-\d{2}\.json$/);
    expect(clicked[0]?.href).toBe("blob:x");
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:x"));
  });

  it("import replaces then Annuler restores", async () => {
    await db.placements.put(placement("x", "A"));
    const file = { ...(await exportBackup()), placements: [placement("y", "S")] };
    const { container } = renderPage();
    importFile(container, JSON.stringify(file));
    fireEvent.click(await screen.findByRole("button", { name: "Remplacer" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Sauvegarde importée"));
    expect((await db.placements.toArray()).map((p) => [p.themeId, p.tier])).toEqual([["y", "S"]]);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input?.value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(async () => expect(await tierOf("x")).toBe("A"));
    expect(await db.placements.count()).toBe(1);
  });

  it("merge then Annuler restores", async () => {
    await db.placements.put(placement("x", "A"));
    const before = await exportBackup(new Date(0));
    const { container } = renderPage();
    importFile(container, JSON.stringify({ ...before, placements: [placement("y", "S")] }));
    expect(await screen.findByRole("dialog", { name: "Sauvegarde du 1 janvier 1970" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fusionner" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("1 opening ajouté"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((await db.placements.toArray()).map((p) => [p.themeId, p.tier])).toEqual([
      ["x", "A"],
      ["y", "S"],
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(async () => expect(await exportBackup(new Date(0))).toEqual(before));
  });

  it("nothing new in the file: no Annuler", async () => {
    await db.placements.put(placement("x", "A"));
    const { container } = renderPage();
    importFile(container, JSON.stringify(await exportBackup()));
    fireEvent.click(await screen.findByRole("button", { name: "Fusionner" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Rien de nouveau"));
    expect(screen.queryByRole("button", { name: "Annuler" })).toBeNull();
  });

  it("Fermer imports nothing", async () => {
    await db.placements.put(placement("x", "A"));
    const { container } = renderPage();
    importFile(container, JSON.stringify({ ...(await exportBackup()), placements: [placement("y", "S")] }));
    fireEvent.click(await screen.findByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect((await db.placements.toArray()).map((p) => p.themeId)).toEqual(["x"]);
  });

  it("empty tier list: imported at once", async () => {
    const { container } = renderPage();
    importFile(container, JSON.stringify({ ...(await exportBackup()), placements: [placement("y", "S")] }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Sauvegarde importée"));
    expect(await tierOf("y")).toBe("S");
  });

  it("bad file changes nothing", async () => {
    await db.placements.put(placement("x", "A"));
    const { container } = renderPage();
    importFile(container, "pas du json");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Fichier non reconnu"));
    expect(screen.queryByRole("button", { name: "Annuler" })).toBeNull();
    expect(await tierOf("x")).toBe("A");
    expect(await db.placements.count()).toBe(1);
  });

  it("an import that fails changes nothing: « Fichier non reconnu », no Annuler", async () => {
    await db.placements.put(placement("x", "A"));
    const file = { ...(await exportBackup()), placements: [placement("y", "S")] };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = renderPage();
    importFile(container, JSON.stringify(file));
    const replace = await screen.findByRole("button", { name: "Remplacer" });
    vi.spyOn(db, "transaction").mockRejectedValueOnce(new Error("quota"));
    fireEvent.click(replace);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Fichier non reconnu"));
    expect(screen.queryByRole("button", { name: "Annuler" })).toBeNull();
    expect((await db.placements.toArray()).map((p) => [p.themeId, p.tier])).toEqual([["x", "A"]]);
  });

  it("wipe then Annuler", async () => {
    await db.placements.bulkPut([placement("x", "A"), placement("y", "S")]);
    const tiers = await db.tiers.toArray();
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Tout effacer" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Tier list effacée"));
    expect(await db.placements.count()).toBe(0);
    expect(await db.tiers.toArray()).toEqual(tiers);
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(async () => expect(await db.placements.count()).toBe(2));
    await act(async () => {});
  });

  it("links", () => {
    renderPage();
    expect(screen.getByRole("link", { name: "Revoir l'intro" })).toHaveAttribute("href", "/intro");
    expect(screen.getByRole("link", { name: "Modifier les tiers" })).toHaveAttribute("href", "/partie");
  });

  it("no helper text under the labels", async () => {
    const { container } = renderPage();
    await screen.findByText("S, A, B, C, D");
    expect(container.querySelector("p")).toBeNull();
    expect(screen.queryByText(/Classés|Dernière partie/)).toBeNull();
  });
});
