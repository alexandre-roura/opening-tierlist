import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDLE_MS, SEEK_SHOW_MS, TAP_WINDOW_MS, useScreenTaps, WAKE_GUARD_MS, zoneOf } from "./useScreenTaps";

describe("zoneOf", () => {
  it("splits the screen in thirds", () => {
    expect(zoneOf(10, 300)).toBe("left");
    expect(zoneOf(150, 300)).toBe("center");
    expect(zoneOf(290, 300)).toBe("right");
    expect(zoneOf(5, 0)).toBe("center");
  });
});

describe("useScreenTaps", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(playing = true) {
    const toggle = vi.fn();
    const seekBy = vi.fn();
    const r = renderHook((p: { playing: boolean }) => useScreenTaps({ playing: p.playing, toggle, seekBy }), {
      initialProps: { playing },
    });
    let now = 1000;
    const tap = (zone: "left" | "center" | "right", after = 0) => {
      now += after;
      act(() => r.result.current.tap(zone, now));
    };
    const wait = (ms: number) => {
      now += ms;
      act(() => vi.advanceTimersByTime(ms));
    };
    return { r, toggle, seekBy, tap, wait };
  }

  it("a tap in the centre shows the controls, never pauses", () => {
    const { r, toggle, tap } = setup();
    tap("center");
    expect(r.result.current.shown).toBe(true);
    expect(toggle).not.toHaveBeenCalled();
  });

  it("a second tap in the centre, controls shown, pauses or plays", () => {
    const { r, toggle, tap, wait } = setup();
    tap("center");
    wait(WAKE_GUARD_MS + 10);
    tap("center");
    expect(toggle).toHaveBeenCalledOnce();
    expect(r.result.current.shown).toBe(true);
  });

  it("the button in the middle is for the finger: a mouse move shows the controls without it", () => {
    const { r, tap } = setup();
    act(() => r.result.current.show());
    expect(r.result.current.shown).toBe(true);
    expect(r.result.current.touched).toBe(false);
    tap("center");
    expect(r.result.current.touched).toBe(true);
    act(() => r.result.current.hide());
    expect(r.result.current.touched).toBe(false);
  });

  it("controls just shown are waking: visible, not yet active", () => {
    const { r, tap, wait } = setup();
    tap("center");
    expect(r.result.current.waking).toBe(true);
    wait(WAKE_GUARD_MS + 10);
    expect(r.result.current.waking).toBe(false);
  });

  it("a single tap on a side shows the controls, then hides them", () => {
    const { r, tap, wait, toggle, seekBy } = setup();
    tap("left");
    expect(r.result.current.shown).toBe(false);
    wait(TAP_WINDOW_MS + 10);
    expect(r.result.current.shown).toBe(true);
    tap("right");
    wait(TAP_WINDOW_MS + 10);
    expect(r.result.current.shown).toBe(false);
    expect(toggle).not.toHaveBeenCalled();
    expect(seekBy).not.toHaveBeenCalled();
  });

  it("a double tap on a side seeks 5 s, more taps add 5 s each", () => {
    const { r, tap, wait, seekBy, toggle } = setup();
    tap("left");
    tap("left", 150);
    expect(seekBy).toHaveBeenLastCalledWith(-5);
    expect(r.result.current.seek).toMatchObject({ side: "left", total: 5 });
    tap("left", 300);
    expect(seekBy).toHaveBeenCalledTimes(2);
    expect(r.result.current.seek).toMatchObject({ side: "left", total: 10 });
    wait(TAP_WINDOW_MS + 10);
    // the seeking taps do not count as single taps
    expect(r.result.current.shown).toBe(false);
    expect(toggle).not.toHaveBeenCalled();
    wait(SEEK_SHOW_MS);
    expect(r.result.current.seek).toBeNull();
    tap("right");
    tap("right", 100);
    expect(seekBy).toHaveBeenLastCalledWith(5);
    expect(r.result.current.seek).toMatchObject({ side: "right", total: 5 });
  });

  it("two slow taps on a side are two single taps", () => {
    const { tap, wait, seekBy } = setup();
    tap("right");
    wait(TAP_WINDOW_MS + 10);
    tap("right");
    wait(TAP_WINDOW_MS + 10);
    expect(seekBy).not.toHaveBeenCalled();
  });

  it("hides the controls after a while when playing, keeps them when paused", () => {
    const { r, tap, wait } = setup(false);
    tap("center");
    wait(IDLE_MS + 10);
    expect(r.result.current.shown).toBe(true);
    r.rerender({ playing: true });
    wait(IDLE_MS + 10);
    expect(r.result.current.shown).toBe(false);
  });
});
