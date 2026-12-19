import { type ReactNode, useEffect, useRef } from "react";
import styles from "../settings/ImportDialog.module.css";
import own from "./ShareDialog.module.css";

type Props = {
  open: boolean;
  title: string;
  /** After the title: « 1 sur 3 ». */
  count?: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
};

/** The surface of the import dialog, for sending and receiving: a title, a cross, then `children`. */
export function ShareDialog({ open, title, count, className = "", onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Opened by an address, not by a button: without this, the cross would show a focus ring at once.
      dialog.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click; Escape is the keyboard way (cancel)
    <dialog
      ref={ref}
      tabIndex={-1}
      className={`${styles.dialog} ${own.dialog} ${className}`}
      aria-labelledby="share-dialog-title"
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
          <div className={styles.head}>
            <h2 id="share-dialog-title" className={styles.title}>
              {title}
              {count && `, ${count}`}
            </h2>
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
          {children}
        </>
      )}
    </dialog>
  );
}
