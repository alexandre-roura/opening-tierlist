import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { MediaFrame } from "../content/MediaFrame";
import { type Media, POPUP_MEDIA } from "../content/media";
import styles from "./StartDialog.module.css";

type Props = { open: boolean; onClose: () => void };

/**
 * « Avez-vous déjà joué avant ? »: a native modal dialog with two image choices. Its content is
 * rendered only while open, so the GIFs load on demand. Closing (Fermer, Escape, backdrop) goes
 * through `onClose`; the browser gives focus back to the button that opened it.
 */
export function StartDialog({ open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click; Escape is the keyboard way (cancel)
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="start-dialog-title"
      data-own-motion=""
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && (
        <>
          <div className={styles.bar}>
            <button type="button" className={styles.close} aria-label="Fermer" onClick={onClose}>
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M2 2l10 10M12 2L2 12" />
              </svg>
            </button>
          </div>
          <div className={styles.body}>
            <h2 id="start-dialog-title" className={styles.title}>
              Avez-vous déjà joué avant ?
            </h2>
            <div className={styles.choices}>
              <Choice
                media={POPUP_MEDIA.never}
                label="Je n'ai jamais joué"
                onClick={() => navigate("/intro")}
              />
              <Choice
                media={POPUP_MEDIA.already}
                label="J'ai déjà joué à ce jeu avant"
                onClick={() => navigate("/partie")}
              />
            </div>
          </div>
        </>
      )}
    </dialog>
  );
}

function Choice({ media, label, onClick }: { media: Media; label: string; onClick: () => void }) {
  // The media is decorative here: the button's accessible name is its caption.
  return (
    <button type="button" className={styles.choice} onClick={onClick}>
      <span className={styles.media} aria-hidden="true">
        <MediaFrame media={media} active className={styles.frame} />
      </span>
      <span className={styles.caption}>{label}</span>
    </button>
  );
}
