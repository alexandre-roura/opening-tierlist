/**
 * Ordering a tier by duels: a binary insertion. The openings are placed one after the other among those already
 * `sorted`; each duel opposes the one being placed (`current`) to the middle of the places it may still take.
 * Plain data (JSON): it is stored as is, and picked up where it was left.
 */

/** The opening being placed: it goes somewhere in `sorted`, between the indexes `lo` and `hi`. */
export type Placing = { id: string; lo: number; hi: number };
export type DuelState = {
  /** The tier's openings, in the order they were last seen (or written) there. */
  ids: string[];
  /** The openings already in order, best first. */
  sorted: string[];
  current: Placing | null;
  /** `current` before each choice, for `undoChoice`. */
  past: Placing[];
};

/** Goes on to the next opening to place, if any. */
function advance(state: DuelState): DuelState {
  const sorted = [...state.sorted];
  let { current } = state;
  for (;;) {
    if (current && current.lo < current.hi) return { ...state, sorted, current };
    if (current) sorted.splice(current.lo, 0, current.id);
    const id = state.ids.find((x) => !sorted.includes(x));
    if (id === undefined) return { ...state, sorted, current: null };
    current = { id, lo: 0, hi: sorted.length };
  }
}

export function startDuel(ids: readonly string[]): DuelState {
  return advance({ ids: [...ids], sorted: [], current: null, past: [] });
}

const middle = (p: Placing) => Math.floor((p.lo + p.hi) / 2);

/**
 * The two openings to oppose, or null once the tier is in order. The one being placed stays on the same side until
 * it has its place.
 */
export function duelOf(state: DuelState): { left: string; right: string } | null {
  const { current, sorted } = state;
  const other = current && sorted[middle(current)];
  if (!current || !other) return null;
  return sorted.length % 2 === 1 ? { left: other, right: current.id } : { left: current.id, right: other };
}

/** The state after `winner` won the duel on screen; unchanged for any other opening. */
export function choose(state: DuelState, winner: string): DuelState {
  const { current } = state;
  const duel = duelOf(state);
  if (!current || !duel || (winner !== duel.left && winner !== duel.right)) return state;
  const mid = middle(current);
  const next = winner === current.id ? { ...current, hi: mid } : { ...current, lo: mid + 1 };
  return advance({ ...state, current: next, past: [...state.past, current] });
}

/** Takes the last choice back; unchanged when there is none. */
export function undoChoice(state: DuelState): DuelState {
  const last = state.past.at(-1);
  if (!last) return state;
  return {
    ...state,
    sorted: state.sorted.filter((id) => id !== last.id),
    current: last,
    past: state.past.slice(0, -1),
  };
}

/**
 * The tier's order as known so far: it respects every choice made, and an opening not compared yet keeps its place.
 */
export function orderOf({ ids, sorted, current }: DuelState): string[] {
  const known = [...sorted];
  if (current) {
    const placed = new Set(sorted);
    const natural = ids.slice(0, ids.indexOf(current.id)).filter((id) => placed.has(id)).length;
    known.splice(Math.min(current.hi, Math.max(current.lo, natural)), 0, current.id);
  }
  const compared = new Set(known);
  let next = 0;
  return ids.map((id) => (compared.has(id) ? (known[next++] as string) : id));
}

/** The state once its order is written in the tier. */
export const settle = (state: DuelState): DuelState => ({ ...state, ids: orderOf(state) });

/** Duels needed, at most, to place an opening among `n` others. */
const duelsFor = (n: number) => 32 - Math.clz32(n);

/** Duels done and duels in all, counted at their maximum: `total` never moves, `done` only goes up. */
export function progress({ ids, sorted, current }: DuelState): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (let n = 1; n < ids.length; n++) {
    total += duelsFor(n);
    if (n < sorted.length) done += duelsFor(n);
  }
  if (current) done += duelsFor(sorted.length) - duelsFor(current.hi - current.lo);
  return { done, total };
}

/** The openings of `after` (a subset of `before`, reordered) that did not move: a longest increasing run. */
function unmoved(before: readonly string[], after: readonly string[]): Set<string> {
  const at = after.map((id) => before.indexOf(id));
  const length: number[] = [];
  const from: number[] = [];
  let best = -1;
  for (let i = 0; i < at.length; i++) {
    length[i] = 1;
    from[i] = -1;
    for (let j = 0; j < i; j++) {
      if ((at[j] as number) < (at[i] as number) && (length[j] as number) >= (length[i] as number)) {
        length[i] = (length[j] as number) + 1;
        from[i] = j;
      }
    }
    if (best === -1 || (length[i] as number) > (length[best] as number)) best = i;
  }
  const kept = new Set<string>();
  for (let i = best; i >= 0; i = from[i] as number) kept.add(after[i] as string);
  return kept;
}

/**
 * The state for the tier as it is now (`ids`): openings may have been added, removed or moved by hand since. What is
 * known of the others stays; those added or moved keep their place until their own duels. Any change drops `past`.
 */
export function reconcile(state: DuelState, ids: readonly string[]): DuelState {
  if (ids.length === state.ids.length && ids.every((id, i) => id === state.ids[i])) return state;
  const known = new Set(state.ids);
  const kept = unmoved(
    state.ids,
    ids.filter((id) => known.has(id)),
  );
  const keptIn = (list: string[]) => list.filter((id) => kept.has(id));
  const { sorted, current } = state;
  return advance({
    ids: [...ids],
    sorted: keptIn(sorted),
    current:
      current && kept.has(current.id)
        ? {
            id: current.id,
            lo: keptIn(sorted.slice(0, current.lo)).length,
            hi: keptIn(sorted.slice(0, current.hi)).length,
          }
        : null,
    past: [],
  });
}

/** The same state with the openings' current ids (the catalogue's aliases); two ids now equal become one. */
export function renameIds(state: DuelState, resolve: (id: string) => string): DuelState {
  if (state.ids.every((id) => resolve(id) === id)) return state;
  const all = (list: string[]) => [...new Set(list.map(resolve))];
  const ids = all(state.ids);
  if (ids.length < state.ids.length) return reconcile({ ...state, past: [] }, ids);
  const placing = (p: Placing) => ({ ...p, id: resolve(p.id) });
  return {
    ids,
    sorted: all(state.sorted),
    current: state.current && placing(state.current),
    past: state.past.map(placing),
  };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null;
const isIds = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((id) => typeof id === "string") && new Set(v).size === v.length;

/** Whether `v` (a backup's) is a state the duel can resume from. */
export function isDuelState(v: unknown): v is DuelState {
  if (!isObj(v) || !isIds(v.ids) || !isIds(v.sorted) || !Array.isArray(v.past)) return false;
  const ids = new Set(v.ids);
  const { sorted, current } = v;
  const isPlacing = (p: unknown, max: number) =>
    isObj(p) &&
    typeof p.id === "string" &&
    ids.has(p.id) &&
    Number.isInteger(p.lo) &&
    Number.isInteger(p.hi) &&
    0 <= (p.lo as number) &&
    (p.lo as number) < (p.hi as number) &&
    (p.hi as number) <= max;
  if (!sorted.every((id) => ids.has(id)) || !v.past.every((p) => isPlacing(p, ids.size))) return false;
  if (current === null) return sorted.length === ids.size;
  return isPlacing(current, sorted.length) && !sorted.includes((current as Placing).id);
}
