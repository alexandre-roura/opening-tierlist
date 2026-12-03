import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUi } from "../state/ui";
import { UndoToast } from "./UndoToast";

const undoLast = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("./commands", () => ({ undoLast }));

beforeEach(() => {
  undoLast.mockClear();
  useUi.getState().clearToast();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("UndoToast", () => {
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

  it("no Annuler button on a non-undoable toast", () => {
    render(<UndoToast />);
    act(() => useUi.getState().showToast("Annulé", false));
    expect(screen.getByRole("status")).toHaveTextContent("Annulé");
    expect(screen.queryByRole("button", { name: "Annuler" })).toBeNull();
  });
});
