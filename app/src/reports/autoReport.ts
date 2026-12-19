import { putReport } from "../db/reports";
import { watchFailures } from "./failures";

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
  if (failure) putReport({ ...failure, type: "video", auto: true }).catch(console.error);
}
