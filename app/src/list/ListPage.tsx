import { useLiveQuery } from "dexie-react-hooks";
import { type CSSProperties, useMemo, useState } from "react";
import { getCatalog } from "../db/actions";
import { db } from "../db/db";
import { usePlacements, useTiers } from "../db/hooks";
import { usePageTitle } from "../ui/usePageTitle";
import { DEFAULT_FILTERS, type Filters, filterThemes, rowsFor, type Status, tierCounts } from "./filter";
import styles from "./ListPage.module.css";

const STATUS: Record<Status, string> = { ranked: "Classé", todo: "À classer", skipped: "Passé" };
const PLAYERS = ["Alex", "Ami"];

export function ListPage() {
  usePageTitle("Liste");
  const { themes } = getCatalog();
  const placements = usePlacements();
  const tiers = useTiers();
  const skipped = useLiveQuery(() => db.skipped.toArray());
  const [f, setF] = useState<Filters>(DEFAULT_FILTERS);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((cur) => ({ ...cur, [k]: v }));

  const rows = useMemo(() => rowsFor(themes, placements ?? [], skipped ?? []), [themes, placements, skipped]);
  const tierIds = useMemo(() => (tiers ?? []).map((t) => t.id), [tiers]);
  const shown = useMemo(() => filterThemes(rows, f, tierIds), [rows, f, tierIds]);
  const counts = tierCounts(rows);
  const tierById = new Map((tiers ?? []).map((t) => [t.id, t]));
  const ranked = rows.filter((r) => r.status === "ranked").length;
  const waves = [...new Set(themes.map((t) => t.wave))].sort((a, b) => a - b);
  const decades = [...new Set(themes.map((t) => Math.floor(t.year / 10) * 10))].sort((a, b) => a - b);

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Liste</h1>

      <div className={styles.progress} role="group" aria-label="Progression">
        <button
          type="button"
          className={styles.chip}
          aria-pressed={f.status === "ranked" && f.tier === "all"}
          onClick={() =>
            setF((c) => ({ ...c, status: c.status === "ranked" ? "all" : "ranked", tier: "all" }))
          }
        >
          Classés <b>{ranked}</b>/{rows.length}
        </button>
        {(tiers ?? []).map((t) => (
          <button
            key={t.id}
            type="button"
            className={`${styles.chip} ${styles.tierChip}`}
            style={{ "--c": `var(--tier-${t.color})` } as CSSProperties}
            aria-pressed={f.tier === t.id}
            onClick={() => setF((c) => ({ ...c, tier: c.tier === t.id ? "all" : t.id, status: "all" }))}
          >
            {t.label} <b>{counts.get(t.id) ?? 0}</b>
          </button>
        ))}
      </div>

      <div className={styles.filters}>
        <input
          type="search"
          className={styles.search}
          placeholder="Rechercher"
          aria-label="Rechercher"
          value={f.query}
          onChange={(e) => set("query", e.target.value)}
        />
        <label className={styles.field}>
          Statut
          <select value={f.status} onChange={(e) => set("status", e.target.value as Filters["status"])}>
            <option value="all">Tous</option>
            <option value="todo">À classer</option>
            <option value="ranked">Classés</option>
            <option value="skipped">Passés</option>
          </select>
        </label>
        <label className={styles.field}>
          Tier
          <select value={f.tier} onChange={(e) => set("tier", e.target.value)}>
            <option value="all">Tous</option>
            {(tiers ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          Vu par
          <select value={f.seen} onChange={(e) => set("seen", e.target.value)}>
            <option value="all">Tous</option>
            {PLAYERS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
            <option value="none">Personne</option>
          </select>
        </label>
        <label className={styles.field}>
          Années
          <select
            value={String(f.decade)}
            onChange={(e) => set("decade", e.target.value === "all" ? "all" : Number(e.target.value))}
          >
            <option value="all">Toutes</option>
            {decades.map((d) => (
              <option key={d} value={d}>
                {d}s
              </option>
            ))}
          </select>
        </label>
        {waves.length > 1 && (
          <label className={styles.field}>
            Vague
            <select
              value={String(f.wave)}
              onChange={(e) => set("wave", e.target.value === "all" ? "all" : Number(e.target.value))}
            >
              <option value="all">Toutes</option>
              {waves.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={styles.field}>
          Tri
          <select value={f.sort} onChange={(e) => set("sort", e.target.value as Filters["sort"])}>
            <option value="popularity">Popularité</option>
            <option value="anime">Anime</option>
            <option value="year">Année</option>
            <option value="tier">Tier</option>
          </select>
        </label>
      </div>

      <p className={styles.count} aria-live="polite">
        {shown.length} {shown.length > 1 ? "openings" : "opening"}
      </p>

      <ol className={styles.list}>
        {shown.map(({ theme: t, status, tier }) => {
          const def = tier ? tierById.get(tier) : undefined;
          return (
            <li key={t.id} className={styles.row} data-theme-id={t.id}>
              <img className={styles.thumb} src={t.thumb} alt="" loading="lazy" />
              <div className={styles.main}>
                <span className={styles.anime}>
                  {t.anime.titleFr ?? t.anime.title}{" "}
                  <span className={styles.seq}>{`${t.kind}${t.sequence}`}</span>
                </span>
                <span className={styles.song}>
                  {t.song.title} · {[...new Set(t.song.artists)].join(", ")}
                </span>
              </div>
              <span className={styles.year}>{t.year}</span>
              <span className={styles.seen}>{t.seenBy?.join(", ")}</span>
              {def ? (
                <span className={styles.tier} style={{ "--c": `var(--tier-${def.color})` } as CSSProperties}>
                  {def.label}
                </span>
              ) : (
                <span className={styles.status}>{STATUS[status]}</span>
              )}
            </li>
          );
        })}
      </ol>
    </main>
  );
}
