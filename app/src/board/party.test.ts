import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { playParty, preloadParty } from "./party";

const party = () => document.querySelector("[data-party]");
const add = () => document.body.appendChild(document.createElement("div"));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.advanceTimersByTime(400);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("without stickers, nothing is left once the night is over", () => {
  playParty(preloadParty(), add());
  expect(party()).toHaveAttribute("aria-hidden", "true");
  expect(party()?.querySelectorAll("img")).toHaveLength(0);
  vi.advanceTimersByTime(20_000);
  expect(party()).toBeNull();
  expect(document.documentElement).not.toHaveAttribute("data-night");
});

it("a press on the video keeps the night, one elsewhere ends it; a second party replaces the first", () => {
  const board = add();
  const frame = add();
  frame.dataset.frame = "";
  playParty([], board);
  playParty([], board);
  expect(document.querySelectorAll("[data-party]")).toHaveLength(1);
  frame.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  vi.advanceTimersByTime(1000);
  expect(party()).not.toBeNull();
  board.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  vi.advanceTimersByTime(1000);
  expect(party()).toBeNull();
});

it("leaving the page ends it at once", () => {
  const board = add();
  playParty([], board);
  board.remove();
  vi.advanceTimersByTime(400);
  expect(party()).toBeNull();
});
