import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CRITERIA } from "../content/media";
import { db } from "../db/db";
import { DEFAULT_TIERS, type TierDef } from "../domain/tiers";
import { useUi } from "../state/ui";
import { moveReplayed, rankCurrent } from "./commands";
import { RatingPopover } from "./RatingPopover";

vi.mock("./commands", () => ({
  rankCurrent: vi.fn(() => Promise.resolve(true)),
  moveReplayed: vi.fn(() => Promise.resolve(true)),
}));

beforeEach(async () => {
  await db.delete();
  await db.open();
  vi.mocked(rankCurrent).mockClear();
  vi.mocked(moveReplayed).mockClear();
  useUi.setState({ replay: null, drag: null, editingTiers: false });
});

async function setup({
  tiers = DEFAULT_TIERS,
  onClose = vi.fn(),
}: {
  tiers?: readonly TierDef[];
  onClose?: () => void;
} = {}) {
  const opener = createRef<HTMLButtonElement>();
  const utils = render(
    <>
      <button type="button" ref={opener}>
        Noter
      </button>
      <button type="button">Ailleurs</button>
      <RatingPopover id="r" themeId="t1" tiers={tiers} onClose={onClose} opener={opener} />
    </>,
  );
  // the focus lands once the stored scores are read
  await waitFor(() => expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true));
  return { ...utils, opener, onClose };
}

const group = (name: string) => screen.getByRole("radiogroup", { name });
const pressed = (name: string) =>
  within(group(name))
    .getAllByRole("radio")
    .filter((r) => r.getAttribute("aria-checked") === "true")
    .map((r) => r.textContent);

describe("RatingPopover", () => {
  it("one 1–5 group per criterion, the first one focused; nothing rated yet", async () => {
    await setup();
    expect(screen.getByRole("dialog", { name: "Notes" })).toBeInTheDocument();
    expect(screen.getAllByRole("radiogroup")).toHaveLength(5);
    for (const c of CRITERIA) {
      expect(
        within(group(c.title))
          .getAllByRole("radio")
          .map((r) => r.textContent),
      ).toEqual(["1", "2", "3", "4", "5"]);
    }
    expect(document.activeElement).toBe(within(group("La musicalité")).getByRole("radio", { name: "1" }));
    expect(screen.getByText("–")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Effacer" })).toBeNull();
  });

  it("clicks save the scores; the average and the suggested tier follow", async () => {
    await setup();
    await userEvent.click(within(group("La musicalité")).getByRole("radio", { name: "5" }));
    await waitFor(() => expect(pressed("La musicalité")).toEqual(["5"]));
    expect(screen.getByRole("status")).toHaveTextContent("Moyenne5,0Suggestion : S");

    await userEvent.click(within(group("Les émotions")).getByRole("radio", { name: "3" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Moyenne4,0Suggestion : A"));
    expect(await db.ratings.get("t1")).toEqual({ themeId: "t1", scores: { 1: 5, 2: 3 } });
  });

  it("keyboard: arrows, Home/End and digits (by physical key) pick a score", async () => {
    await setup();
    const first = within(group("La musicalité")).getByRole("radio", { name: "1" });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    await waitFor(() => expect(pressed("La musicalité")).toEqual(["1"]));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    await waitFor(() => expect(pressed("La musicalité")).toEqual(["2"]));
    expect(document.activeElement).toHaveTextContent("2");
    fireEvent.keyDown(document.activeElement as Element, { key: "End" });
    await waitFor(() => expect(pressed("La musicalité")).toEqual(["5"]));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowUp" });
    expect(pressed("La musicalité")).toEqual(["5"]);
    // AZERTY: the « 3 » key types " without Shift
    fireEvent.keyDown(document.activeElement as Element, { key: '"', code: "Digit3" });
    await waitFor(() => expect(pressed("La musicalité")).toEqual(["3"]));
    fireEvent.keyDown(document.activeElement as Element, { key: "Home" });
    await waitFor(() => expect(pressed("La musicalité")).toEqual(["1"]));
    // out of the scale: nothing
    fireEvent.keyDown(document.activeElement as Element, { key: "7", code: "Digit7" });
    expect(pressed("La musicalité")).toEqual(["1"]);
    // the chosen score is the group's only Tab stop
    const radios = within(group("La musicalité")).getAllByRole("radio");
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  });

  it("shows stored scores and spreads the suggestion over the current tiers", async () => {
    await db.ratings.put({ themeId: "t1", scores: { 1: 2, 2: 2, 3: 3, 4: 2, 5: 1 } });
    const three: TierDef[] = [
      { id: "top", label: "Top", color: "violet", order: "a0" },
      { id: "mid", label: "Mid", color: "grey", order: "a1" },
      { id: "bof", label: "Bof", color: "teal", order: "a2" },
    ];
    await setup({ tiers: three });
    // 10 / 5 = 2: three quarters down three tiers, position 1.5, a tie that goes to the better one (Mid)
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Moyenne2,0Suggestion : Mid"));
    expect(pressed("Le visuel")).toEqual(["2"]);
  });

  it("Effacer forgets the opening's scores", async () => {
    await db.ratings.put({ themeId: "t1", scores: { 1: 4 } });
    await setup();
    await userEvent.click(await screen.findByRole("button", { name: "Effacer" }));
    await waitFor(() => expect(screen.getByText("–")).toBeInTheDocument());
    expect(await db.ratings.get("t1")).toBeUndefined();
  });

  it("Escape, N, Fermer and a press outside close it; the opener does not", async () => {
    const { onClose, opener } = await setup();
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    fireEvent.keyDown(document.activeElement as Element, { key: "n" });
    expect(onClose).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(onClose).toHaveBeenCalledTimes(3);
    fireEvent.pointerDown(opener.current as HTMLElement);
    fireEvent.pointerDown(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(3);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Ailleurs" }));
    expect(onClose).toHaveBeenCalledTimes(4);
  });

  it("closing with the focus inside gives it back to the opener", async () => {
    const { opener, unmount, rerender } = await setup();
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
    act(() => {
      rerender(
        <>
          <button type="button" ref={opener}>
            Noter
          </button>
          <button type="button">Ailleurs</button>
        </>,
      );
    });
    expect(document.activeElement).toBe(opener.current);
    unmount();
  });

  it("« Classer en X » shows with a suggestion only; a click ranks the opening there and closes", async () => {
    const { onClose } = await setup();
    expect(screen.queryByRole("button", { name: /^Classer en/ })).toBeNull();
    await userEvent.click(within(group("La musicalité")).getByRole("radio", { name: "4" }));
    const rank = await screen.findByRole("button", { name: "Classer en A" });
    expect(rankCurrent).not.toHaveBeenCalled();
    await userEvent.click(rank);
    expect(rankCurrent).toHaveBeenCalledWith("A", undefined, "t1");
    expect(moveReplayed).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("during a replay of that opening, « Classer en X » moves it instead", async () => {
    useUi.setState({
      replay: {
        themeId: "t1",
        resume: { mode: "clip", time: 0, themeId: null, positions: {}, playing: false },
      },
    });
    await setup();
    await userEvent.click(within(group("La musicalité")).getByRole("radio", { name: "1" }));
    await userEvent.click(await screen.findByRole("button", { name: "Classer en D" }));
    expect(moveReplayed).toHaveBeenCalledWith("D", undefined, "t1");
    expect(rankCurrent).not.toHaveBeenCalled();
  });
});
