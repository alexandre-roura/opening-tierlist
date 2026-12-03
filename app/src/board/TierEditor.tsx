import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { addTier, moveTier, recolorTier, renameTier } from "../db/actions";
import { cleanLabel, graphemeCount, MAX_LABEL, MAX_TIERS, TIER_COLORS, type TierDef } from "../domain/tiers";
import { useUi } from "../state/ui";
import { TierColorPicker } from "./TierColorPicker";
import styles from "./TierEditor.module.css";

const report = (e: unknown) => console.error(e);

type Props = {
  tier: TierDef;
  /** Position among the tiers (0 = top) and their count: the ends disable Monter / Descendre. */
  index: number;
  count: number;
  /** Deletes this tier (the page owns the command, its toast and where the focus goes next). */
  onDelete: () => void;
  /** A request to focus the label field; `select` also selects its text (a tier just added). A new `n` asks again. */
  focus?: FocusRequest | null;
};

export type FocusRequest = { select: boolean; n: number };

/**
 * Edit mode, in place of a tier cell: label field, colour swatch, Monter / Descendre, Supprimer. The label is
 * written on blur or Enter; Escape reverts the field; an empty label goes back to the previous one.
 */
export function TierEditor({ tier, index, count, onDelete, focus = null }: Props) {
  // What the field shows while it differs from the stored label (typing, or a rename on its way).
  const [draft, setDraft] = useState<string | null>(null);
  const [stored, setStored] = useState(tier.label);
  if (stored !== tier.label) {
    setStored(tier.label);
    setDraft(null);
  }
  const field = useRef<HTMLInputElement>(null);
  const up = useRef<HTMLButtonElement>(null);
  const down = useRef<HTMLButtonElement>(null);
  const moving = useRef<"up" | "down" | null>(null);
  const lastIndex = useRef(index);

  const focusN = focus?.n;
  const select = focus?.select ?? false;
  useEffect(() => {
    if (focusN === undefined) return;
    field.current?.focus();
    if (select) field.current?.select();
  }, [focusN, select]);

  // The row moved (React may re-insert its node, which drops the focus): back on the same button, or on the
  // other one when it just became disabled at an end.
  useLayoutEffect(() => {
    if (lastIndex.current === index) return;
    lastIndex.current = index;
    const dir = moving.current;
    moving.current = null;
    if (!dir) return;
    const [same, other] = dir === "up" ? [up.current, down.current] : [down.current, up.current];
    (same && !same.disabled ? same : other)?.focus();
  }, [index]);

  const commit = () => {
    if (draft === null) return;
    const clean = cleanLabel(draft);
    if (clean === null || clean === tier.label) {
      setDraft(null);
      return;
    }
    setDraft(clean);
    renameTier(tier.id, clean).catch((e: unknown) => {
      report(e);
      setDraft(null);
    });
  };

  const move = (dir: "up" | "down") => {
    moving.current = dir;
    moveTier(tier.id, dir === "up" ? index - 1 : index + 1).catch((e: unknown) => {
      // Nothing moved: a later reorder of the other rows must not pull the focus here.
      if (moving.current === dir) moving.current = null;
      report(e);
    });
  };

  return (
    <div className={styles.root}>
      <div className={styles.line}>
        <TierColorPicker
          color={tier.color}
          label={tier.label}
          onPick={(c) => {
            recolorTier(tier.id, c).catch(report);
          }}
        />
        <input
          ref={field}
          className={styles.field}
          type="text"
          aria-label={`Nom du tier ${tier.label}`}
          value={draft ?? tier.label}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            if (graphemeCount(e.target.value) <= MAX_LABEL) setDraft(e.target.value);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            } else if (e.key === "Escape" && draft !== null && draft !== tier.label) {
              // Reverts the field only; an unchanged field lets Escape through (it leaves the edit mode).
              e.stopPropagation();
              setDraft(null);
            }
          }}
        />
      </div>
      <div className={styles.tools}>
        <button
          ref={up}
          type="button"
          className={styles.tool}
          aria-label={`Monter ${tier.label}`}
          disabled={index === 0}
          onClick={() => move("up")}
        >
          Monter
        </button>
        <button
          ref={down}
          type="button"
          className={styles.tool}
          aria-label={`Descendre ${tier.label}`}
          disabled={index >= count - 1}
          onClick={() => move("down")}
        >
          Descendre
        </button>
        <button
          type="button"
          className={styles.tool}
          aria-label={`Supprimer ${tier.label}`}
          disabled={count <= 1}
          onClick={onDelete}
        >
          Supprimer
        </button>
      </div>
    </div>
  );
}

/** « + Ajouter un tier », under the board in edit mode: « Nouveau », in the first colour no tier uses. */
export function AddTierButton({
  tiers,
  onAdded,
}: {
  tiers: readonly TierDef[];
  onAdded: (id: string) => void;
}) {
  const reason = useId();
  const full = tiers.length >= MAX_TIERS;
  const add = () => {
    const used = new Set(tiers.map((t) => t.color));
    const color = TIER_COLORS.find((c) => !used.has(c)) ?? TIER_COLORS[0];
    addTier("Nouveau", color).then(onAdded).catch(report);
  };
  return (
    <div className={styles.add}>
      <button
        type="button"
        className={`${styles.tool} ${styles.wide}`}
        disabled={full}
        aria-describedby={full ? reason : undefined}
        title={full ? `${MAX_TIERS} tiers maximum` : undefined}
        onClick={add}
      >
        <span aria-hidden="true">+ </span>Ajouter un tier
      </button>
      {full && (
        <span id={reason} className={styles.srOnly}>
          {MAX_TIERS} tiers maximum
        </span>
      )}
    </div>
  );
}

/**
 * « Modifier les tiers » / « Terminé », by the board's heading. Escape also leaves the edit mode (unless a
 * field or the palette used it first), and leaving the page does too.
 */
export function EditTiersButton() {
  const editing = useUi((s) => s.editingTiers);
  const setEditing = useUi((s) => s.setEditingTiers);
  const self = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      setEditing(false);
      self.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, setEditing]);

  useEffect(() => () => useUi.getState().setEditingTiers(false), []);

  return (
    <button ref={self} type="button" className={styles.tool} onClick={() => setEditing(!editing)}>
      {editing ? "Terminé" : "Modifier les tiers"}
    </button>
  );
}
