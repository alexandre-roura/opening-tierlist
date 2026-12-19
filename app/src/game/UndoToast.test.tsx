import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUi } from "../state/ui";
import { DOUBLE_PRESS_MS, LONG_TOAST_MS, UndoToast } from "./UndoToast";

const undoLast = vi.hoisted(() => vi.fn(() => Promise.resolve()));
const redoWithFeedback = vi.hoisted(() => vi.fn());
vi.mock("./commands", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./commands")>()),
  undoLast,
  redoWithFeedback,
}));

beforeEach(() => {
  undoLast.mockClear();
  redoWithFeedback.mockClear();
  useUi.getState().clearToast();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("UndoToast", () => {
  it("lives inside the fullscreen element, so Annuler stays reachable in fullscreen", () => {
    const screenEl = document.createElement("div");
    document.body.append(screenEl);
    render(<UndoToast />);
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => screenEl });
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    act(() => useUi.getState().showToast("« Gurenge » en S"));
    expect(screenEl).toContainElement(screen.getByRole("button", { name: "Annuler" }));
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => null });
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(screenEl).not.toContainElement(screen.getByRole("button", { name: "Annuler" }));
    screenEl.remove();
  });

  it("click Annuler calls undo and hides", () => {
    render(<UndoToast />);
    act(() => useUi.getState().showToast("« Gurenge » en S"));
    expect(screen.getByRole("status")).toHaveTextContent("« Gurenge » en S");
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(undoLast).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).not.toHaveTextContent("Gurenge");
    expect(screen.queryByRole("button", { name: "Annuler" })).toBeNull();
  });

  it("auto hides after 3.5s", () => {
    vi.useFakeTimers();
    render(<UndoToast />);
    act(() => useUi.getState().showToast("« Gurenge » en S"));
    act(() => vi.advanceTimersByTime(3499));
    expect(screen.getByRole("status")).toHaveTextContent("Gurenge");
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("status")).not.toHaveTextContent("Gurenge");
  });

  it("a new toast restarts the 3.5s timer", () => {
    vi.useFakeTimers();
    render(<UndoToast />);
    act(() => useUi.getState().showToast("first"));
    act(() => vi.advanceTimersByTime(3000));
    act(() => useUi.getState().showToast("second"));
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole("status")).toHaveTextContent("second");
  });

  it("hovering the toast pauses the timer; leaving restarts the full 3.5s", () => {
    vi.useFakeTimers();
    render(<UndoToast />);
    act(() => useUi.getState().showToast("« Gurenge » en S"));
    const toast = screen.getByText("« Gurenge » en S").parentElement as HTMLElement;
    act(() => vi.advanceTimersByTime(3000));
    fireEvent.mouseEnter(toast);
    act(() => vi.advanceTimersByTime(10000));
    expect(screen.getByRole("status")).toHaveTextContent("Gurenge");
    fireEvent.mouseLeave(toast);
    act(() => vi.advanceTimersByTime(3499));
    expect(screen.getByRole("status")).toHaveTextContent("Gurenge");
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("status")).not.toHaveTextContent("Gurenge");
  });

  it("focus inside the toast (Annuler) pauses the timer; blur restarts it", () => {
    vi.useFakeTimers();
    render(<UndoToast />);
    act(() => useUi.getState().showToast("« Gurenge » en S"));
    const undo = screen.getByRole("button", { name: "Annuler" });
    act(() => undo.focus());
    act(() => vi.advanceTimersByTime(10000));
    expect(screen.getByRole("status")).toHaveTextContent("Gurenge");
    act(() => undo.blur());
    act(() => vi.advanceTimersByTime(3500));
    expect(screen.getByRole("status")).not.toHaveTextContent("Gurenge");
  });

  it("a new toast replacing a focused one still auto hides", () => {
    vi.useFakeTimers();
    render(<UndoToast />);
    act(() => useUi.getState().showToast("first"));
    act(() => screen.getByRole("button", { name: "Annuler" }).focus());
    act(() => useUi.getState().showToast("second"));
    act(() => vi.advanceTimersByTime(3500));
    expect(screen.getByRole("status")).not.toHaveTextContent("second");
  });

  it("no Annuler button on a non-undoable toast", () => {
    render(<UndoToast />);
    act(() => useUi.getState().showToast("Annulé", false));
    expect(screen.getByRole("status")).toHaveTextContent("Annulé");
    expect(screen.queryByRole("button", { name: "Annuler" })).toBeNull();
  });

  it("after an undo, « Rétablir » redoes; a double press on « Annuler » does not", async () => {
    render(<UndoToast />);
    act(() => useUi.getState().showToast("« Gurenge » en S"));
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    act(() => useUi.getState().showRedoToast("Annulé"));
    expect(screen.queryByRole("button", { name: "Annuler" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Rétablir" }));
    expect(redoWithFeedback).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Annulé");
    await new Promise((resolve) => setTimeout(resolve, DOUBLE_PRESS_MS));
    fireEvent.click(screen.getByRole("button", { name: "Rétablir" }));
    expect(redoWithFeedback).toHaveBeenCalledTimes(1);
    expect(undoLast).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).not.toHaveTextContent("Annulé");
  });

  it("custom action", () => {
    const onUndo = vi.fn(() => Promise.resolve());
    render(<UndoToast />);
    act(() => useUi.getState().showActionToast("Tier list effacée", onUndo, LONG_TOAST_MS));
    expect(screen.getByRole("status")).toHaveTextContent("Tier list effacée");
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(undoLast).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).not.toHaveTextContent("Tier list effacée");
  });

  it("a failed Annuler shows a plain toast, without Annuler", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<UndoToast />);
    act(() =>
      useUi
        .getState()
        .showActionToast("Tier list effacée", () => Promise.reject(new Error("x")), LONG_TOAST_MS),
    );
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await act(async () => {});
    expect(screen.getByRole("status")).toHaveTextContent("Annulation impossible");
    expect(screen.queryByRole("button", { name: "Annuler" })).toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("custom duration", () => {
    vi.useFakeTimers();
    render(<UndoToast />);
    act(() => useUi.getState().showActionToast("Tier list effacée", () => Promise.resolve(), 8000));
    act(() => vi.advanceTimersByTime(3500));
    expect(screen.getByRole("status")).toHaveTextContent("Tier list effacée");
    act(() => vi.advanceTimersByTime(4500));
    expect(screen.getByRole("status")).not.toHaveTextContent("Tier list effacée");
  });

  it("a plain toast after an action toast uses 3.5s and undoLast", () => {
    vi.useFakeTimers();
    render(<UndoToast />);
    act(() => useUi.getState().showActionToast("Tier list effacée", () => Promise.resolve(), 8000));
    act(() => useUi.getState().showToast("« Gurenge » en S"));
    act(() => vi.advanceTimersByTime(3500));
    expect(screen.getByRole("status")).not.toHaveTextContent("Gurenge");
  });

  it("a swipe sideways closes it, a short one brings it back", () => {
    render(<UndoToast />);
    act(() => useUi.getState().showToast("« Gurenge » passé"));
    const toast = () => screen.getByText("« Gurenge » passé").parentElement as HTMLElement;
    const drag = (to: number) => {
      const el = toast();
      fireEvent.pointerDown(el, { pointerId: 1, clientX: 100, clientY: 10 });
      fireEvent.pointerMove(el, { pointerId: 1, clientX: 100 + to / 2, clientY: 12 });
      fireEvent.pointerMove(el, { pointerId: 1, clientX: 100 + to, clientY: 12 });
      fireEvent.pointerUp(el, { pointerId: 1, clientX: 100 + to, clientY: 12 });
    };
    drag(30);
    expect(screen.getByRole("status")).toHaveTextContent("Gurenge");
    expect(toast().style.translate).toBe("");
    drag(-90);
    expect(screen.getByRole("status")).not.toHaveTextContent("Gurenge");
  });

  it("a swipe starting on Annuler does not close it", () => {
    render(<UndoToast />);
    act(() => useUi.getState().showToast("« Gurenge » passé"));
    const button = screen.getByRole("button", { name: "Annuler" });
    fireEvent.pointerDown(button, { pointerId: 1, clientX: 100, clientY: 10 });
    fireEvent.pointerMove(button, { pointerId: 1, clientX: 200, clientY: 10 });
    fireEvent.pointerUp(button, { pointerId: 1, clientX: 200, clientY: 10 });
    expect(screen.getByRole("status")).toHaveTextContent("Gurenge");
  });
});
