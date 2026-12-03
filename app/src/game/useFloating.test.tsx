import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFloating } from "./useFloating";

// Observers by kind: "line" (rootMargin -40 % top) and "edge" (the window, thresholds 0 and 1).
let observers: { kind: "line" | "edge"; cb: () => void }[] = [];
let rect = { top: 50, bottom: 350 };
const VH = 1000;

beforeEach(() => {
  observers = [];
  rect = { top: 50, bottom: 350 };
  vi.stubGlobal("innerHeight", VH);
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: () => void, opts: IntersectionObserverInit) {
        observers.push({ kind: opts.rootMargin ? "line" : "edge", cb });
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Moves the slot to `top..bottom` and fires only the observer whose edge that crossing concerns. */
function scrollTo(top: number, bottom: number, kind: "line" | "edge") {
  rect = { top, bottom };
  act(() => {
    for (const o of observers.filter((x) => x.kind === kind)) o.cb();
  });
}

function Harness({ enabled = true, frozen = false }: { enabled?: boolean; frozen?: boolean }) {
  const slot = useRef<HTMLDivElement>(null);
  const floating = useFloating(slot, frozen, enabled);
  return (
    <div ref={slot} data-testid="slot" data-floating={floating ? "yes" : "no"}>
      {enabled && <div>card</div>}
    </div>
  );
}

function setup(ui = <Harness />) {
  const utils = render(ui);
  const slot = utils.container.querySelector("[data-testid=slot]") as HTMLElement;
  vi.spyOn(slot, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, rect.top, 900, rect.bottom - rect.top),
  );
  vi.spyOn(slot, "offsetHeight", "get").mockReturnValue(300);
  return { ...utils, slot };
}

describe("useFloating", () => {
  it("a short slot: stays put while whole on screen above the 40 % line, floats once its top leaves", () => {
    const { slot } = setup();
    // 1000px window: the 300px slot at 50..350 is already above the line (400px) but fully visible.
    scrollTo(50, 350, "line");
    expect(slot.dataset.floating).toBe("no");
    // Its top crosses the window top: only the window-edge observer fires.
    scrollTo(-1, 299, "edge");
    expect(slot.dataset.floating).toBe("yes");
    expect(slot.style.getPropertyValue("--slot-h")).toBe("300px");

    scrollTo(10, 310, "edge");
    expect(slot.dataset.floating).toBe("no");
    expect(slot.style.getPropertyValue("--slot-h")).toBe("");
  });

  it("a tall slot floats when its bottom crosses the 40 % line", () => {
    const { slot } = setup();
    scrollTo(-300, 401, "line");
    expect(slot.dataset.floating).toBe("no");
    scrollTo(-302, 399, "line");
    expect(slot.dataset.floating).toBe("yes");
  });

  it("does not float when the slot is below the observed area", () => {
    const { slot } = setup();
    scrollTo(1200, 1500, "line");
    expect(slot.dataset.floating).toBe("no");
  });

  it("keeps the slot height while scrolled down with no card, so a card coming back does not collapse it", () => {
    const { slot, rerender } = setup();
    scrollTo(-500, -200, "line");
    expect(slot.dataset.floating).toBe("yes");

    rerender(<Harness enabled={false} />);
    expect(slot.dataset.floating).toBe("no");
    expect(slot.style.getPropertyValue("--slot-h")).toBe("300px");
    rerender(<Harness enabled />);
    expect(slot.dataset.floating).toBe("yes");
    expect(slot.style.getPropertyValue("--slot-h")).toBe("300px");
  });
});
