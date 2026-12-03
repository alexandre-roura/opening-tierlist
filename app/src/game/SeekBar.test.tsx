import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SeekBar } from "./SeekBar";

describe("SeekBar", () => {
  it("arrow keys move by 5s", () => {
    const onSeek = vi.fn();
    render(<SeekBar range={[10, 35]} time={20} onSeek={onSeek} />);
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
    expect(onSeek).toHaveBeenCalledWith(0.6);
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowLeft" });
    expect(onSeek).toHaveBeenLastCalledWith(0.2);
  });

  it("click seeks to fraction", () => {
    const onSeek = vi.fn();
    render(<SeekBar range={[10, 35]} time={10} onSeek={onSeek} />);
    const slider = screen.getByRole("slider");
    slider.getBoundingClientRect = () => ({
      left: 100,
      width: 200,
      right: 300,
      top: 0,
      bottom: 20,
      height: 20,
      x: 100,
      y: 0,
      toJSON: () => ({}),
    });
    slider.setPointerCapture = vi.fn();
    fireEvent.pointerDown(slider, { clientX: 200, pointerId: 1 });
    expect(onSeek).toHaveBeenCalledWith(0.5);
  });

  it("shows no visible time, the slider announces it", () => {
    const { container } = render(<SeekBar range={[10, 35]} time={24} onSeek={() => {}} />);
    expect(screen.queryByText("0:14")).not.toBeInTheDocument();
    expect(screen.queryByText("0:25")).not.toBeInTheDocument();
    expect(container).toHaveTextContent("");
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuetext", "0:14 sur 0:25");
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "14");
  });
});
