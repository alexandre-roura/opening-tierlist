import { useLiveQuery } from "dexie-react-hooks";
import { type CSSProperties, useMemo, useState } from "react";
import { getCatalog } from "../db/actions";
import { db, REPORT_TYPES, type ReportType } from "../db/db";
import { usePlacements, useReports, useTiers } from "../db/hooks";
import { REPORT_LABELS } from "../reports/labels";
import { Segmented } from "../settings/Segmented";
import { usePageTitle } from "../ui/usePageTitle";
import { useYtData } from "../youtubeMusic/useYtData";
import { DEFAULT_FILTERS, type Filters, filterThemes, rowsFor, type Status, tierCounts } from "./filter";
import styles from "./ListPage.module.css";

const STATUS: Record<Status, string> = { ranked: "Classé", todo: "À classer", skipped: "Passé" };
const PLAYERS = ["Alex", "Ami"];
const STATUS_OPTIONS: readonly { value: Filters["status"]; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "todo", label: "À classer" },
  { value: "ranked", label: "Classés" },
  { value: "skipped", label: "Passés" },
];

const reportedText = (types: readonly ReportType[]) =>
  `Signalé : ${REPORT_TYPES.filter((t) => types.includes(t))
    .map((t) => REPORT_LABELS[t].short.toLowerCase())
    .join(", ")}`;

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
  const yt = useYtData();
  const music = useMemo(
    () => ({ bookmarked: new Set(Object.keys(yt?.bookmarks ?? {})), synced: new Set(yt?.synced ?? []) }),
    [yt],
  );
  const reportRows = useReports();
  const reports = useMemo(() => {
    const m = new Map<string, ReportType[]>();
    for (const r of reportRows ?? []) m.set(r.themeId, [...(m.get(r.themeId) ?? []), r.type]);
    return m;
  }, [reportRows]);
  // Sans signalement, pas de filtre (et un filtre choisi avant ne vide pas la liste).
  const anyReport = reports.size > 0;
  const shown = useMemo(
    () => filterThemes(rows, anyReport ? f : { ...f, report: "all" }, tierIds, music, reports),
    [rows, f, tierIds, music, reports, anyReport],
  );
  const counts = tierCounts(rows);
  const tierById = new Map((tiers ?? []).map((t) => [t.id, t]));
  const ranked = rows.filter((r) => r.status === "ranked").length;
  const waves = [...new Set(themes.map((t) => t.wave))].sort((a, b) => a - b);
  const decades = [...new Set(themes.map((t) => Math.floor(t.year / 10) * 10))].sort((a, b) => a - b);

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Liste</h1>

      <fieldset className={styles.progress}>
        <legend className={styles.sr}>Progression</legend>
        <button
          type="button"
          className={styles.chip}
          aria-pressed={f.status === "ranked" && f.tier === "all"}
          onClick={() =>
            setF((c) => ({ ...c, status: c.status === "ranked" ? "all" : "ranked", tier: "all" }))
          }
        >
          Classés <b>{`${ranked}/${rows.length}`}</b>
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
      </fieldset>

      <div className={styles.filters}>
        <input
          type="search"
          className={styles.search}
          placeholder="Rechercher"
          aria-label="Rechercher"
          value={f.query}
          onChange={(e) => set("query", e.target.value)}
        />
        <Segmented
          label="Statut"
          options={STATUS_OPTIONS}
          value={f.status}
          onChange={(v) => setF((c) => ({ ...c, status: v, tier: "all" }))}
        />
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
          Musique
          <select value={f.music} onChange={(e) => set("music", e.target.value as Filters["music"])}>
            <option value="all">Tous</option>
            <option value="bookmarked">Signets</option>
            <option value="synced">Dans la playlist</option>
          </select>
        </label>
        {anyReport && (
          <label className={styles.field}>
            Signalement
            <select value={f.report} onChange={(e) => set("report", e.target.value as Filters["report"])}>
              <option value="all">Tous</option>
              <option value="any">Signalés</option>
              {REPORT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {REPORT_LABELS[t].short}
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
              <span className={styles.marks}>
                {music.bookmarked.has(t.id) && (
                  <svg viewBox="0 0 24 24" role="img" aria-label="Signet">
                    <path d="M6 3h12v18l-6-4-6 4z" />
                  </svg>
                )}
                {music.synced.has(t.id) && (
                  <svg viewBox="0 0 24 24" role="img" aria-label="Dans la playlist">
                    <path d="M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z" />
                  </svg>
                )}
                {reports.has(t.id) && (
                  <svg viewBox="0 0 24 24" role="img" aria-label={reportedText(reports.get(t.id) ?? [])}>
                    <path d="M12 3.5 22 20.5H2zM12 10v4.5M12 17.5v.01" />
                  </svg>
                )}
              </span>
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
