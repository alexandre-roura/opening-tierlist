import { render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGlide } from "./useGlide";

// A line of 80px tiles: jsdom has no layout.
const SIZE = 80;
function Line({ ids, when }: { ids: (string | null)[]; when?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useGlide(ref, [ids], { by: "data-k", fold: "left", ...(when !== undefined && { when }) });
  return (
    <div ref={ref}>
      {ids.map((id) => (id === null ? <i key="hole" /> : <b key={id} id={id} data-k={id} />))}
    </div>
  );
}

const proto = Element.prototype as { animate?: unknown };
const before = proto.animate;
const played: [string, Keyframe[]][] = [];
beforeEach(() => {
  played.length = 0;
  proto.animate = function (this: Element, frames: Keyframe[]) {
    played.push([this.id, frames]);
    return {};
  };
  vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
    return (
      [...(this.parentElement?.children ?? [])].filter((e) => !(e as HTMLElement).inert).indexOf(this) * SIZE
    );
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(SIZE);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(SIZE);
});
afterEach(() => {
  proto.animate = before;
  vi.restoreAllMocks();
});

describe("useGlide", () => {
  it("the tiles after the hole glide, the others stay still", () => {
    const { rerender } = render(<Line ids={["a", "b", "c"]} />);
    expect(played).toEqual([]);
    rerender(<Line ids={["a", null, "b", "c"]} />);
    expect(played.map(([id, f]) => [id, f[0]?.translate])).toEqual([
      ["b", "-80px 0px"],
      ["c", "-80px 0px"],
    ]);
  });

  it("one that leaves folds away as a copy nobody can reach, and the others close up", () => {
    const { rerender, container } = render(<Line ids={["a", "b", "c"]} />);
    rerender(<Line ids={["a", "c"]} />);
    expect(played.map(([id]) => id)).toEqual(["c", ""]);
    expect(container.querySelectorAll("[data-k]")).toHaveLength(2);
    expect(container.querySelector("[aria-hidden]")).not.toBeNull();
  });

  it("follows their places without playing until `when` changes", () => {
    const { rerender } = render(<Line ids={["a", "b"]} when="1" />);
    rerender(<Line ids={["b", "a"]} when="1" />);
    expect(played).toEqual([]);
    rerender(<Line ids={["a", "b"]} when="2" />);
    expect(played).toHaveLength(2);
  });
});
