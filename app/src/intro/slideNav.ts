export type NavAction = "next" | "prev" | { to: number };

/** Next index, bounded to the deck; `next` on the last slide is `"done"` (go to the game). */
export function slideNav(index: number, action: NavAction, count: number): number | "done" {
  const last = count - 1;
  if (action === "next") return index >= last ? "done" : index + 1;
  if (action === "prev") return Math.max(0, index - 1);
  return Math.min(last, Math.max(0, action.to));
}
