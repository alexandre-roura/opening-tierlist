import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IntroPage } from "./IntroPage";

let play: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function renderIntro() {
  const router = createMemoryRouter(
    [
      { path: "/intro", element: <IntroPage /> },
      { path: "/partie", element: <h1>Partie</h1> },
    ],
    { initialEntries: ["/intro"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const key = (k: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(window, { key: k, ...init });

describe("IntroPage", () => {
  it("arrows walk the deck", () => {
    renderIntro();
    expect(screen.getByText("Diapositive 1 sur 7")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Tier list Openings" })).toBeInTheDocument();

    key("ArrowRight");
    expect(screen.getByText("Diapositive 2 sur 7")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "1. La musicalité" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Tier list Openings" })).toBeNull();

    key("ArrowLeft");
    expect(screen.getByText("Diapositive 1 sur 7")).toBeInTheDocument();
    key("ArrowLeft");
    expect(screen.getByText("Diapositive 1 sur 7")).toBeInTheDocument();

    key("PageDown");
    expect(screen.getByText("Diapositive 2 sur 7")).toBeInTheDocument();
    key("PageUp");
    expect(screen.getByText("Diapositive 1 sur 7")).toBeInTheDocument();
  });

  it("focus starts on Suivant, Précédent disabled on the first slide", () => {
    renderIntro();
    expect(screen.getByRole("button", { name: "Suivant" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Précédent" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Diapositive 1" })).toHaveAttribute("aria-current", "true");
  });

  it("Précédent disabled while focused hands the focus to Suivant", async () => {
    const user = userEvent.setup();
    renderIntro();
    key("ArrowRight");
    const back = screen.getByRole("button", { name: "Précédent" });
    back.focus();
    await user.click(back);
    expect(back).toBeDisabled();
    expect(screen.getByRole("button", { name: "Suivant" })).toHaveFocus();
  });

  it("the last slide's button keeps the tool size (inverted), no primary button", async () => {
    const user = userEvent.setup();
    renderIntro();
    const dots = screen.getByRole("group", { name: "Diapositives" });
    await user.click(within(dots).getByRole("button", { name: "Diapositive 7" }));
    const go = screen.getByRole("button", { name: "Lancer la partie" });
    expect(go.className).toMatch(/_tool_/);
    expect(go.className).toMatch(/_go_/);
    expect(go.className).not.toMatch(/_primary_/);
  });

  it("last slide then next goes to game", async () => {
    const user = userEvent.setup();
    const router = renderIntro();
    const dots = screen.getByRole("group", { name: "Diapositives" });

    await user.click(within(dots).getByRole("button", { name: "Diapositive 7" }));
    expect(screen.getByRole("heading", { level: 2, name: "C'est parti !! 🥳🥳🤪" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Suivant" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Lancer la partie" }));
    expect(router.state.location.pathname).toBe("/partie");
  });

  it("Escape and skip go to game", async () => {
    const first = renderIntro();
    key("Escape");
    expect(first.state.location.pathname).toBe("/partie");

    document.body.innerHTML = "";
    const user = userEvent.setup();
    const second = renderIntro();
    await user.click(screen.getByRole("button", { name: "Passer l'intro" }));
    expect(second.state.location.pathname).toBe("/partie");
  });

  it("modified keys are ignored", () => {
    const router = renderIntro();
    key("ArrowRight", { ctrlKey: true });
    key("ArrowRight", { metaKey: true });
    key("ArrowRight", { altKey: true });
    key("Escape", { ctrlKey: true });
    expect(screen.getByText("Diapositive 1 sur 7")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/intro");
  });

  it("auto-repeat past the last slide goes to the game once", async () => {
    const user = userEvent.setup();
    const router = renderIntro();
    await user.click(screen.getByRole("button", { name: "Diapositive 7" }));
    let pushes = 0;
    router.subscribe((s) => {
      if (s.location.pathname === "/partie") pushes += 1;
    });

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", repeat: true }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });

    expect(router.state.location.pathname).toBe("/partie");
    expect(pushes).toBe(1);
  });

  it("a click on the stage goes to the next slide", async () => {
    const user = userEvent.setup();
    renderIntro();
    await user.click(screen.getByRole("heading", { level: 2, name: "Tier list Openings" }));
    expect(screen.getByText("Diapositive 2 sur 7")).toBeInTheDocument();
  });

  it("only the active slide loads media", async () => {
    const user = userEvent.setup();
    renderIntro();
    await user.click(screen.getByRole("button", { name: "Diapositive 3" }));
    expect(screen.getByRole("heading", { level: 2, name: "2. Les émotions" })).toBeInTheDocument();
    expect(document.querySelectorAll("img")).toHaveLength(1);
    expect(document.querySelectorAll("iframe")).toHaveLength(0);
    expect(document.querySelectorAll("video")).toHaveLength(0);
  });

  it("the leaving slide keeps its media during the hold, then drops it", () => {
    vi.useFakeTimers();
    renderIntro();
    act(() => {
      key("ArrowRight");
      key("ArrowRight");
    });
    // Slide 2 (Musicalité) is leaving: its iframe stays under the falling slide 3.
    expect(document.querySelectorAll("iframe")).toHaveLength(1);
    expect(document.querySelectorAll("img")).toHaveLength(1);
    act(() => vi.advanceTimersByTime(700));
    expect(document.querySelectorAll("iframe")).toHaveLength(0);
    expect(document.querySelectorAll("img")).toHaveLength(1);
  });

  it("the video plays when its slide becomes visible", async () => {
    const user = userEvent.setup();
    renderIntro();
    await user.click(screen.getByRole("button", { name: "Diapositive 5" }));
    expect(screen.getByRole("heading", { level: 2, name: "4. Le visuel" })).toBeInTheDocument();
    const video = document.querySelector("video");
    expect(video).not.toBeNull();
    expect(play.mock.contexts).toContain(video);
  });

  it("slideshow opts out of the global reduced-motion reset", () => {
    renderIntro();
    expect(document.querySelector("[data-own-motion]")).not.toBeNull();
    expect(document.title).toBe("Intro · Openings");
  });
});
