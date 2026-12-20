import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { playParty, preloadParty } from "./party";

const party = () => document.querySelector("[data-party]");

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("stays out of the way, without the stickers that did not load, and clears by itself", () => {
  playParty(preloadParty());
  expect(party()).toHaveAttribute("aria-hidden", "true");
  expect(party()?.querySelectorAll("img")).toHaveLength(0);
  vi.advanceTimersByTime(10_000);
  expect(party()).toBeNull();
});

it("a key ends it, and a second one replaces the first", () => {
  playParty([]);
  playParty([]);
  expect(document.querySelectorAll("[data-party]")).toHaveLength(1);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
  vi.advanceTimersByTime(400);
  expect(party()).toBeNull();
});
