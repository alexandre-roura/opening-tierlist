import { putReport } from "../db/reports";
import { watchFailures } from "./failures";

/**
 * AnimeThemes refuse par moments les demandes rapprochées (503, voir game/preload.ts), ce que le lecteur voit comme une
 * panne. Seul un autre fichier livré aussitôt la confirme ; plus tard, le serveur a juste rouvert la porte.
 */
const ANIMETHEMES = "https://v.animethemes.moe/";
const SOON_MS = 3000;

// Le temps de la page : une panne attend parfois l'opening suivant pour être confirmée.
const failures = watchFailures();

/**
 * Le lecteur a perdu `source`. `real` : le média a levé une erreur (pas un délai dépassé). Hors ligne ou
 * téléchargement coupé en route (`MEDIA_ERR_NETWORK`), c'est le réseau.
 */
export function sourceFailed(
  themeId: string,
  source: string,
  real: boolean,
  error?: MediaError | null,
): void {
  const network = navigator.onLine === false || error?.code === 2;
  failures.failed({ themeId, source, at: Date.now() }, real && !network);
}

/** `source` s'est chargée : la panne qu'elle confirme, s'il y en a une, est signalée sans rien montrer. */
export function sourceLoaded(source: string): void {
  const failure = failures.loaded(source);
  if (!failure || (failure.source.startsWith(ANIMETHEMES) && Date.now() - failure.at > SOON_MS)) return;
  putReport({ ...failure, type: "video", auto: true }).catch(console.error);
}
