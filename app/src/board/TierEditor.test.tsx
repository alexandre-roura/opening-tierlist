import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { moveTier } from "../db/actions";
import { db } from "../db/db";
import { useTiers } from "../db/hooks";
import { removeTier } from "../game/commands";
import { useUi } from "../state/ui";
import { AddTierButton, TierEditor } from "./TierEditor";

function Harness({ added = null }: { added?: string | null }) {
  const tiers = useTiers();
  if (!tiers) return null;
  return (
    <div>
      {tiers.map((t, i) => (
        <div key={t.id} data-row={t.id}>
          <TierEditor
            tier={t}
            index={i}
            count={tiers.length}
            onDelete={() => {
              removeTier(t.id).catch(console.error);
            }}
            focus={t.id === added ? { select: true, n: 1 } : null}
          />
        </div>
      ))}
    </div>
  );
}

const order = async () =>
  (await db.tiers.toArray()).sort((a, b) => (a.order < b.order ? -1 : 1)).map((t) => t.id);
const field = (label: string) => screen.getByRole("textbox", { name: `Nom du tier ${label}` });

beforeEach(async () => {
  await db.delete();
  await db.open();
  useUi.setState({ toast: null, editingTiers: true });
});

describe("TierEditor: label field", () => {
  it("an empty or blank label goes back to the previous one on blur, without writing", async () => {
    render(<Harness />);
    const f = await screen.findByRole("textbox", { name: "Nom du tier B" });
    const put = vi.spyOn(db.tiers, "update");
    fireEvent.change(f, { target: { value: "   " } });
    fireEvent.blur(f);
    expect(f).toHaveValue("B");
    expect(put).not.toHaveBeenCalled();
  });

  it("Enter commits, Escape reverts the field", async () => {
    render(<Harness />);
    const f = await screen.findByRole("textbox", { name: "Nom du tier C" });
    fireEvent.change(f, { target: { value: "Bof" } });
    fireEvent.keyDown(f, { key: "Escape" });
    expect(f).toHaveValue("C");
    fireEvent.change(f, { target: { value: "  Bof " } });
    fireEvent.keyDown(f, { key: "Enter" });
    await waitFor(async () => expect((await db.tiers.get("C"))?.label).toBe("Bof"));
    await waitFor(() => expect(field("Bof")).toHaveValue("Bof"));
  });

  it("Escape in a changed field does not reach the page; in an unchanged one it does", async () => {
    render(<Harness />);
    const f = await screen.findByRole("textbox", { name: "Nom du tier S" });
    const seen = vi.fn();
    window.addEventListener("keydown", seen);
    fireEvent.change(f, { target: { value: "X" } });
    fireEvent.keyDown(f, { key: "Escape" });
    expect(seen).not.toHaveBeenCalled();
    fireEvent.keyDown(f, { key: "Escape" });
    expect(seen).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", seen);
  });

  it("refuses typing past 12 graphemes (emoji count as one)", async () => {
    render(<Harness />);
    const f = await screen.findByRole("textbox", { name: "Nom du tier S" });
    const family = "👨‍👩‍👧";
    fireEvent.change(f, { target: { value: family.repeat(12) } });
    expect(f).toHaveValue(family.repeat(12));
    fireEvent.change(f, { target: { value: family.repeat(13) } });
    expect(f).toHaveValue(family.repeat(12));
  });

  it("autoFocus focuses and selects the field", async () => {
    render(<Harness added="D" />);
    const f = (await screen.findByRole("textbox", { name: "Nom du tier D" })) as HTMLInputElement;
    await waitFor(() => expect(f).toHaveFocus());
    expect([f.selectionStart, f.selectionEnd]).toEqual([0, 1]);
  });
});

describe("TierEditor: reorder and delete", () => {
  it("Monter / Descendre are disabled at the ends and keep the focus on the moved row", async () => {
    render(<Harness />);
    await screen.findByRole("textbox", { name: "Nom du tier S" });
    expect(screen.getByRole("button", { name: "Monter S" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Descendre D" })).toBeDisabled();
    const down = screen.getByRole("button", { name: "Descendre B" });
    down.focus();
    fireEvent.click(down);
    await waitFor(async () => expect(await order()).toEqual(["S", "A", "C", "B", "D"]));
    await waitFor(() => expect(screen.getByRole("button", { name: "Descendre B" })).toHaveFocus());
    // at the bottom, « Descendre » turns disabled: the focus falls back to « Monter » of the same row
    fireEvent.click(screen.getByRole("button", { name: "Descendre B" }));
    await waitFor(async () => expect(await order()).toEqual(["S", "A", "C", "D", "B"]));
    await waitFor(() => expect(screen.getByRole("button", { name: "Monter B" })).toHaveFocus());
  });

  it("Supprimer deletes with an undoable toast; disabled for the only tier", async () => {
    render(<Harness />);
    fireEvent.click(await screen.findByRole("button", { name: "Supprimer B" }));
    await waitFor(async () => expect(await order()).toEqual(["S", "A", "C", "D"]));
    expect(useUi.getState().toast).toMatchObject({ text: "Tier « B » supprimé", undoable: true });
    await db.tiers.bulkDelete(["S", "A", "C"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Supprimer D" })).toBeDisabled());
  });
});

describe("TierEditor: colour picker", () => {
  it("opens on the swatch, arrows move, Enter selects and closes, focus back on the swatch", async () => {
    render(<Harness />);
    const swatch = await screen.findByRole("button", { name: "Couleur de S" });
    expect(swatch).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(swatch);
    expect(swatch).toHaveAttribute("aria-expanded", "true");
    const group = screen.getByRole("radiogroup", { name: "Couleur de S" });
    const names = within(group)
      .getAllByRole("radio")
      .map((r) => r.getAttribute("aria-label"));
    expect(names).toEqual([
      "rouge",
      "orange",
      "jaune",
      "vert",
      "bleu",
      "violet",
      "rose",
      "turquoise",
      "vert clair",
      "gris",
    ]);
    const red = within(group).getByRole("radio", { name: "rouge" });
    await waitFor(() => expect(red).toHaveFocus());
    fireEvent.keyDown(red, { key: "ArrowRight" });
    expect(within(group).getByRole("radio", { name: "orange" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowLeft" });
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowLeft" });
    const grey = within(group).getByRole("radio", { name: "gris" });
    expect(grey).toHaveFocus();
    fireEvent.keyDown(grey, { key: "Enter" });
    await waitFor(async () => expect((await db.tiers.get("S"))?.color).toBe("grey"));
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(swatch).toHaveFocus();
  });

  it("Escape closes the picker only (does not reach the page); outside click closes it", async () => {
    render(<Harness />);
    const swatch = await screen.findByRole("button", { name: "Couleur de A" });
    fireEvent.click(swatch);
    const seen = vi.fn();
    window.addEventListener("keydown", seen);
    const radio = within(screen.getByRole("radiogroup")).getByRole("radio", { name: "orange" });
    fireEvent.keyDown(radio, { key: "Escape" });
    window.removeEventListener("keydown", seen);
    expect(seen).not.toHaveBeenCalled();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(swatch).toHaveFocus();

    fireEvent.click(swatch);
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect((await db.tiers.get("A"))?.color).toBe("orange");
  });
});

describe("TierEditor: colour picker semantics", () => {
  it("Tab closes the palette and puts the focus on the swatch, leaving the Tab to the browser", async () => {
    render(<Harness />);
    const swatch = await screen.findByRole("button", { name: "Couleur de B" });
    fireEvent.click(swatch);
    const radio = within(screen.getByRole("radiogroup")).getByRole("radio", { name: "jaune" });
    await waitFor(() => expect(radio).toHaveFocus());
    expect(fireEvent.keyDown(radio, { key: "Tab" })).toBe(true);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(swatch).toHaveFocus();
  });

  it("the swatch controls the open palette (aria-controls), with no generic aria-haspopup", async () => {
    render(<Harness />);
    const swatch = await screen.findByRole("button", { name: "Couleur de C" });
    expect(swatch).not.toHaveAttribute("aria-haspopup");
    expect(swatch).not.toHaveAttribute("aria-controls");
    fireEvent.click(swatch);
    const group = screen.getByRole("radiogroup");
    expect(group.id).not.toBe("");
    expect(swatch).toHaveAttribute("aria-controls", group.id);
  });
});

describe("TierEditor: a failed move", () => {
  it("does not leave a pending focus move behind for a later reorder", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Harness />);
    await screen.findByRole("textbox", { name: "Nom du tier S" });
    const update = vi.spyOn(db.tiers, "update").mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(screen.getByRole("button", { name: "Descendre B" }));
    await waitFor(() => expect(error).toHaveBeenCalled());
    update.mockRestore();
    const s = field("S");
    s.focus();
    // another row moves above B: B's index changes, but its failed move must not grab the focus
    await act(async () => {
      await moveTier("D", 0);
    });
    await waitFor(async () => expect(await order()).toEqual(["D", "S", "A", "B", "C"]));
    expect(s).toHaveFocus();
    error.mockRestore();
  });
});

describe("AddTierButton", () => {
  it("adds « Nouveau » with the first unused colour and reports its id", async () => {
    await db.tiers.update("S", { color: "violet" });
    const tiers = (await db.tiers.toArray()).sort((a, b) => (a.order < b.order ? -1 : 1));
    const onAdded = vi.fn();
    render(<AddTierButton tiers={tiers} onAdded={onAdded} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un tier" }));
    await waitFor(() => expect(onAdded).toHaveBeenCalled());
    const id = onAdded.mock.calls[0]?.[0] as string;
    // S took violet: red is free again and comes first
    expect(await db.tiers.get(id)).toMatchObject({ label: "Nouveau", color: "red" });
    await act(async () => {});
  });
});
