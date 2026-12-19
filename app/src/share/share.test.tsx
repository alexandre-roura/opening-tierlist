import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatalog } from "../catalog/catalog";
import { setCatalog } from "../db/actions";
import { db } from "../db/db";
import { Device } from "../domain/merge.device";
import { UndoToast } from "../game/UndoToast";
import { useUi } from "../state/ui";
import { addressesOf } from "./address";
import { ReceivePage } from "./ReceivePage";
import { SendDialog } from "./SendDialog";

const ids = loadCatalog().themes.map((t) => t.id);
const ranked = (n: number) => {
  const d = new Device("a");
  ids.slice(0, n).forEach((id, i) => {
    d.put(i + 1, id, "S");
  });
  return d.b;
};
const hashOf = (address: string) => new URL(address).hash;

function open(hash: string) {
  const router = createMemoryRouter(
    [
      { path: "/recevoir", element: <ReceivePage /> },
      { path: "*", element: <p>ailleurs</p> },
    ],
    { initialEntries: [`/recevoir${hash}`] },
  );
  render(
    <>
      <RouterProvider router={router} />
      <UndoToast />
    </>,
  );
  return router;
}
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(async () => {
  await db.delete();
  await db.open();
  useUi.setState({ toast: null });
});

describe("/recevoir", () => {
  it("writes nothing before « Fusionner », then goes to the game without the code; Annuler", async () => {
    const router = open(hashOf(addressesOf(ranked(3)).link));
    expect(screen.getByRole("heading", { level: 2, name: "Tier list du 19 décembre 2026" })).toBeVisible();
    expect(await db.placements.count()).toBe(0);
    fireEvent.click(button("Fusionner"));
    await screen.findByText("3 openings ajoutés");
    await waitFor(() => expect(router.state.location).toMatchObject({ pathname: "/partie", hash: "" }));
    expect(await db.placements.count()).toBe(3);
    fireEvent.click(button("Annuler"));
    await waitFor(async () => expect(await db.placements.count()).toBe(0));
  });

  it("one code of several: back home for the next one; closing drops the code", async () => {
    const { codes } = addressesOf(ranked(250));
    const router = open(hashOf(codes[0] as string));
    expect(
      screen.getByRole("heading", { level: 2, name: new RegExp(`, 1 sur ${codes.length}$`) }),
    ).toBeVisible();
    fireEvent.click(button("Fusionner"));
    await waitFor(() => expect(router.state.location).toMatchObject({ pathname: "/", hash: "" }));
    await act(() => router.navigate(`/recevoir${hashOf(codes[1] as string)}`));
    const before = await db.placements.count();
    fireEvent.click(button("Fermer"));
    expect(router.state.location).toMatchObject({ pathname: "/", hash: "" });
    expect(await db.placements.count()).toBe(before);
  });

  it("cut, or of another catalog: a short message, nothing to merge", () => {
    const hash = hashOf(addressesOf(ranked(1)).link);
    open(hash.slice(0, -2));
    expect(screen.getByRole("heading", { name: "Code illisible" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Fusionner" })).toBeNull();
  });

  it("an opening this app does not know yet: reload, the code stays in the address", () => {
    const hash = hashOf(addressesOf(ranked(1)).link);
    const all = loadCatalog();
    setCatalog({ ...all, byId: new Map([...all.byId].slice(1)) });
    const router = open(hash);
    setCatalog(all);
    expect(screen.getByRole("heading", { name: "Code d'une autre version de l'app" })).toBeVisible();
    expect(button("Recharger")).toBeVisible();
    expect(router.state.location.hash).toBe(hash);
  });

  it("a merge that fails says so", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const put = vi.spyOn(db.placements, "bulkPut").mockRejectedValueOnce(new Error("quota"));
    open(hashOf(addressesOf(ranked(1)).link));
    fireEvent.click(button("Fusionner"));
    await screen.findByText("Fusion impossible");
    put.mockRestore();
  });
});

describe("SendDialog", () => {
  it("one code at a time, with its place among them", () => {
    render(<SendDialog sending={addressesOf(ranked(250))} onClose={() => {}} />);
    expect(button("Précédent")).toBeDisabled();
    const first = screen.getByRole("img", { name: /^QR code 1 sur/ }).innerHTML;
    fireEvent.click(button("Suivant"));
    expect(screen.getByRole("img", { name: /^QR code 2 sur/ }).innerHTML).not.toBe(first);
    expect(button("Précédent")).toBeEnabled();
  });

  it("a single code: no pager", () => {
    render(<SendDialog sending={addressesOf(ranked(2))} onClose={() => {}} />);
    expect(screen.getByRole("img", { name: "QR code" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Suivant" })).toBeNull();
  });
});
