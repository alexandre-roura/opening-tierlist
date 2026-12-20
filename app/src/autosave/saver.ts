import type { Backup } from "../db/backup";
import type { SaveResult } from "./file";
import type { Target } from "./store";

/** `off`: no file chosen. `pending`: a change is not in the file yet. Everything past `ok` is a pause. */
export type Status =
  | { kind: "off" }
  | { kind: "pending" }
  | { kind: "ok" }
  | Exclude<SaveResult, { kind: "ok" }>;

export const isPaused = (s: Status) => s.kind !== "off" && s.kind !== "pending" && s.kind !== "ok";

/** Changes made within this time share one write. */
export const WRITE_DELAY_MS = 2000;
/** A failure is tried again: soon once (a file locked for a second), then at a slower pace, now shown. */
export const RETRY_MS = [3000, 30_000] as const;

type Deps = {
  target(): Promise<Pick<Target, "pick" | "handle" | "exportedAt"> | undefined>;
  read(): Promise<Backup>;
  save(handle: Target["handle"], next: Backup, lastSaved: string | null, force: boolean): Promise<SaveResult>;
  markSaved(pick: string, exportedAt: string): Promise<void>;
  /** Runs `fn` alone, all tabs included. */
  lock<T>(fn: () => Promise<T>): Promise<T>;
  onStatus(s: Status): void;
};

/**
 * Groups the changes and writes them one save at a time. The data is read when the write starts, never before, so a
 * change made during a save is in the next one.
 */
export function createSaver(deps: Deps) {
  let status: Status = { kind: "off" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();
  let failures = 0;

  const show = (s: Status) => {
    status = s;
    deps.onStatus(s);
  };

  async function once(force: boolean): Promise<void> {
    const result = await deps
      .lock(async () => {
        const target = await deps.target();
        if (!target) return null;
        const r = await deps.save(target.handle, await deps.read(), target.exportedAt, force);
        if (r.kind === "ok" && r.exportedAt !== target.exportedAt)
          await deps.markSaved(target.pick, r.exportedAt);
        return r;
      })
      .catch((e: unknown): SaveResult => {
        console.error(e);
        return { kind: "failed" };
      });
    failures = result?.kind === "failed" ? failures + 1 : 0;
    if (failures > 0) {
      clearTimeout(retry);
      retry = setTimeout(() => void flush(), RETRY_MS[Math.min(failures, RETRY_MS.length) - 1]);
    }
    if (!result) show({ kind: "off" });
    else if (result.kind === "ok") show({ kind: timer === undefined ? "ok" : "pending" });
    else if (failures === 1 && !isPaused(status)) show({ kind: "pending" });
    else show(result);
  }

  /** Saves now, after the save in progress if there is one. */
  function flush(force = false): Promise<void> {
    clearTimeout(timer);
    clearTimeout(retry);
    timer = undefined;
    chain = chain.then(() => once(force));
    return chain;
  }

  return {
    flush,
    /** The data changed: saved in WRITE_DELAY_MS at most, a later change does not push it back. */
    changed() {
      if (!isPaused(status)) show({ kind: "pending" });
      timer ??= setTimeout(() => void flush(), WRITE_DELAY_MS);
    },
    /** The page is about to go away: what is waiting leaves now. */
    hurry() {
      if (timer !== undefined) void flush();
    },
    /** Back on the page: the cause of a pause may be gone (file back, permission given in another tab). */
    recheck() {
      if (isPaused(status)) void flush();
    },
  };
}
