import { useLiveQuery } from "dexie-react-hooks";
import { type ReactNode, useState } from "react";
import { getCatalog } from "../db/actions";
import { db } from "../db/db";
import { useTiers } from "../db/hooks";
import { useUi } from "../state/ui";
import buttons from "../ui/buttons.module.css";
import { isQuota, YouTubeError, youtubeClient } from "./api";
import { AuthError, dropToken, getToken } from "./auth";
import { TOP_TIERS } from "./plan";
import { PLAYLIST_KEY, playlistUrl, type SyncResult, syncPlaylist } from "./sync";

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

export function resultText(r: SyncResult): string {
  const changes = [r.added && plural(r.added, "ajouté"), r.removed && plural(r.removed, "retiré")].filter(
    Boolean,
  );
  const head = changes.length ? `Playlist à jour : ${changes.join(", ")}` : "Playlist déjà à jour";
  return r.missing ? `${head} (${plural(r.missing, "opening")} sans vidéo YouTube)` : head;
}

export function errorText(e: unknown): string {
  if (e instanceof AuthError) return "Connexion Google annulée";
  if (isQuota(e)) return "Quota YouTube du jour atteint, reprendre demain";
  if (e instanceof YouTubeError && e.status === 401) return "Connexion Google expirée, recommencer";
  return "Échec de la synchronisation";
}

/** Row of the settings: « Synchroniser » fills the YouTube Music playlist with the openings of the top tiers; « Ouvrir » opens it. */
export function useYouTubeMusic(actsClass?: string): { label: string; control: ReactNode } {
  const tiers = useTiers();
  const playlist = useLiveQuery(async () => (await db.settings.get(PLAYLIST_KEY))?.value);
  const [busy, setBusy] = useState(false);
  const top = tiers?.slice(0, TOP_TIERS).map((t) => t.label);

  const sync = async () => {
    setBusy(true);
    try {
      const yt = youtubeClient(await getToken());
      useUi.getState().showToast(resultText(await syncPlaylist(yt, getCatalog().themes)), false);
    } catch (e) {
      console.error(e);
      if (e instanceof YouTubeError && e.status === 401) dropToken();
      useUi.getState().showToast(errorText(e), false);
    } finally {
      setBusy(false);
    }
  };

  return {
    label: `Playlist ${top?.join(" et ") ?? ""}`.trim(),
    control: (
      <div className={actsClass}>
        <button type="button" className={buttons.tool} disabled={busy} onClick={() => void sync()}>
          {busy ? "Synchronisation…" : "Synchroniser"}
        </button>
        {typeof playlist === "string" && playlist && (
          <a className={buttons.tool} href={playlistUrl(playlist)} target="_blank" rel="noreferrer">
            Ouvrir
          </a>
        )}
      </div>
    ),
  };
}
