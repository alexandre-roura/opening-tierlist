import { useCallback, useEffect, useRef, useState } from "react";
import { useUi } from "../state/ui";
import type { Playlist, PlaylistTitle, YouTubeClient } from "./api";
import styles from "./PlaylistDialog.module.css";
import { errorText } from "./session";

type Props = { yt: YouTubeClient; playlist: Playlist; height: number; onBack(): void };

/** What a playlist already holds, in place of the list of playlists; fifty titles at a time, as one scrolls. */
export function PlaylistTitles({ yt, playlist, height, onBack }: Props) {
  const [titles, setTitles] = useState<PlaylistTitle[]>([]);
  /** The next page to read; null = all read. */
  const [next, setNext] = useState<string | null>("");
  const reading = useRef(false);
  const alive = useRef(true);
  const end = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const back = useRef(onBack);
  back.current = onBack;

  useEffect(() => {
    alive.current = true;
    backRef.current?.focus();
    return () => {
      alive.current = false;
    };
  }, []);

  const read = useCallback(async () => {
    if (reading.current || next === null) return;
    reading.current = true;
    try {
      const page = await yt.titles(playlist.id, next);
      if (!alive.current) return;
      setTitles((cur) => [...cur, ...page.titles]);
      setNext(page.next);
    } catch (e) {
      console.error(e);
      useUi.getState().showToast(errorText(e), false);
      if (alive.current) back.current();
    } finally {
      reading.current = false;
    }
  }, [yt, playlist.id, next]);

  // The first page at once, the next ones when the end of the list comes near.
  useEffect(() => {
    if (next === "") {
      void read();
      return;
    }
    const el = end.current;
    if (!el || next === null) return;
    const seen = new IntersectionObserver((entries) => entries.some((x) => x.isIntersecting) && void read(), {
      root: el.parentElement,
      rootMargin: "300px",
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [next, read]);

  return (
    <>
      <div className={styles.line}>
        <button
          ref={backRef}
          type="button"
          className={styles.close}
          aria-label="Retour aux playlists"
          title="Retour aux playlists"
          onClick={onBack}
        >
          <svg viewBox="0 0 14 14" aria-hidden="true">
            <path d="M9 2L4 7l5 5" />
          </svg>
        </button>
        <span className={`${styles.label} ${styles.grow}`}>{`${playlist.title} · ${playlist.count}`}</span>
      </div>
      <div className={styles.list} style={{ minHeight: height || undefined }}>
        {next === "" && <p className={styles.empty}>Chargement…</p>}
        {titles.length > 0 && (
          <ol aria-label={`Titres de ${playlist.title}`}>
            {titles.map((t) => (
              <li key={t.itemId} className={styles.title}>
                {t.thumb ? (
                  <img className={styles.thumb} src={t.thumb} alt="" loading="lazy" />
                ) : (
                  <span className={styles.thumb} />
                )}
                <span className={styles.grow}>
                  <span className={styles.song}>{t.title}</span>
                  {t.artist && <span className={styles.small}>{t.artist}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
        {next && <div ref={end} className={styles.end} />}
      </div>
    </>
  );
}
