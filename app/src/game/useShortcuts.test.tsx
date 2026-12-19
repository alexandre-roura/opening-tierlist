import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TIERS, type TierDef } from "../domain/tiers";
import { useUi } from "../state/ui";
import { type ShortcutHandlers, useShortcuts } from "./useShortcuts";

function handlers(): ShortcutHandlers {
  return {
    onRank: vi.fn(),
    onToggle: vi.fn(),
    onMode: vi.fn(),
    onIntro: vi.fn(),
    onSkip: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onReplay: vi.fn(),
    onBack: vi.fn(),
    onRate: vi.fn(),
    onMute: vi.fn(),
    onJump: vi.fn(),
    onVolume: vi.fn(() => true),
    onFind: vi.fn(),
  };
}

function Harness({
  h,
  onOwnKey,
  tiers = DEFAULT_TIERS,
}: {
  h: ShortcutHandlers;
  onOwnKey?: () => void;
  tiers?: readonly TierDef[];
}) {
  useShortcuts(h, tiers);
  return (
    <div>
      <div role="slider" aria-valuenow={0} tabIndex={0} data-testid="slider" />
      <input data-testid="input" />
      <input type="range" data-testid="range" />
      <dialog open>
        <button type="button" data-testid="in-dialog" />
      </dialog>
      <div role="radiogroup" data-testid="radios" />
      <search>
        <button type="button" data-testid="in-search">
          Fermer
        </button>
      </search>
      {/* biome-ignore lint/a11y/useSemanticElements: mimics the dnd-kit card wrapper (role group) */}
      <div role="group" aria-roledescription="draggable" data-testid="drag" onKeyDown={onOwnKey} />
      <button type="button" data-testid="label">
        B
      </button>
      <button type="button" data-theme-id="x0" data-testid="tile" />
    </div>
  );
}

afterEach(() => {
  useUi.setState({ editingTiers: false });
});

describe("shortcuts", () => {
  it("R on a focused tile replays it; R elsewhere does nothing", () => {
    const h = handlers();
    const { getByTestId } = render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "r" });
    expect(h.onReplay).not.toHaveBeenCalled();
    fireEvent.keyDown(getByTestId("tile"), { key: "R" });
    expect(h.onReplay).toHaveBeenCalledWith("x0");
    expect(h.onRank).not.toHaveBeenCalled();
  });

  it("/ opens the search (Maj+: on AZERTY), once per press, not while editing the tiers", () => {
    const h = handlers();
    render(<Harness h={h} tiers={[{ id: "t", label: "/", color: "red", order: "a0" }]} />);
    // fireEvent is false when the key was kept from the browser (Firefox's quick find).
    expect(fireEvent.keyDown(window, { key: "/", code: "Period", shiftKey: true })).toBe(false);
    expect(h.onFind).toHaveBeenCalledTimes(1);
    expect(h.onRank).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "/", repeat: true });
    useUi.setState({ editingTiers: true });
    fireEvent.keyDown(window, { key: "/" });
    expect(h.onFind).toHaveBeenCalledTimes(1);
  });

  it("no shortcut runs from inside the search, its buttons included", () => {
    const h = handlers();
    const { getByTestId } = render(<Harness h={h} />);
    for (const key of ["1", "s", " ", "f", "i", "n", "/", "ArrowRight", "Escape"])
      fireEvent.keyDown(getByTestId("in-search"), { key });
    fireEvent.keyDown(getByTestId("in-search"), { key: "z", ctrlKey: true });
    for (const fn of Object.values(h)) expect(fn).not.toHaveBeenCalled();
  });

  it("Escape goes back to the game, except while editing the tiers", () => {
    const h = handlers();
    const { getByTestId } = render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(h.onBack).toHaveBeenCalledTimes(1);
    useUi.setState({ editingTiers: true });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(getByTestId("tile"), { key: "r" });
    expect(h.onBack).toHaveBeenCalledTimes(1);
    expect(h.onReplay).not.toHaveBeenCalled();
  });

  it("N opens the ratings, even while editing the tiers; never a rank", () => {
    const h = handlers();
    render(<Harness h={h} tiers={[{ id: "n", label: "N", color: "red", order: "a0" }]} />);
    fireEvent.keyDown(window, { key: "n" });
    fireEvent.keyDown(window, { key: "N", repeat: true });
    expect(h.onRate).toHaveBeenCalledTimes(1);
    useUi.setState({ editingTiers: true });
    fireEvent.keyDown(window, { key: "N" });
    expect(h.onRate).toHaveBeenCalledTimes(2);
    expect(h.onRank).not.toHaveBeenCalled();
  });

  it('"3" ranks in B', () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "3" });
    expect(h.onRank).toHaveBeenCalledWith("B");
  });

  it("letters rank, F toggles mode, Space toggles play, ArrowRight skips", () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "s" });
    expect(h.onRank).toHaveBeenLastCalledWith("S");
    fireEvent.keyDown(window, { key: "f" });
    expect(h.onMode).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: " " });
    expect(h.onToggle).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(h.onSkip).toHaveBeenCalledTimes(1);
  });

  it('"i" selects intro, F still toggles mode', () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "i" });
    expect(h.onIntro).toHaveBeenCalledTimes(1);
    expect(h.onMode).not.toHaveBeenCalled();
    expect(h.onRank).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "I" });
    expect(h.onIntro).toHaveBeenCalledTimes(2);
  });

  it("digits and letters follow the current tiers (renamed, reordered)", () => {
    const h = handlers();
    const { rerender } = render(<Harness h={h} />);
    const renamed = [...DEFAULT_TIERS].reverse().map((t) => (t.id === "S" ? { ...t, label: "Dieu" } : t));
    rerender(<Harness h={h} tiers={renamed} />);
    fireEvent.keyDown(window, { key: "1" });
    expect(h.onRank).toHaveBeenLastCalledWith("D");
    fireEvent.keyDown(window, { key: "s" });
    expect(h.onRank).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "a" });
    expect(h.onRank).toHaveBeenLastCalledWith("A");
  });

  it("Ctrl+Z undoes", () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    fireEvent.keyDown(window, { key: "z", metaKey: true });
    expect(h.onUndo).toHaveBeenCalledTimes(2);
    expect(h.onRank).not.toHaveBeenCalled();
  });

  it("Ctrl+Shift+Z, Cmd+Shift+Z and Ctrl+Y redo, once per press; nothing else does", () => {
    const h = handlers();
    const { getByTestId } = render(<Harness h={h} />);
    const presses = [
      { key: "Z", ctrlKey: true, shiftKey: true },
      { key: "Z", metaKey: true, shiftKey: true },
      { key: "z", ctrlKey: true, shiftKey: true }, // Caps Lock
      { key: "y", ctrlKey: true },
    ];
    for (const press of presses) {
      expect(fireEvent.keyDown(window, press)).toBe(false);
      expect(fireEvent.keyDown(window, { ...press, repeat: true })).toBe(false);
    }
    expect(h.onRedo).toHaveBeenCalledTimes(presses.length);
    fireEvent.keyDown(window, { key: "y" });
    fireEvent.keyDown(window, { key: "y", metaKey: true });
    fireEvent.keyDown(window, { key: "Z", shiftKey: true });
    fireEvent.keyDown(window, { key: "Z", ctrlKey: true, shiftKey: true, altKey: true });
    fireEvent.keyDown(getByTestId("input"), { key: "y", ctrlKey: true });
    expect(h.onRedo).toHaveBeenCalledTimes(presses.length);
    expect(h.onUndo).not.toHaveBeenCalled();
  });

  it("a held Ctrl+Z (auto-repeat) undoes once, default still prevented", () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    const repeated = fireEvent.keyDown(window, { key: "z", ctrlKey: true, repeat: true });
    expect(h.onUndo).toHaveBeenCalledTimes(1);
    expect(repeated).toBe(false);
  });

  it("a held Space toggles once, a held ArrowRight skips once", () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: " " });
    expect(fireEvent.keyDown(window, { key: " ", repeat: true })).toBe(false);
    fireEvent.keyDown(window, { key: " ", repeat: true });
    expect(h.onToggle).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowRight", repeat: true });
    expect(h.onSkip).toHaveBeenCalledTimes(1);
  });

  it("digits follow the physical key (AZERTY: & is Digit1, é is Digit2, numpad too)", () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "&", code: "Digit1" });
    expect(h.onRank).toHaveBeenLastCalledWith("S");
    fireEvent.keyDown(window, { key: "é", code: "Digit2" });
    expect(h.onRank).toHaveBeenLastCalledWith("A");
    fireEvent.keyDown(window, { key: "3", code: "Numpad3" });
    expect(h.onRank).toHaveBeenLastCalledWith("B");
    // NumLock off: numpad keys send navigation keys, which never rank
    fireEvent.keyDown(window, { key: "End", code: "Numpad1" });
    fireEvent.keyDown(window, { key: "ArrowDown", code: "Numpad2" });
    expect(h.onRank).toHaveBeenCalledTimes(3);
    // letters still match labels; F, I and R keep their player meaning
    fireEvent.keyDown(window, { key: "c", code: "KeyC" });
    expect(h.onRank).toHaveBeenLastCalledWith("C");
    fireEvent.keyDown(window, { key: "f", code: "KeyF" });
    fireEvent.keyDown(window, { key: "i", code: "KeyI" });
    expect(h.onMode).toHaveBeenCalledTimes(1);
    expect(h.onIntro).toHaveBeenCalledTimes(1);
    expect(h.onRank).toHaveBeenCalledTimes(4);
  });

  it("ignored on slider", () => {
    const h = handlers();
    const { getByTestId } = render(<Harness h={h} />);
    const slider = getByTestId("slider");
    fireEvent.keyDown(slider, { key: "1" });
    fireEvent.keyDown(slider, { key: "z", ctrlKey: true });
    fireEvent.keyDown(getByTestId("input"), { key: "1" });
    expect(h.onRank).not.toHaveBeenCalled();
    expect(h.onUndo).not.toHaveBeenCalled();
  });

  it("keyboard-focused draggable keeps Space (keyboard drag still starts)", () => {
    const h = handlers();
    const own = vi.fn();
    const { getByTestId } = render(<Harness h={h} onOwnKey={own} />);
    fireEvent.keyDown(window, { key: "Tab" });
    fireEvent.keyDown(getByTestId("drag"), { key: " ", code: "Space" });
    expect(h.onToggle).not.toHaveBeenCalled();
    expect(own).toHaveBeenCalledTimes(1);
  });

  it("click on the card then Space toggles play and never reaches the draggable", () => {
    const h = handlers();
    const own = vi.fn();
    const { getByTestId } = render(<Harness h={h} onOwnKey={own} />);
    fireEvent.pointerDown(getByTestId("drag"));
    fireEvent.keyDown(getByTestId("drag"), { key: " ", code: "Space" });
    expect(h.onToggle).toHaveBeenCalledTimes(1);
    expect(own).not.toHaveBeenCalled();
  });

  it("click on a tier letter then Space toggles play and does not press the button", () => {
    const h = handlers();
    const { getByTestId } = render(<Harness h={h} />);
    const label = getByTestId("label");
    fireEvent.pointerDown(label);
    const down = fireEvent.keyDown(label, { key: " ", code: "Space" });
    const up = fireEvent.keyUp(label, { key: " ", code: "Space" });
    expect(h.onToggle).toHaveBeenCalledTimes(1);
    expect(h.onRank).not.toHaveBeenCalled();
    expect(down).toBe(false); // default prevented
    expect(up).toBe(false); // keyup activation of the button prevented too
  });

  it("a swallowed Space keyup is forgotten after window blur or another keydown", () => {
    const h = handlers();
    const { getByTestId } = render(<Harness h={h} />);
    const label = getByTestId("label");
    fireEvent.pointerDown(label);
    fireEvent.keyDown(label, { key: " ", code: "Space" });
    fireEvent.blur(window);
    expect(fireEvent.keyUp(label, { key: " ", code: "Space" })).toBe(true);

    fireEvent.keyDown(label, { key: " ", code: "Space" });
    fireEvent.keyDown(label, { key: "Shift" });
    expect(fireEvent.keyUp(label, { key: " ", code: "Space" })).toBe(true);
  });

  it("ArrowRight skips even from a focused draggable", () => {
    const h = handlers();
    const { getByTestId } = render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "Tab" });
    fireEvent.keyDown(getByTestId("drag"), { key: "ArrowRight" });
    expect(h.onSkip).toHaveBeenCalledTimes(1);
  });

  it("ignores modified letters (Ctrl+S, Cmd+A)", () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    fireEvent.keyDown(window, { key: "a", metaKey: true });
    expect(h.onRank).not.toHaveBeenCalled();
  });

  it("M mutes and J / L jump, once per press, never a rank even with a tier of that name", () => {
    const h = handlers();
    const tiers = ["M", "J", "L"].map((label, i) => ({ ...(DEFAULT_TIERS[i] as TierDef), label }));
    render(<Harness h={h} tiers={tiers} />);
    for (const key of ["m", "M", "j", "L"]) {
      expect(fireEvent.keyDown(window, { key })).toBe(false);
      fireEvent.keyDown(window, { key, repeat: true });
    }
    expect(h.onMute).toHaveBeenCalledTimes(2);
    expect(vi.mocked(h.onJump as () => void).mock.calls).toEqual([["left"], ["right"]]);
    expect(h.onRank).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "3", code: "Digit3" });
    expect(h.onRank).toHaveBeenCalledExactlyOnceWith(tiers[2]?.id);
  });

  it("Shift+M (the bookmark) and Ctrl, Alt or Cmd leave the sound keys alone", () => {
    const h = handlers();
    render(<Harness h={h} />);
    for (const mod of ["shiftKey", "ctrlKey", "altKey", "metaKey"]) {
      for (const key of ["m", "j", "l", "ArrowUp"]) fireEvent.keyDown(window, { key, [mod]: true });
    }
    expect(h.onMute).not.toHaveBeenCalled();
    expect(h.onJump).not.toHaveBeenCalled();
    expect(h.onVolume).not.toHaveBeenCalled();
  });

  it("up and down change the volume, again while held", () => {
    const h = handlers();
    render(<Harness h={h} />);
    expect(fireEvent.keyDown(window, { key: "ArrowUp" })).toBe(false);
    expect(fireEvent.keyDown(window, { key: "ArrowDown" })).toBe(false);
    expect(fireEvent.keyDown(window, { key: "ArrowDown", repeat: true })).toBe(false);
    expect(vi.mocked(h.onVolume as () => boolean).mock.calls).toEqual([[1], [-1], [-1]]);
  });

  it("arrows the player leaves to the page stay the page's until released", () => {
    const h = handlers();
    const onVolume = vi.fn(() => false);
    render(<Harness h={{ ...h, onVolume }} />);
    expect(fireEvent.keyDown(window, { key: "ArrowUp" })).toBe(true);
    // The card is back in place while the key is still down.
    onVolume.mockReturnValue(true);
    expect(fireEvent.keyDown(window, { key: "ArrowUp", repeat: true })).toBe(true);
    expect(onVolume).toHaveBeenCalledTimes(1);
    expect(fireEvent.keyDown(window, { key: "ArrowUp" })).toBe(false);
  });

  it("the seek bar and the volume slider let the sound keys through; a field and a dialog keep them", () => {
    const h = handlers();
    const { getByTestId } = render(<Harness h={h} />);
    for (const id of ["slider", "range", "label", "tile"]) {
      fireEvent.keyDown(getByTestId(id), { key: "m" });
      fireEvent.keyDown(getByTestId(id), { key: "ArrowUp" });
    }
    expect(h.onMute).toHaveBeenCalledTimes(4);
    expect(h.onVolume).toHaveBeenCalledTimes(4);
    for (const id of ["input", "in-dialog"]) {
      for (const key of ["m", "j", "ArrowDown"])
        expect(fireEvent.keyDown(getByTestId(id), { key })).toBe(true);
    }
    expect(fireEvent.keyDown(getByTestId("radios"), { key: "ArrowDown" })).toBe(true);
    expect(h.onMute).toHaveBeenCalledTimes(4);
    expect(h.onJump).not.toHaveBeenCalled();
    expect(h.onVolume).toHaveBeenCalledTimes(4);
    fireEvent.keyDown(getByTestId("radios"), { key: "m" });
    expect(h.onMute).toHaveBeenCalledTimes(5);
  });

  it("editing the tiers: up and down scroll, M and J / L still work; nothing during a drag", () => {
    const h = handlers();
    render(<Harness h={h} />);
    useUi.setState({ editingTiers: true });
    expect(fireEvent.keyDown(window, { key: "ArrowDown" })).toBe(true);
    fireEvent.keyDown(window, { key: "m" });
    fireEvent.keyDown(window, { key: "l" });
    expect(h.onVolume).not.toHaveBeenCalled();
    expect(h.onMute).toHaveBeenCalledTimes(1);
    expect(h.onJump).toHaveBeenCalledExactlyOnceWith("right");
    useUi.setState({ editingTiers: false, drag: {} as never });
    for (const key of ["m", "j", "ArrowUp"]) expect(fireEvent.keyDown(window, { key })).toBe(true);
    useUi.setState({ drag: null });
    expect(h.onVolume).not.toHaveBeenCalled();
    expect(h.onMute).toHaveBeenCalledTimes(1);
  });

  it("stops listening on unmount", () => {
    const h = handlers();
    const { unmount } = render(<Harness h={h} />);
    unmount();
    fireEvent.keyDown(window, { key: "1" });
    expect(h.onRank).not.toHaveBeenCalled();
  });

  it("editing the tiers: no rank and no skip; Space, F and Ctrl+Z still work", () => {
    const h = handlers();
    render(<Harness h={h} />);
    useUi.setState({ editingTiers: true });
    fireEvent.keyDown(window, { key: "1" });
    fireEvent.keyDown(window, { key: "s" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(h.onRank).not.toHaveBeenCalled();
    expect(h.onSkip).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: " " });
    fireEvent.keyDown(window, { key: "f" });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(h.onToggle).toHaveBeenCalledTimes(1);
    expect(h.onMode).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "i" });
    expect(h.onIntro).toHaveBeenCalledTimes(1);
    expect(h.onUndo).toHaveBeenCalledTimes(1);
  });

  it("keys inside a radiogroup (the colour picker) belong to it", () => {
    const h = handlers();
    const { getByTestId } = render(
      <>
        <Harness h={h} />
        <div role="radiogroup" aria-label="Couleur">
          {/* biome-ignore lint/a11y/useSemanticElements: mimics the colour picker's swatch radios */}
          <button type="button" role="radio" aria-checked data-testid="radio" />
        </div>
      </>,
    );
    const radio = getByTestId("radio");
    fireEvent.pointerDown(radio);
    for (const key of [" ", "ArrowRight", "1", "f", "i"]) {
      expect(fireEvent.keyDown(radio, { key })).toBe(true);
    }
    expect(h.onToggle).not.toHaveBeenCalled();
    expect(h.onSkip).not.toHaveBeenCalled();
    expect(h.onRank).not.toHaveBeenCalled();
    expect(h.onMode).not.toHaveBeenCalled();
    expect(h.onIntro).not.toHaveBeenCalled();
  });
});
