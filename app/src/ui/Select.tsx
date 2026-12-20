import { useId } from "react";
import styles from "./Select.module.css";

type Props<T extends string> = {
  label: string;
  /** Where the label is: above the box, inside it before the value, or only for screen readers. */
  labelled?: "above" | "inside" | "hidden";
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string | undefined;
};

/**
 * A choice in a list: the browser's <select> (its keys, its accessibility), drawn like the app's menus. Where the list
 * cannot be styled (`base-select`), only the closed box is ours.
 */
export function Select<T extends string>({
  label,
  labelled = "above",
  options,
  value,
  onChange,
  className = "",
}: Props<T>) {
  const id = useId();
  const name = (
    <label className={styles.label} htmlFor={id}>
      {label}
    </label>
  );
  return (
    <div className={`${styles.field} ${className}`}>
      {labelled === "above" && name}
      <div className={styles.box} data-inside={labelled === "inside" || undefined}>
        {labelled === "inside" && name}
        <select
          id={id}
          className={styles.select}
          aria-label={labelled === "hidden" ? label : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </div>
    </div>
  );
}
