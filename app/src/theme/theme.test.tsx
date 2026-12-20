import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let night: { matches: boolean; change?: () => void };

/** The module reads the device's setting when it loads: a fresh copy for each test. */
async function load() {
  vi.resetModules();
  const theme = await import("./theme");
  const { ThemeButton } = await import("./ThemeButton");
  return { ...theme, ThemeButton };
}

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.head.innerHTML = '<meta name="theme-color" content="" />';
  night = { matches: false };
  vi.stubGlobal("matchMedia", (query: string) =>
    query.includes("color-scheme")
      ? {
          get matches() {
            return night.matches;
          },
          addEventListener: (_: string, f: () => void) => {
            night.change = f;
          },
        }
      : { matches: false, addEventListener() {} },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("theme", () => {
  it("follows the device until a choice is made", async () => {
    const { startTheme, currentTheme } = await load();
    startTheme();
    expect(currentTheme()).toBe("light");
    night.matches = true;
    night.change?.();
    expect(currentTheme()).toBe("dark");
    expect(document.querySelector("meta")).toHaveAttribute("content", "#151411");
  });

  it("keeps the choice made here, over the device's", async () => {
    localStorage.setItem("theme", "dark");
    const { startTheme, currentTheme } = await load();
    startTheme();
    night.change?.();
    expect(currentTheme()).toBe("dark");
  });

  it("the button changes theme; back to the device's, nothing is kept", async () => {
    const { startTheme, currentTheme, ThemeButton } = await load();
    startTheme();
    render(<ThemeButton />);
    const button = screen.getByRole("button", { name: "Thème sombre" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    act(() => button.click());
    expect(currentTheme()).toBe("dark");
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem("theme")).toBe("dark");
    act(() => button.click());
    expect(currentTheme()).toBe("light");
    expect(localStorage.getItem("theme")).toBeNull();
  });
});
