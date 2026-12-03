import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import { useUi } from "../state/ui";
import { PlayerCard } from "./PlayerCard";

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
  useUi.setState({ mode: "clip", clipPos: null, playing: false, videoError: false });
});

describe("PlayerCard", () => {
  it("shows theme info", () => {
    render(<PlayerCard theme={theme} onSkip={() => {}} />);
    expect(screen.getByRole("heading", { name: "Yuusha" })).toBeInTheDocument();
    expect(screen.getByText("YOASOBI, Ayase")).toBeInTheDocument();
    expect(screen.getByText("Frieren")).toBeInTheDocument();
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

  it("toggle label", async () => {
    render(<PlayerCard theme={theme} onSkip={() => {}} />);
    const btn = screen.getByRole("button", { name: "Extrait" });
    expect(btn).not.toHaveAttribute("aria-pressed");
    await userEvent.click(btn);
    expect(screen.getByRole("button", { name: "Complet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Extrait" })).toBeNull();
  });

  it("keeps the same video element when theme changes", () => {
    const { container, rerender } = render(<PlayerCard theme={theme} onSkip={() => {}} />);
    const v = container.querySelector("video");
    rerender(<PlayerCard theme={{ ...theme, id: "t2", video: { url: "/w.webm" } }} onSkip={() => {}} />);
    expect(container.querySelector("video")).toBe(v);
  });
});
