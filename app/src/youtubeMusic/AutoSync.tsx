import { useEffect, useRef } from "react";
import { getCatalog } from "../db/actions";
import { usePlacements } from "../db/hooks";
import { silentClient } from "./session";
import { getOptions } from "./store";
import { applyPlan, buildPlan } from "./sync";

/** Attente après le dernier classement : le temps d'un « Annuler », et plusieurs classements en une synchro. */
export const AUTO_SYNC_MS = 8000;

/**
 * « Après chaque classement » : la playlist suit la partie, sans fenêtre ni toast, seulement si le compte de la synchro
 * est déjà connecté (jeton encore valide, même après un rechargement). Sinon rien : « Synchroniser » rattrapera.
 */
export function AutoSync() {
  const placements = usePlacements();
  const first = useRef(true);
  const key = placements?.map((p) => `${p.themeId}:${p.tier}:${p.order}`).join("|");

  useEffect(() => {
    if (key === undefined) return;
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void (async () => {
        const options = await getOptions();
        if (!options.autoSync) return;
        const yt = silentClient(options.account);
        if (!yt) return;
        await applyPlan(yt, await buildPlan(yt, getCatalog().themes), () => true);
      })().catch(console.error);
    }, AUTO_SYNC_MS);
    return () => clearTimeout(timer);
  }, [key]);
  return null;
}
