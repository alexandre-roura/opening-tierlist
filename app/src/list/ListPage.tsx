import { useLiveQuery } from "dexie-react-hooks";
import { type CSSProperties, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { getCatalog } from "../db/actions";
import { db, REPORT_TYPES, type ReportType } from "../db/db";
import { useFlags, usePlacements, useQueueState, useReports, useTiers } from "../db/hooks";
import { startNow } from "../game/commands";
import { FLAG_ICON } from "../game/FlagButton";
import { ReviewButton } from "../game/ReviewButton";
import { REPORT_LABELS } from "../reports/labels";
import { Segmented } from "../settings/Segmented";
import { useSettings } from "../settings/useSettings";
import buttons from "../ui/buttons.module.css";
import { usePageTitle } from "../ui/usePageTitle";
import { useYtData } from "../youtubeMusic/useYtData";
import { type Filters, filterThemes, rowsFor, type Status, tierCounts } from "./filter";
import styles from "./ListPage.module.css";
import { ListPlayer } from "./ListPlayer";
import { useListView } from "./useListView";

const STATUS: Record<Status, string> = { ranked: "Classé", todo: "À classer", skipped: "Passé" };
const PLAYERS = ["Alex", "Ami"];
const STATUS_OPTIONS: readonly { value: Filters["status"]; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "todo", label: "À classer" },
  { value: "ranked", label: "Classés" },
  { value: "skipped", label: "Passés" },
];

const DAY = new Intl.DateTimeFormat("fr", { day: "numeric", month: "short" });
const DAY_YEAR = new Intl.DateTimeFormat("fr", { day: "numeric", month: "short", year: "numeric" });

/** « 12 déc. », with the year when it is not this one. */
function RankedOn({ at }: { at: number }) {
  const d = new Date(at);
  const format = d.getFullYear() === new Date().getFullYear() ? DAY : DAY_YEAR;
  return (
    <time className={styles.date} dateTime={d.toISOString()}>
      <span className={styles.sr}>Classé le </span>
      {format.format(d)}
    </time>
  );
}
const PLAY_ICON = "M8 5v14l11-7z";
const REPLAY_ICON = "M4 4v6h6M4.6 10A8 8 0 1 1 4 13";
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
  const currentId = useQueueState()?.current;
  const yt = useYtData();
  const flags = useFlags();
  const loaded =
    placements !== undefined &&
    tiers !== undefined &&
    skipped !== undefined &&
    yt !== undefined &&
    flags !== undefined;
  const { filters, setFilters: setF, leaving } = useListView(loaded);
  // Back on a list filtered by a tier deleted meanwhile: that filter goes.
  const tierGone = filters.tier !== "all" && tiers !== undefined && !tiers.some((t) => t.id === filters.tier);
  const f = useMemo<Filters>(() => (tierGone ? { ...filters, tier: "all" } : filters), [filters, tierGone]);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((cur) => ({ ...cur, [k]: v }));

  const rows = useMemo(() => rowsFor(themes, placements ?? [], skipped ?? []), [themes, placements, skipped]);
  const tierIds = useMemo(() => (tiers ?? []).map((t) => t.id), [tiers]);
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
  const matching = useMemo(
    () => filterThemes(rows, anyReport ? f : { ...f, report: "all" }, tierIds, music, flags, reports),
    [rows, f, tierIds, music, flags, reports, anyReport],
  );
  // The row being played. While it is open the list keeps its order: an opening just ranked neither leaves under the
  // video nor moves (moving a <video> in the page stops it). Other filters make a new list, which may leave it out.
  const [playing, setPlaying] = useState<string | null>(null);
  const settings = useSettings();
  const held = useRef<{ f: Filters; ids: string[] } | null>(null);
  if (playing === null || held.current?.f !== f) held.current = { f, ids: matching.map((r) => r.theme.id) };
  const heldIds = held.current.ids;
  const shown = useMemo(() => {
    if (playing === null) return matching;
    const byId = new Map(rows.map((r) => [r.theme.id, r]));
    return heldIds.flatMap((id) => byId.get(id) ?? []);
  }, [playing, matching, rows, heldIds]);
  if (loaded && playing !== null && !heldIds.includes(playing)) setPlaying(null);

  const counts = tierCounts(rows);
  const tierById = new Map((tiers ?? []).map((t) => [t.id, t]));
  const ranked = rows.filter((r) => r.status === "ranked").length;
  const waves = [...new Set(themes.map((t) => t.wave))].sort((a, b) => a - b);
  const decades = [...new Set(themes.map((t) => Math.floor(t.year / 10) * 10))].sort((a, b) => a - b);

  const navigate = useNavigate();
  // A row opens its player where it was clicked, even when another one closes above it.
  const list = useRef<HTMLOListElement>(null);
  const clickedAt = useRef<number | null>(null);
  const item = (id: string) =>
    list.current?.querySelector<HTMLElement>(`[data-theme-id="${CSS.escape(id)}"]`);
  const play = (id: string) => {
    clickedAt.current = item(id)?.getBoundingClientRect().top ?? null;
    setPlaying(id);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: `item` only reads the list
  useLayoutEffect(() => {
    const el = playing === null ? null : item(playing);
    if (!el) return;
    if (clickedAt.current !== null) window.scrollBy(0, el.getBoundingClientRect().top - clickedAt.current);
    el.scrollIntoView?.({ block: "nearest" });
    el.querySelector<HTMLElement>("article")?.focus({ preventScroll: true });
  }, [playing]);
  // Closed: its row gets the focus back.
  const closing = useRef<string | null>(null);
  const close = useCallback(() => {
    closing.current = playing;
    setPlaying(null);
  }, [playing]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `item` only reads the list
  useLayoutEffect(() => {
    if (playing !== null || closing.current === null) return;
    item(closing.current)?.querySelector("button")?.focus({ preventScroll: true });
    closing.current = null;
  }, [playing]);

  // To the game: a ranked opening is replayed there; any other one becomes the current one. Once (double click).
  const open = async (id: string, status: Status) => {
    if (leaving.current) return;
    leaving.current = true;
    try {
      if (status === "ranked") navigate("/partie", { state: { replay: id } });
      else if (await startNow(id)) navigate("/partie");
      else leaving.current = false;
    } catch (e) {
      leaving.current = false;
      console.error(e);
    }
  };

  // The marked openings shown, in the order shown; only the ranked ones can be replayed.
  const toReview = f.flagged ? shown.filter((r) => r.status === "ranked").map((r) => r.theme.id) : [];
  const startReview = () => {
    if (leaving.current) return;
    leaving.current = true;
    const [replay, ...review] = toReview;
    navigate("/partie", { state: { replay, review } });
  };

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <h1 className={styles.title}>Liste</h1>
        <Link to="/stats" className={buttons.tool}>
          Stats
        </Link>
      </div>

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
        <button
          type="button"
          className={styles.chip}
          aria-pressed={f.flagged}
          onClick={() => setF((c) => ({ ...c, flagged: !c.flagged }))}
        >
          À revoir <b>{rows.filter((r) => flags?.has(r.theme.id)).length}</b>
        </button>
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
            <option value="recent">Récents</option>
          </select>
        </label>
      </div>

      <div className={styles.above}>
        <p className={styles.count} aria-live="polite">
          {shown.length} {shown.length > 1 ? "openings" : "opening"}
        </p>
        {toReview.length > 0 && <ReviewButton onClick={startReview} label="Réécouter à la suite" />}
      </div>

      <ol ref={list} className={styles.list}>
        {shown.map(({ theme: t, status, tier, placedAt }) => {
          const def = tier ? tierById.get(tier) : undefined;
          if (t.id === playing && settings && tiers)
            return (
              <li key={t.id} className={styles.item} data-theme-id={t.id}>
                <ListPlayer
                  theme={t}
                  tiers={tiers}
                  tier={tier}
                  settings={settings}
                  onClose={close}
                  onGame={() => open(t.id, status)}
                />
              </li>
            );
          return (
            <li key={t.id} className={styles.item} data-theme-id={t.id}>
              <button
                type="button"
                className={styles.row}
                data-ranked={status === "ranked" || undefined}
                onClick={() => play(t.id)}
              >
                <span className={styles.cover}>
                  <img className={styles.thumb} src={t.thumb} alt="" loading="lazy" />
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={status === "ranked" ? REPLAY_ICON : PLAY_ICON} />
                  </svg>
                  <span className={styles.sr}>{status === "ranked" ? "Réécouter" : "Jouer"}</span>
                </span>{" "}
                <span className={styles.main}>
                  <span className={styles.anime}>
                    <span className={styles.name}>{t.anime.titleFr ?? t.anime.title}</span>{" "}
                    <span className={styles.seq}>{`${t.kind}${t.sequence}`}</span>
                  </span>
                  <span className={styles.song}>
                    {[t.song.title, [...new Set(t.song.artists)].join(", ")].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className={styles.year}>{t.year}</span>
                <span className={styles.seen}>{t.seenBy?.join(", ")}</span>
                <span className={styles.marks}>
                  {flags?.has(t.id) && (
                    <svg viewBox="0 0 24 24" role="img" aria-label="À revoir">
                      <path d={FLAG_ICON} />
                    </svg>
                  )}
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
                <span className={styles.rank}>
                  {def ? (
                    <span
                      className={styles.tier}
                      style={{ "--c": `var(--tier-${def.color})` } as CSSProperties}
                    >
                      {def.label}
                    </span>
                  ) : (
                    <span className={styles.status}>{t.id === currentId ? "En cours" : STATUS[status]}</span>
                  )}
                  {placedAt !== null && <RankedOn at={placedAt} />}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
