import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePulse } from "./motion";

function Probe({ id, on }: { id: string; on: boolean | undefined }) {
  return <button ref={usePulse<HTMLButtonElement>(id, on)} type="button" />;
}

const proto = Element.prototype as { animate?: unknown };
const before = proto.animate;
const run = vi.fn();
beforeEach(() => {
  run.mockClear();
  proto.animate = run;
});
afterEach(() => {
  proto.animate = before;
  vi.unstubAllGlobals();
});

describe("usePulse", () => {
  it("beats when the mark is put, not when it is taken off", () => {
    const { rerender } = render(<Probe id="a" on={false} />);
    rerender(<Probe id="a" on />);
    expect(run).toHaveBeenCalledTimes(1);
    rerender(<Probe id="a" on={false} />);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("stays still for an opening that arrives marked, even read late", () => {
    const { rerender } = render(<Probe id="a" on={undefined} />);
    rerender(<Probe id="a" on />);
    rerender(<Probe id="b" on={undefined} />);
    rerender(<Probe id="b" on />);
    rerender(<Probe id="c" on={false} />);
    rerender(<Probe id="d" on />);
    expect(run).not.toHaveBeenCalled();
  });

  it("stays still when less motion is asked for", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { rerender } = render(<Probe id="a" on={false} />);
    rerender(<Probe id="a" on />);
    expect(run).not.toHaveBeenCalled();
  });
});
