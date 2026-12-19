import { useMemo, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { mergeImported } from "../game/commands";
import { HomePage } from "../home/HomePage";
import { useUi } from "../state/ui";
import buttons from "../ui/buttons.module.css";
import { readAddress } from "./address";
import styles from "./ReceivePage.module.css";
import { ShareDialog } from "./ShareDialog";

const DAY = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/**
 * `/recevoir#…`, opened from a QR code or a link: over the home page, what it carries and « Fusionner ». Nothing is
 * written before. Leaving replaces the address, and the tier list in it goes.
 */
export function ReceivePage() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const received = useMemo(() => readAddress(hash), [hash]);
  const merging = useRef(false);
  const leave = (to = "/") => navigate(to, { replace: true });

  if ("error" in received) {
    const { error } = received;
    return (
      <>
        <HomePage />
        <ShareDialog
          open
          title={error === "version" ? "Code d'une autre version de l'app" : "Code illisible"}
          onClose={() => leave()}
        >
          <div className={styles.action}>
            {error === "version" ? (
              // The address stays: the app may only have to catch up with the one that made the code.
              <button type="button" className={buttons.primary} onClick={() => window.location.reload()}>
                Recharger
              </button>
            ) : (
              <button type="button" className={buttons.primary} onClick={() => leave()}>
                Fermer
              </button>
            )}
          </div>
        </ShareDialog>
      </>
    );
  }

  const { backup, part, parts } = received;
  const merge = async () => {
    if (merging.current) return;
    merging.current = true;
    try {
      await mergeImported(backup);
      // More codes to scan: the game waits for the last one.
      leave(part < parts ? "/" : "/partie");
    } catch (e) {
      console.error(e);
      useUi.getState().showToast("Fusion impossible", false);
      leave();
    }
  };
  return (
    <>
      <HomePage />
      <ShareDialog
        open
        title={`Tier list du ${DAY.format(new Date(backup.exportedAt))}`}
        count={parts > 1 ? `${part} sur ${parts}` : undefined}
        onClose={() => leave()}
      >
        <div className={styles.action}>
          <button type="button" className={buttons.primary} onClick={merge}>
            Fusionner
          </button>
        </div>
      </ShareDialog>
    </>
  );
}
