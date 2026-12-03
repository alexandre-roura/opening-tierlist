import styles from "./Segmented.module.css";

type Props<T extends string | number> = {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | undefined;
  onChange(value: T): void;
};

/** A row of toggle buttons, one pressed: the choice of a setting. */
export function Segmented<T extends string | number>({ label, options, value, onChange }: Props<T>) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a row of toggle buttons, not a form; a fieldset needs a legend
    <div role="group" aria-label={label} className={styles.seg}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          className={styles.option}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
