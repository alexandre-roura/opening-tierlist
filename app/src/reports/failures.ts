/** Une source tombée en panne, en attente de preuve que c'est bien elle (et pas son serveur ou le réseau). */
export type Failure = { themeId: string; source: string; at: number };

/** Le serveur d'une source : un hôte, « youtube », ou rien pour un chemin relatif. */
function serverOf(source: string): string {
  if (source.startsWith("youtube:")) return "youtube";
  return /^https?:\/\/([^/]+)/.exec(source)?.[1] ?? "";
}

/**
 * Tri des pannes du lecteur : seule une vidéo vraiment en cause est signalée. Une panne attend que le même serveur
 * livre un autre fichier (`loaded`). Deux échecs de suite, ou un second échec du même serveur avant cette preuve :
 * c'est le serveur ou le réseau, et tout ce qui attendait est oublié.
 */
export function watchFailures() {
  /** Serveurs dont la dernière source a échoué ; null : rien à signaler pour eux. */
  const waiting = new Map<string, Failure | null>();
  let streak = 0;
  return {
    /** `real` : une vraie erreur de lecture, en ligne ; faux pour un délai dépassé ou une coupure. */
    failed(f: Failure, real: boolean): void {
      streak += 1;
      const server = serverOf(f.source);
      if (real && streak === 1 && !waiting.has(server)) {
        waiting.set(server, f);
        return;
      }
      waiting.set(server, null);
      if (streak > 1) for (const s of waiting.keys()) waiting.set(s, null);
    },
    /** Une source s'est chargée ; renvoie la panne que cela confirme. */
    loaded(source: string): Failure | null {
      streak = 0;
      const server = serverOf(source);
      const confirmed = waiting.get(server) ?? null;
      waiting.delete(server);
      return confirmed;
    },
  };
}
