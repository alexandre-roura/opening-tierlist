import { useCallback, useEffect, useRef, useState } from "react";
import { volumeAdjustable } from "../player/media";
import { type Sound, soundAt } from "../player/sound";
import { saveSetting, saveSettingNow } from "../settings/settings";

/** Quiet time after the last change before it is written (a slider drag makes one write, not forty). */
export const SAVE_DELAY_MS = 300;

/**
 * The sound the user chose, starting from the stored one, and its late write. Only the user's own gestures go through
 * `setVolume` and `toggleMute`: fades and mutes forced on the player never reach the database.
 */
export function useSound(initial: Sound) {
  // iOS has no volume slider here: a mute restored from another device could not be lifted.
  const [sound, setSound] = useState<Sound>(() =>
    volumeAdjustable() ? initial : { ...initial, muted: false },
  );
  // Read by the player outside of renders.
  const chosen = useRef(sound);
  const settledVolume = useRef(sound.volume);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(() => {
    if (timer.current === undefined) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    settledVolume.current = chosen.current.volume;
    saveSetting("sound", chosen.current).catch(console.error);
  }, []);

  const choose = useCallback(
    (next: Sound) => {
      chosen.current = next;
      setSound(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY_MS);
      return next;
    },
    [flush],
  );

  const setVolume = useCallback((level: number) => choose(soundAt(level, settledVolume.current)), [choose]);
  const toggleMute = useCallback(() => choose({ ...chosen.current, muted: !chosen.current.muted }), [choose]);

  // Leaving at once (another page, a reload, the tab closed or hidden) writes what is still waiting.
  useEffect(() => {
    const leave = () => {
      if (timer.current !== undefined) saveSettingNow("sound", chosen.current);
      // Again through Dexie: the page may live on (hidden, or kept for « Précédent ») with its live queries.
      flush();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") leave();
    };
    addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [flush]);

  return { sound, chosen, setVolume, toggleMute };
}
