import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SoundClip } from "./SoundClip";

const clip = { src: "/clip.mp4", label: "Un extrait" };
const sound = { volume: 0.4, muted: false };
const video = () => document.querySelector("video") as HTMLVideoElement;

let play: ReturnType<typeof vi.spyOn>;
let pause: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("SoundClip", () => {
  it("plays with the game's volume only while its slide is on", () => {
    const { rerender } = render(<SoundClip clip={clip} on={false} sound={sound} />);
    expect(play).not.toHaveBeenCalled();
    rerender(<SoundClip clip={clip} on sound={sound} />);
    expect(play).toHaveBeenCalledTimes(1);
    expect(video().muted).toBe(false);
    expect(video().volume).toBe(0.4);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<SoundClip clip={clip} on={false} sound={sound} />);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it("muted in the game: muted here, and « Rétablir le son » gives it back without leaving the slide", () => {
    const next = vi.fn();
    render(
      // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: stands for the stage
      <div onClick={next}>
        <SoundClip clip={clip} on sound={{ ...sound, muted: true }} />
      </div>,
    );
    expect(video().muted).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Rétablir le son" }));
    expect(video().muted).toBe(false);
    expect(next).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "m" });
    expect(video().muted).toBe(true);
  });

  it("the browser refuses the sound: it plays muted, with the button", async () => {
    play.mockRejectedValueOnce(new DOMException("no", "NotAllowedError"));
    render(<SoundClip clip={clip} on sound={sound} />);
    expect(await screen.findByRole("button", { name: "Rétablir le son" })).toBeInTheDocument();
    await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
    expect(video().muted).toBe(true);
  });

  it("an error leaves the empty frame", () => {
    render(<SoundClip clip={clip} on sound={sound} />);
    fireEvent.error(video());
    expect(video()).toBeNull();
    expect(screen.getByRole("img", { name: clip.label })).toBeInTheDocument();
  });
});
