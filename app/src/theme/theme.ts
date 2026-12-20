import { useSyncExternalStore } from "react";
import { inkBlot } from "./ink";

export type Theme = "light" | "dark";

/** Kept on this device, out of the backups. Also read in index.html, before the first paint. */
const KEY = "theme";
/** The browser's own bars: paper, by day and by night. */
const BAR: Record<Theme, string> = { light: "#f4f3f1", dark: "#151411" };

const INK_MS = 1300;
const FADE_MS = 200;

const root = document.documentElement;
const media = (query: string) => (typeof matchMedia === "function" ? matchMedia(query) : null);
const nightOnDevice = media("(prefers-color-scheme: dark)");

const deviceTheme = (): Theme => (nightOnDevice?.matches ? "dark" : "light");

function chosenTheme(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

/** The theme chosen here is kept only while it differs from the device's: the same one means following the device. */
function keep(theme: Theme): void {
  try {
    if (theme === deviceTheme()) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Private browsing: the theme holds until the page is closed.
  }
}

const listeners = new Set<() => void>();
export const currentTheme = (): Theme => (root.dataset.theme === "dark" ? "dark" : "light");

function apply(theme: Theme): void {
  root.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR[theme]);
  for (const listener of listeners) listener();
}

/** Once at start-up: the stored theme, else the device's, followed live; and the other tabs of the app. */
export function startTheme(): void {
  const refresh = () => apply(chosenTheme() ?? deviceTheme());
  refresh();
  nightOnDevice?.addEventListener("change", refresh);
  addEventListener("storage", (e) => {
    if (e.key === KEY) refresh();
  });
}

export function useTheme(): Theme {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, currentTheme);
}

/**
 * The screen of the video in sight, if nothing covers it: lifted above the ink, it keeps playing (the picture of the
 * old page is still). One at most, the widest: two elements of the same name would cancel the transition.
 */
function liveScreen(): Element | null {
  let found: Element | null = null;
  let widest = 0;
  for (const video of document.querySelectorAll("video")) {
    const screen = video.parentElement;
    if (!screen) continue;
    const r = screen.getBoundingClientRect();
    if (r.width <= widest) continue;
    const bare = [0.1, 0.5, 0.9].every((x) =>
      [0.1, 0.5, 0.9].every((y) => {
        const top = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
        return !top || screen.contains(top);
      }),
    );
    if (!bare) continue;
    found = screen;
    widest = r.width;
  }
  return found;
}

let running: ViewTransition | null = null;

/** Changes theme: the new one spreads from `button` like ink (a short fade with reduced motion). */
export function switchTheme(button: Element): void {
  const theme: Theme = currentTheme() === "dark" ? "light" : "dark";
  keep(theme);
  if (typeof document.startViewTransition !== "function") {
    apply(theme);
    return;
  }
  running?.skipTransition();
  const calm = media("(prefers-reduced-motion: reduce)")?.matches ?? false;
  const r = button.getBoundingClientRect();
  const blot = calm
    ? null
    : inkBlot(r.left + r.width / 2, r.top + r.height / 2, innerWidth, innerHeight, (Math.random() * 1e6) | 0);

  // Colours change at once under the ink, and the video stays live above it (base.css).
  for (const old of document.querySelectorAll("[data-live-screen]")) old.removeAttribute("data-live-screen");
  liveScreen()?.setAttribute("data-live-screen", "");
  root.dataset.switching = "";
  const transition = document.startViewTransition(() => apply(theme));
  running = transition;
  let spread: Animation | undefined;
  transition.ready
    .then(() => {
      spread = root.animate(blot ? { clipPath: blot } : { opacity: [0, 1] }, {
        duration: blot ? INK_MS : FADE_MS,
        fill: "both",
        pseudoElement: "::view-transition-new(root)",
      });
    })
    // Skipped (a second click, a hidden tab): the theme is changed all the same.
    .catch(() => {});
  transition.finished.finally(() => {
    // Left in place, its last frame would cut the next switch.
    spread?.cancel();
    if (running !== transition) return;
    running = null;
    delete root.dataset.switching;
  });
}
