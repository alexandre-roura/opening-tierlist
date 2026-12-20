import { type CSSProperties, memo, useRef } from "react";
import type { Theme } from "../catalog/types";
import { REPORT_TYPES, type ReportType } from "../db/db";
import type { TierDef } from "../domain/tiers";
import { toggleReview } from "../game/commands";
import { FLAG_ICON } from "../game/FlagButton";
import { REPORT_LABELS } from "../reports/labels";
import { bookmark } from "../youtubeMusic/VideoActions";
import type { Status } from "./filter";
import styles from "./ListPage.module.css";
import { useSwipe } from "./useSwipe";

const STATUS: Record<Status, string> = { ranked: "Classé", todo: "À classer", skipped: "Passé" };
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

const BOOKMARK_ICON = "M6 3h12v18l-6-4-6 4z";

type Props = {
  theme: Theme;
  status: Status;
  tier: TierDef | undefined;
  placedAt: number | null;
  /** The game's current opening. */
  current: boolean;
  flagged: boolean;
  bookmarked: boolean;
  synced: boolean;
  reports: readonly ReportType[] | undefined;
  onPlay: (id: string) => void;
};

/** One opening of the Liste: a button that plays it. At the finger, slid right: À revoir; left: Signet. */
export const ListRow = memo(function ListRow({
  theme: t,
  status,
  tier,
  placedAt,
  current,
  flagged,
  bookmarked,
  synced,
  reports,
  onPlay,
}: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const { swipe, handlers, wasSwipe } = useSwipe(ref, (side) => {
    (side === "right" ? toggleReview(t.id) : bookmark(t.id)).catch(console.error);
  });
  // What letting go leaves: the mark as it was when the finger came, turned over once far enough.
  const was = useRef({ flagged, bookmarked });
  if (!swipe) was.current = { flagged, bookmarked };
  const on = swipe && (swipe.side === "right" ? was.current.flagged : was.current.bookmarked) !== swipe.armed;
  return (
    <li className={styles.item} data-theme-id={t.id} data-swiping={swipe ? true : undefined}>
      {swipe && (
        <span
          className={styles.behind}
          data-side={swipe.side}
          data-armed={swipe.armed || undefined}
          aria-hidden="true"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" data-on={on || undefined}>
            <path d={swipe.side === "right" ? FLAG_ICON : BOOKMARK_ICON} />
          </svg>
        </span>
      )}
      <button
        ref={ref}
        type="button"
        className={styles.row}
        data-ranked={status === "ranked" || undefined}
        {...handlers}
        onClick={() => {
          if (!wasSwipe()) onPlay(t.id);
        }}
      >
        <span className={styles.cover}>
          <img data-frame className={styles.thumb} src={t.thumb} alt="" loading="lazy" />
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
          {flagged && (
            <svg viewBox="0 0 24 24" role="img" aria-label="À revoir">
              <path d={FLAG_ICON} />
            </svg>
          )}
          {bookmarked && (
            <svg viewBox="0 0 24 24" role="img" aria-label="Signet">
              <path d={BOOKMARK_ICON} />
            </svg>
          )}
          {synced && (
            <svg viewBox="0 0 24 24" role="img" aria-label="Dans la playlist">
              <path d="M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z" />
            </svg>
          )}
          {reports && (
            <svg viewBox="0 0 24 24" role="img" aria-label={reportedText(reports)}>
              <path d="M12 3.5 22 20.5H2zM12 10v4.5M12 17.5v.01" />
            </svg>
          )}
        </span>
        <span className={styles.rank}>
          {tier ? (
            <span className={styles.tier} style={{ "--c": `var(--tier-${tier.color})` } as CSSProperties}>
              {tier.label}
            </span>
          ) : (
            <span className={styles.status}>{current ? "En cours" : STATUS[status]}</span>
          )}
          {placedAt !== null && <RankedOn at={placedAt} />}
        </span>
      </button>
    </li>
  );
});
