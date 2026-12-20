import { useEffect, useMemo, useRef, useState } from "react";
import type { Theme } from "../catalog/types";
import { Segmented } from "../settings/Segmented";
import { useUi } from "../state/ui";
import buttons from "../ui/buttons.module.css";
import type { YouTubeClient } from "./api";
import styles from "./PlaylistDialog.module.css";
import { connect, errorText, refreshPlaylists, useYtSession } from "./session";
import { getOptions, type Version } from "./store";
import { addToPlaylists, playlistsWith } from "./sync";

const VERSIONS: { value: Version; label: string }[] = [
  { value: "tv", label: "1 min 30" },
  { value: "full", label: "Complète" },
];
const UNDO_MS = 6000;

type Props = { theme: Theme; open: boolean; onClose(): void };

/**
 * « Ajouter à une playlist » : toutes les playlists du compte, celles qui ont déjà l'opening (une version ou l'autre)
 * grisées ; plusieurs à cocher, une nouvelle à créer ; la version 1 min 30 ou complète.
 */
export function PlaylistDialog({ theme, open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // Le lecteur se redessine sans cesse avec un nouvel `onClose` : hors des dépendances, sinon tout se relit en boucle.
  const close = useRef(onClose);
  close.current = onClose;
  const playlists = useYtSession((s) => s.playlists);
  const [yt, setYt] = useState<YouTubeClient | null>(null);
  const [has, setHas] = useState<Set<string> | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [version, setVersion] = useState<Version>("tv");
  const [query, setQuery] = useState("");
  const [naming, setNaming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const both = !!(theme.video.youtube && theme.video.youtubeFull);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // À l'ouverture : connexion (fenêtre Google si besoin), playlists, puis celles qui ont déjà l'opening. Les
  // playlists déjà connues s'affichent et se cochent sans attendre.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setHas(null);
    setChecked(new Set());
    setNaming(null);
    void getOptions().then((o) => alive && setVersion(o.version));
    void (async () => {
      try {
        const c = await connect();
        if (!alive) return;
        setYt(c);
        const list = await refreshPlaylists(c);
        const present = await playlistsWith(
          c,
          list.map((p) => p.id),
          theme,
        );
        if (!alive) return;
        setHas(present);
        setChecked((cur) => new Set([...cur].filter((id) => !present.has(id))));
      } catch (e) {
        console.error(e);
        useUi.getState().showToast(errorText(e), false);
        if (alive) close.current();
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, theme]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (playlists ?? []).filter((p) => !q || p.title.toLowerCase().includes(q));
  }, [playlists, query]);

  const toggle = (id: string) => {
    const next = new Set(checked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setChecked(next);
  };

  const create = async () => {
    const title = naming?.trim();
    if (!yt || !title) return;
    setBusy(true);
    try {
      const id = await yt.createPlaylist(title);
      await refreshPlaylists(yt);
      setChecked(new Set([...checked, id]));
      setNaming(null);
    } catch (e) {
      console.error(e);
      useUi.getState().showToast(errorText(e), false);
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    if (!yt) return;
    setBusy(true);
    try {
      const done = await addToPlaylists(yt, theme, version, [...checked]);
      const names = done.map((d) => playlists?.find((p) => p.id === d.playlistId)?.title ?? "playlist");
      onClose();
      const text =
        names.length === 1
          ? `${theme.song.title} ajouté à « ${names[0]} »`
          : `${theme.song.title} ajouté à ${names.length} playlists`;
      useUi.getState().showActionToast(
        text,
        async () => {
          for (const d of done) await yt.removeItem(d.itemId);
        },
        UNDO_MS,
      );
    } catch (e) {
      console.error(e);
      useUi.getState().showToast(errorText(e), false);
    } finally {
      setBusy(false);
    }
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click; Escape is the keyboard way (cancel)
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-label="Ajouter à une playlist"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && (
        <>
          <div className={styles.head}>
            <img className={styles.thumb} src={theme.thumb} alt="" />
            <div className={styles.grow}>
              <span className={styles.song}>{theme.song.title}</span>
              <span className={styles.small}>
                {[[...new Set(theme.song.artists)].join(", "), theme.anime.titleFr ?? theme.anime.title].join(
                  " · ",
                )}
              </span>
            </div>
            <button type="button" className={styles.close} aria-label="Fermer" onClick={onClose}>
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path d="M2 2l10 10M12 2L2 12" />
              </svg>
            </button>
          </div>
          {both && (
            <div className={styles.line}>
              <span className={`${styles.label} ${styles.grow}`}>Version</span>
              <Segmented<Version> label="Version" options={VERSIONS} value={version} onChange={setVersion} />
            </div>
          )}
          <div className={styles.line}>
            <span className={`${styles.label} ${styles.grow}`}>
              {playlists ? `Mes playlists · ${playlists.length}` : "Mes playlists"}
            </span>
            <input
              type="search"
              className={styles.search}
              placeholder="Chercher"
              aria-label="Chercher une playlist"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className={styles.list}>
            {playlists === null ? (
              <p className={styles.empty}>Chargement…</p>
            ) : (
              shown.map((p) => {
                const isIn = has?.has(p.id) ?? false;
                return (
                  <label key={p.id} className={styles.row} data-in={isIn || undefined}>
                    <input
                      type="checkbox"
                      className={styles.check}
                      checked={isIn || checked.has(p.id)}
                      disabled={isIn}
                      onChange={() => toggle(p.id)}
                    />
                    <span className={styles.grow}>
                      <span className={styles.song}>{p.title}</span>
                      <span className={styles.small}>{`${p.count} titres`}</span>
                    </span>
                    {isIn && <span className={styles.small}>Déjà dedans</span>}
                  </label>
                );
              })
            )}
          </div>
          <div className={styles.foot}>
            {naming === null ? (
              <button type="button" className={buttons.tool} disabled={!yt} onClick={() => setNaming("")}>
                + Nouvelle playlist
              </button>
            ) : (
              <>
                <input
                  className={styles.search}
                  aria-label="Nom de la playlist"
                  placeholder="Nom"
                  autoFocus
                  value={naming}
                  onChange={(e) => setNaming(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void create();
                  }}
                />
                <button
                  type="button"
                  className={buttons.tool}
                  disabled={busy || !naming.trim()}
                  onClick={() => void create()}
                >
                  Créer
                </button>
              </>
            )}
            <span className={styles.grow} />
            <button
              type="button"
              className={buttons.primary}
              disabled={busy || has === null || checked.size === 0}
              onClick={() => void add()}
            >
              {checked.size > 1 ? `Ajouter à ${checked.size} playlists` : "Ajouter"}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
