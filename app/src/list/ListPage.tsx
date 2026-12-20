import { useLiveQuery } from "dexie-react-hooks";
import { type CSSProperties, useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { getCatalog } from "../db/actions";
import { db, REPORT_TYPES, type ReportType } from "../db/db";
import { useFlags, usePlacements, useQueueState, useReports, useTiers } from "../db/hooks";
import { startNow } from "../game/commands";
import { ReviewButton } from "../game/ReviewButton";
import { REPORT_LABELS } from "../reports/labels";
import { Segmented } from "../settings/Segmented";
import { useSettings } from "../settings/useSettings";
import buttons from "../ui/buttons.module.css";
import { useGlide } from "../ui/useGlide";
import { usePageTitle } from "../ui/usePageTitle";
import { useYtData } from "../youtubeMusic/useYtData";
import { activeMore, type Filters, filterThemes, rowsFor, type Status, tierCounts } from "./filter";
import { coverVideo, grow, type ListShot, shoot } from "./grow";
import styles from "./ListPage.module.css";
import { ListPlayer } from "./ListPlayer";
import { ListRow } from "./ListRow";
import { useListView } from "./useListView";

const PLAYERS = ["Alex", "Ami"];
const STATUS_OPTIONS: readonly { value: Filters["status"]; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "todo", label: "À classer" },
  { value: "ranked", label: "Classés" },
  { value: "skipped", label: "Passés" },
];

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
  const list = useRef<HTMLOListElement>(null);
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

  // One row leaves what is shown (its mark taken off): it folds away. A new filter or an opened row: not here.
  useGlide(list, [shown], {
    by: "data-theme-id",
    fold: "top",
    only: (gone, come) => gone === 1 && come === 0,
  });

  // The rarer filters, behind « Filtres »: the button says how many are set.
  const [moreOpen, setMoreOpen] = useState(false);
  const moreId = useId();
  const active = activeMore(f, anyReport);

  const counts = tierCounts(rows);
  const tierById = new Map((tiers ?? []).map((t) => [t.id, t]));
  const ranked = rows.filter((r) => r.status === "ranked").length;
  const waves = [...new Set(themes.map((t) => t.wave))].sort((a, b) => a - b);
  const decades = [...new Set(themes.map((t) => Math.floor(t.year / 10) * 10))].sort((a, b) => a - b);

  const navigate = useNavigate();
  // A row opens its player where it was clicked, even when another one closes above it.
  const clickedAt = useRef<number | null>(null);
  const item = (id: string) =>
    list.current?.querySelector<HTMLElement>(`[data-theme-id="${CSS.escape(id)}"]`);
  // The list as it was, for the row that opens or closes to grow from there.
  const page = useRef<HTMLElement>(null);
  const shot = useRef<ListShot | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `item` only reads the list
  const play = useCallback((id: string) => {
    const el = item(id);
    clickedAt.current = el?.getBoundingClientRect().top ?? null;
    shot.current = el && list.current ? shoot(list.current, el) : null;
    setPlaying(id);
  }, []);
  const growFrom = (el: HTMLElement) => {
    const was = shot.current;
    shot.current = null;
    if (was && page.current && list.current) grow(page.current, list.current, el, was);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: `item` only reads the list
  useLayoutEffect(() => {
    const el = playing === null ? null : item(playing);
    if (!el) return;
    if (clickedAt.current !== null) window.scrollBy(0, el.getBoundingClientRect().top - clickedAt.current);
    el.scrollIntoView?.({ block: "nearest" });
    el.querySelector<HTMLElement>("article")?.focus({ preventScroll: true });
    if (shot.current) coverVideo(el, getCatalog().byId.get(el.dataset.themeId ?? "")?.thumb ?? "");
    growFrom(el);
  }, [playing]);
  // Closed: its row gets the focus back.
  const closing = useRef<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `item` only reads the list
  const close = useCallback(() => {
    closing.current = playing;
    const el = playing === null ? null : item(playing);
    shot.current = el && list.current ? shoot(list.current, el) : null;
    setPlaying(null);
  }, [playing]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `item` only reads the list
  useLayoutEffect(() => {
    if (playing !== null || closing.current === null) return;
    const el = item(closing.current);
    closing.current = null;
    if (!el) return;
    el.querySelector("button")?.focus({ preventScroll: true });
    growFrom(el);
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
    <main ref={page} className={styles.page}>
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
          Tri
          <select value={f.sort} onChange={(e) => set("sort", e.target.value as Filters["sort"])}>
            <option value="popularity">Popularité</option>
            <option value="anime">Anime</option>
            <option value="year">Année</option>
            <option value="tier">Tier</option>
            <option value="recent">Récents</option>
          </select>
        </label>
        <button
          type="button"
          className={buttons.tool}
          aria-expanded={moreOpen}
          aria-controls={moreId}
          onClick={() => setMoreOpen(!moreOpen)}
        >
          Filtres {active > 0 && <b className={styles.active}>{active}</b>}
        </button>
        {moreOpen && (
          <div id={moreId} className={styles.more}>
            <div>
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
                  <select
                    value={f.report}
                    onChange={(e) => set("report", e.target.value as Filters["report"])}
                  >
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
            </div>
          </div>
        )}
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
            <ListRow
              key={t.id}
              theme={t}
              status={status}
              tier={def}
              placedAt={placedAt}
              current={t.id === currentId}
              flagged={flags?.has(t.id) ?? false}
              bookmarked={music.bookmarked.has(t.id)}
              synced={music.synced.has(t.id)}
              reports={reports.get(t.id)}
              onPlay={play}
            />
          );
        })}
      </ol>
    </main>
  );
}
