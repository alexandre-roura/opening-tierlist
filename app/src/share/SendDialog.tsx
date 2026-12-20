import { generate } from "lean-qr";
import { toSvgPath } from "lean-qr/extras/svg";
import { type CSSProperties, useEffect, useMemo, useState } from "react";
import buttons from "../ui/buttons.module.css";
import { Check } from "../ui/Check";
import type { Sending } from "./address";
import styles from "./SendDialog.module.css";
import { ShareDialog } from "./ShareDialog";

/** White modules around the code, without which cameras do not find it. */
const MARGIN = 4;
const COPIED_MS = 2000;

/** Null: too much for the biggest QR code (dozens of deleted tiers); the link remains. */
function drawingOf(text: string): { path: string; size: number } | null {
  try {
    const code = generate(text);
    return { path: toSvgPath(code), size: code.size + 2 * MARGIN };
  } catch {
    return null;
  }
}

function QrCode({ text, label }: { text: string; label: string }) {
  const drawing = useMemo(() => drawingOf(text), [text]);
  if (!drawing) return null;
  const { path, size } = drawing;
  return (
    <svg
      role="img"
      aria-label={label}
      className={styles.code}
      style={{ "--modules": size } as CSSProperties}
      viewBox={`${-MARGIN} ${-MARGIN} ${size} ${size}`}
    >
      <rect x={-MARGIN} y={-MARGIN} width={size} height={size} className={styles.light} />
      <path d={path} className={styles.dark} />
    </svg>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () => {
    navigator.clipboard.writeText(text).then(() => setCopied(true), console.error);
  };
  return (
    <button type="button" className={buttons.tool} onClick={copy}>
      {copied && <Check />}
      <span aria-live="polite">{copied ? "Lien copié" : "Copier le lien"}</span>
    </button>
  );
}

/** The tier list as QR codes for another device's camera, or as one link. Open while there is something to send. */
export function SendDialog({ sending, onClose }: { sending: Sending | null; onClose: () => void }) {
  return (
    <ShareDialog
      open={sending !== null}
      title="Envoyer vers un autre appareil"
      className={styles.dialog}
      onClose={onClose}
    >
      {sending && <Content {...sending} />}
    </ShareDialog>
  );
}

function Content({ codes, link }: Sending) {
  const [index, setIndex] = useState(0);
  const count = `${index + 1} sur ${codes.length}`;
  const share = () => {
    // Refused or dismissed: nothing to say.
    navigator.share({ url: link }).catch(() => undefined);
  };
  return (
    <div className={styles.body}>
      <QrCode text={codes[index] as string} label={codes.length > 1 ? `QR code ${count}` : "QR code"} />
      {codes.length > 1 && (
        <div className={styles.pager}>
          <button
            type="button"
            className={buttons.tool}
            disabled={index === 0}
            onClick={() => setIndex(index - 1)}
          >
            Précédent
          </button>
          <span aria-live="polite">{count}</span>
          <button
            type="button"
            className={buttons.tool}
            disabled={index === codes.length - 1}
            onClick={() => setIndex(index + 1)}
          >
            Suivant
          </button>
        </div>
      )}
      <div className={styles.actions}>
        {/* Neither exists on a plain http address. */}
        {navigator.clipboard && <CopyButton text={link} />}
        {"share" in navigator && (
          <button type="button" className={buttons.tool} onClick={share}>
            Partager
          </button>
        )}
      </div>
    </div>
  );
}
