import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import { useUi } from "../state/ui";
import { DOUBLE_CLICK_MS, PlayerCard } from "./PlayerCard";
import { TAP_WINDOW_MS } from "./useScreenTaps";

const theme: Theme = {
  id: "t1",
  kind: "OP",
  anime: { title: "Sousou no Frieren", titleFr: "Frieren", anilistId: 1, franchise: "f", cover: "c.jpg" },
  song: { title: "Yuusha", artists: ["YOASOBI", "Ayase"] },
  sequence: 1,
  year: 2023,
  video: { url: "/v.webm", duration: 90 },
  highlight: { start: 30, source: "default" },
  thumb: "t.jpg",
  popularity: { anilist: 1, score: 1 },
  wave: 1,
};

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  useUi.setState({ mode: "clip", positions: {}, playing: false, videoError: false });
});

describe("PlayerCard", () => {
  it("shows theme info", () => {
    render(<PlayerCard theme={theme} onSkip={() => {}} />);
    expect(screen.getByRole("heading", { name: "Yuusha" })).toBeInTheDocument();
    expect(screen.getByText("Frieren")).toBeInTheDocument();
    // no secondary texts: no artist, no meta labels
    expect(screen.queryByText("YOASOBI, Ayase")).not.toBeInTheDocument();
    for (const t of ["Anime", "Année", "Séquence", "2023", "OP 1"]) expect(screen.queryByText(t)).toBeNull();
  });

  it("video error shows unavailable and skip still works", async () => {
    const onSkip = vi.fn();
    const { container } = render(<PlayerCard theme={theme} onSkip={onSkip} />);
    fireEvent.error(container.querySelector("video") as HTMLVideoElement);
    expect(await screen.findByText("Vidéo indisponible")).toBeInTheDocument();
    const skip = screen.getByRole("button", { name: "Passer" });
    expect(skip).toBeEnabled();
    await userEvent.click(skip);
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it("version group", async () => {
    render(<PlayerCard theme={theme} onSkip={() => {}} />);
    const group = screen.getByRole("group", { name: "Version" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Intro", "Extrait", "Complet"]);
    const pressed = () =>
      buttons.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
    expect(pressed()).toEqual(["Extrait"]);
    await userEvent.click(screen.getByRole("button", { name: "Intro" }));
    expect(pressed()).toEqual(["Intro"]);
    await userEvent.click(screen.getByRole("button", { name: "Complet" }));
    expect(pressed()).toEqual(["Complet"]);
  });

  it("keeps the same video element when theme changes", () => {
    const { container, rerender } = render(<PlayerCard theme={theme} onSkip={() => {}} />);
    const v = container.querySelector("video");
    rerender(<PlayerCard theme={{ ...theme, id: "t2", video: { url: "/w.webm" } }} onSkip={() => {}} />);
    expect(container.querySelector("video")).toBe(v);
  });
  it("fullscreen button puts the screen in fullscreen without toggling playback", () => {
    const request = vi.fn(() => Promise.resolve());
    HTMLElement.prototype.requestFullscreen = request;
    render(<PlayerCard theme={theme} onSkip={() => {}} />);
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const before = play.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Plein écran" }));
    expect(request).toHaveBeenCalledTimes(1);
    expect(play.mock.calls.length).toBe(before);
  });

  it("no fullscreen button in the floating card", () => {
    render(<PlayerCard theme={theme} onSkip={() => {}} floating />);
    expect(screen.queryByRole("button", { name: "Plein écran" })).toBeNull();
  });

  it("a double-click on the screen goes fullscreen without toggling playback", () => {
    vi.useFakeTimers();
    const request = vi.fn(() => Promise.resolve());
    HTMLElement.prototype.requestFullscreen = request;
    const { container } = render(<PlayerCard theme={theme} onSkip={() => {}} />);
    const screenEl = container.querySelector("video")?.parentElement as HTMLElement;
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    const before = play.mock.calls.length + pause.mock.calls.length;
    fireEvent.click(screenEl, { detail: 1 });
    fireEvent.click(screenEl, { detail: 2 });
    fireEvent.doubleClick(screenEl, { detail: 2 });
    vi.advanceTimersByTime(DOUBLE_CLICK_MS + 10);
    expect(request).toHaveBeenCalledTimes(1);
    expect(play.mock.calls.length + pause.mock.calls.length).toBe(before);
    fireEvent.click(screenEl, { detail: 1 });
    vi.advanceTimersByTime(DOUBLE_CLICK_MS + 10);
    expect(play.mock.calls.length + pause.mock.calls.length).toBe(before + 1);
    vi.useRealTimers();
  });

  describe("at the finger", () => {
    function touchSetup() {
      vi.useFakeTimers();
      const { container } = render(<PlayerCard theme={theme} onSkip={() => {}} />);
      const scr = container.querySelector("video")?.parentElement as HTMLElement;
      scr.getBoundingClientRect = () => ({
        left: 0,
        top: 0,
        width: 300,
        height: 169,
        right: 300,
        bottom: 169,
        x: 0,
        y: 0,
        toJSON() {},
      });
      const video = container.querySelector("video") as HTMLVideoElement;
      Object.defineProperty(video, "duration", { configurable: true, value: 90 });
      act(() => {
        video.dispatchEvent(new Event("loadedmetadata"));
      });
      let id = 1;
      const tapAt = (x: number) => {
        const init = { pointerType: "touch", pointerId: id++, clientX: x, clientY: 80 };
        fireEvent.pointerDown(scr, init);
        fireEvent.pointerUp(scr, init);
        // the browser's click after a touch
        fireEvent.click(scr, { detail: 1 });
      };
      const play = vi.mocked(HTMLMediaElement.prototype.play);
      const pause = vi.mocked(HTMLMediaElement.prototype.pause);
      return { container, video, tapAt, play, pause };
    }

    it("a tap shows the controls without pausing; a tap in the centre then pauses", () => {
      const { container, video, tapAt, pause } = touchSetup();
      Object.defineProperty(video, "paused", { configurable: true, value: false });
      const before = pause.mock.calls.length;
      const icons = () => container.querySelectorAll("svg").length;
      const iconsBefore = icons();
      tapAt(150);
      act(() => vi.advanceTimersByTime(DOUBLE_CLICK_MS + 50));
      expect(pause.mock.calls.length).toBe(before);
      expect(icons()).toBe(iconsBefore + 1);
      act(() => vi.advanceTimersByTime(500));
      tapAt(150);
      act(() => vi.advanceTimersByTime(DOUBLE_CLICK_MS + 50));
      expect(pause.mock.calls.length).toBe(before + 1);
      vi.useRealTimers();
    });

    it("a double tap on the right moves 5 s forward, on the left 5 s back", () => {
      const { video, tapAt, container } = touchSetup();
      expect(video.currentTime).toBe(30);
      video.currentTime = 40;
      tapAt(280);
      tapAt(280);
      expect(video.currentTime).toBe(45);
      expect(container.textContent).toContain("+5 s");
      act(() => vi.advanceTimersByTime(1000));
      tapAt(20);
      tapAt(20);
      expect(video.currentTime).toBe(40);
      expect(container.textContent).toContain("−5 s");
      act(() => vi.advanceTimersByTime(TAP_WINDOW_MS + 10));
      vi.useRealTimers();
    });
  });
});
