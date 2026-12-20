import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CRITERIA } from "../content/media";
import { db } from "../db/db";
import type { Scores } from "../domain/rating";
import { DEFAULT_TIERS, type TierDef } from "../domain/tiers";
import { moveReplayed, rankCurrent } from "../game/commands";
import { useUi } from "../state/ui";
import { PHONE } from "../ui/media";
import { RatingPanel } from "./RatingPanel";

vi.mock("../game/commands", () => ({
  rankCurrent: vi.fn(() => Promise.resolve(true)),
  moveReplayed: vi.fn(() => Promise.resolve(true)),
}));

beforeEach(async () => {
  await db.delete();
  await db.open();
  vi.mocked(rankCurrent).mockClear();
  vi.mocked(moveReplayed).mockClear();
  useUi.setState({ replay: null, drag: null, editingTiers: false, noteShownFor: null });
});
afterEach(() => vi.unstubAllGlobals());

async function setup({
  tiers = DEFAULT_TIERS,
  onClose = vi.fn(),
  fullscreen = false,
  scores,
}: {
  tiers?: readonly TierDef[];
  onClose?: () => void;
  fullscreen?: boolean;
  scores?: Scores;
} = {}) {
  if (scores) await db.ratings.put({ themeId: "t1", scores });
  const opener = createRef<HTMLButtonElement>();
  const page = (
    <>
      <button type="button" ref={opener}>
        Noter
      </button>
      <button type="button">Ailleurs</button>
    </>
  );
  const utils = render(
    <>
      {page}
      <RatingPanel
        id="r"
        themeId="t1"
        tiers={tiers}
        onClose={onClose}
        opener={opener}
        fullscreen={fullscreen}
        leaving={false}
        onGone={vi.fn()}
      />
    </>,
  );
  // the focus lands once the stored scores are read
  await waitFor(() => expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true));
  return {
    ...utils,
    opener,
    onClose,
    close: () =>
      utils.rerender(
        <>
          {page}
          {null}
        </>,
      ),
  };
}

const group = (name: string) => screen.getByRole("radiogroup", { name });
const radio = (name: string, score: number) =>
  within(group(name)).getByRole("radio", { name: String(score) });
const pressed = (name: string) =>
  within(group(name))
    .getAllByRole("radio")
    .filter((r) => r.getAttribute("aria-checked") === "true")
    .map((r) => r.textContent);
const show = () => screen.getByRole("button", { name: "Afficher la note" });
const note = () => screen.getByRole("status");
const rankButton = () => screen.queryByRole("button", { name: /^Classer en/ });
const radar = () => screen.getByRole("img", { name: /^Musicalité .*Cohérence/ });
const FULL: Scores = { 1: 5, 2: 4, 3: 4, 4: 4, 5: 4 };

describe("RatingPanel, desktop card", () => {
  it("one 1–5 group per criterion, the first one focused; nothing rated yet", async () => {
    await setup();
    expect(screen.getByRole("dialog", { name: "Notes" })).toBeInTheDocument();
    for (const c of CRITERIA)
      expect(
        within(group(c.short))
          .getAllByRole("radio")
          .map((r) => r.textContent),
      ).toEqual(["1", "2", "3", "4", "5"]);
    expect(document.activeElement).toBe(radio("Musicalité", 1));
    expect(radar()).toHaveAccessibleName("Musicalité –, Émotions –, Trigger –, Visuel –, Cohérence –");
    expect(radar().querySelector("[data-shape]")).toHaveAttribute("data-shape", "empty");
    expect(show()).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Effacer" })).toBeNull();
  });

  it("scores are saved and drawn, but the note stays hidden until the fifth", async () => {
    await setup();
    for (const c of CRITERIA.slice(0, 4)) await userEvent.click(radio(c.short, 4));
    expect(radar()).toHaveAccessibleName("Musicalité 4, Émotions 4, Trigger 4, Visuel 4, Cohérence –");
    expect(note()).toBeEmptyDOMElement();
    expect(rankButton()).toBeNull();

    await userEvent.click(radio("Cohérence", 5));
    expect(note()).toHaveTextContent("Moyenne 4,2, suggestion : A");
    expect(rankButton()).toHaveAccessibleName("Classer en A");
    expect(screen.queryByRole("button", { name: "Afficher la note" })).toBeNull();
    // revealed: the outline draws itself, the pastille pops in, the average counts up to its value
    expect(radar().querySelector("[data-draw]")).not.toBeNull();
    expect(note().querySelector("[data-pop]")).not.toBeNull();
    await waitFor(() => expect(within(note()).getByText("4,2")).toBeInTheDocument(), { timeout: 3000 });
    await waitFor(async () =>
      expect(await db.ratings.get("t1")).toEqual({
        themeId: "t1",
        scores: { 1: 4, 2: 4, 3: 4, 4: 4, 5: 5 },
      }),
    );
    expect(rankCurrent).not.toHaveBeenCalled();
  });

  it("« Afficher la note » reveals it early; it then follows the scores", async () => {
    await setup();
    await userEvent.click(radio("Musicalité", 5));
    expect(note()).toBeEmptyDOMElement();
    await userEvent.click(show());
    expect(note()).toHaveTextContent("Moyenne 5,0, suggestion : S");
    // the button that had the focus is gone: the focus stays in the notes
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
    await userEvent.click(radio("Émotions", 3));
    expect(note()).toHaveTextContent("Moyenne 4,0, suggestion : A");
  });

  it("an opening already rated shows its note at once, without the reveal", async () => {
    await setup({ scores: FULL });
    expect(within(note()).getByText("4,2")).toBeInTheDocument();
    expect(note().querySelector("[data-pop]")).toBeNull();
    expect(radar().querySelector("[data-draw]")).toBeNull();
  });

  it("keyboard: arrows, Home/End and digits (by physical key) pick a score", async () => {
    await setup();
    const key = (init: object) => fireEvent.keyDown(document.activeElement as Element, init);
    key({ key: "ArrowRight" });
    expect(pressed("Musicalité")).toEqual(["1"]);
    key({ key: "ArrowRight" });
    expect(pressed("Musicalité")).toEqual(["2"]);
    expect(document.activeElement).toHaveTextContent("2");
    key({ key: "End" });
    expect(pressed("Musicalité")).toEqual(["5"]);
    key({ key: "ArrowUp" });
    expect(pressed("Musicalité")).toEqual(["5"]);
    // AZERTY: the « 3 » key types " without Shift
    key({ key: '"', code: "Digit3" });
    expect(pressed("Musicalité")).toEqual(["3"]);
    key({ key: "Home" });
    expect(pressed("Musicalité")).toEqual(["1"]);
    // out of the scale: nothing
    key({ key: "7", code: "Digit7" });
    expect(pressed("Musicalité")).toEqual(["1"]);
    // the chosen score is the group's only Tab stop
    const radios = within(group("Musicalité")).getAllByRole("radio");
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  });

  it("spreads the suggestion over the current tiers", async () => {
    const three: TierDef[] = [
      { id: "top", label: "Top", color: "violet", order: "a0" },
      { id: "mid", label: "Mid", color: "grey", order: "a1" },
      { id: "bof", label: "Bof", color: "teal", order: "a2" },
    ];
    await setup({ tiers: three, scores: { 1: 2, 2: 2, 3: 3, 4: 2, 5: 1 } });
    // 10 / 5 = 2: three quarters down three tiers, position 1.5, a tie that goes to the better one (Mid)
    expect(note()).toHaveTextContent("Moyenne 2,0, suggestion : Mid");
    expect(pressed("Visuel")).toEqual(["2"]);
  });

  it("Effacer forgets the opening's scores and hides the note again", async () => {
    await setup({ scores: { 1: 4 } });
    await userEvent.click(show());
    await userEvent.click(screen.getByRole("button", { name: "Effacer" }));
    expect(note()).toBeEmptyDOMElement();
    expect(show()).toBeDisabled();
    await waitFor(async () => expect(await db.ratings.get("t1")).toBeUndefined());
    await userEvent.click(radio("Musicalité", 2));
    expect(note()).toBeEmptyDOMElement();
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
    const { opener, close } = await setup();
    act(close);
    expect(document.activeElement).toBe(opener.current);
  });

  it("« Classer en X » ranks the opening there and closes", async () => {
    const { onClose } = await setup({ scores: FULL });
    await userEvent.click(screen.getByRole("button", { name: "Classer en A" }));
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
    await setup({ scores: { 1: 1 } });
    await userEvent.click(show());
    await userEvent.click(screen.getByRole("button", { name: "Classer en D" }));
    expect(moveReplayed).toHaveBeenCalledWith("D", undefined, "t1");
    expect(rankCurrent).not.toHaveBeenCalled();
  });
});

describe("RatingPanel, fullscreen", () => {
  it("the note takes the place of the rows; « Modifier » brings them back, the radar stays", async () => {
    const { onClose } = await setup({ fullscreen: true, scores: { 1: 5, 2: 4, 3: 4, 4: 4 } });
    const before = radar();
    await userEvent.click(radio("Cohérence", 4));
    expect(note()).toHaveTextContent("Moyenne 4,2, suggestion : A");
    expect(screen.queryAllByRole("radiogroup")).toHaveLength(0);
    expect(radar()).toBe(before);
    expect(screen.getByRole("dialog")).toHaveFocus();

    await userEvent.click(screen.getByRole("button", { name: "Modifier" }));
    expect(note()).toBeEmptyDOMElement();
    // still complete, but it does not flip back under the finger
    await userEvent.click(radio("Musicalité", 1));
    expect(screen.getAllByRole("radiogroup")).toHaveLength(5);
    await userEvent.click(show());
    expect(note()).toHaveTextContent("Moyenne 3,4, suggestion : B");
    expect(note().querySelector("[data-pop]")).not.toBeNull();

    // a press on the video is a pause, not a way out
    fireEvent.pointerDown(screen.getByRole("button", { name: "Ailleurs" }));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Classer en B" }));
    expect(rankCurrent).toHaveBeenCalledWith("B", undefined, "t1");
    expect(onClose).toHaveBeenCalled();
  });
});

describe("RatingPanel, phone sheet", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === PHONE,
      addEventListener() {},
      removeEventListener() {},
    }));
  });
  const asked = () => screen.getByRole("heading", { level: 2 }).textContent;
  const choose = async (s: number, then: string | null) => {
    await userEvent.click(radio(asked() ?? "", s));
    if (then) await waitFor(() => expect(asked()).toBe(then));
    else await waitFor(() => expect(screen.queryByRole("heading", { level: 2 })).toBeNull());
  };

  it("one criterion at a time, then the radar and the note", async () => {
    await setup();
    expect(asked()).toBe("Musicalité");
    expect(screen.getByRole("button", { name: "Précédent" })).toBeDisabled();
    await choose(5, "Émotions");
    expect(document.activeElement).toBe(radio("Émotions", 1));
    await choose(4, "Trigger");
    await choose(4, "Visuel");
    await choose(4, "Cohérence");
    await choose(4, null);
    expect(radar().querySelector("[data-draw]")).not.toBeNull();
    expect(note()).toHaveTextContent("Moyenne 4,2, suggestion : A");
    expect(screen.getByRole("button", { name: "Fermer" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Revoir" }));
    expect(asked()).toBe("Musicalité");
    expect(pressed("Musicalité")).toEqual(["5"]);
    await userEvent.click(screen.getByRole("button", { name: "Visuel" }));
    expect(asked()).toBe("Visuel");
    await userEvent.click(screen.getByRole("button", { name: "Précédent" }));
    expect(asked()).toBe("Trigger");
    expect(rankCurrent).not.toHaveBeenCalled();
  });

  it("« Sans note » leaves the criterion without a score: the end asks before showing the note", async () => {
    await setup({ scores: { 1: 5, 2: 4, 3: 4, 4: 4 } });
    expect(asked()).toBe("Cohérence");
    await userEvent.click(screen.getByRole("button", { name: "Sans note" }));
    expect(radar()).toHaveAccessibleName(/Cohérence –$/);
    expect(note()).toBeEmptyDOMElement();
    await userEvent.click(show());
    // 17 / 4 = 4.25
    expect(note()).toHaveTextContent("suggestion : A");
    await userEvent.click(screen.getByRole("button", { name: "Classer en A" }));
    expect(rankCurrent).toHaveBeenCalledWith("A", undefined, "t1");
  });

  it("« Sans note » takes back a score already given", async () => {
    await setup({ scores: FULL });
    await userEvent.click(screen.getByRole("button", { name: "Revoir" }));
    await userEvent.click(screen.getByRole("button", { name: "Sans note" }));
    expect(asked()).toBe("Émotions");
    await waitFor(async () =>
      expect((await db.ratings.get("t1"))?.scores).toEqual({ 2: 4, 3: 4, 4: 4, 5: 4 }),
    );
  });

  it("arrows move along the scale without leaving the criterion", async () => {
    await setup();
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(asked()).toBe("Musicalité");
    expect(pressed("Musicalité")).toEqual(["2"]);
  });
});
