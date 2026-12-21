import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Theme } from "../catalog/types";
import { Segmented } from "../settings/Segmented";
import { useUi } from "../state/ui";
import buttons from "../ui/buttons.module.css";
import { Check } from "../ui/Check";
import { loadLast, saveLast } from "./accounts";
import type { Playlist } from "./api";
import styles from "./PlaylistDialog.module.css";
import { PlaylistTitles } from "./PlaylistTitles";
import {
  type AccountClient,
  addAccount,
  connect,
  errorText,
  refreshPlaylists,
  useYtSession,
} from "./session";
import { getOptions, type Version } from "./store";
import { addToPlaylists, playlistsWith } from "./sync";

const VERSIONS: { value: Version; label: string }[] = [
  { value: "tv", label: "1 min 30" },
  { value: "full", label: "Complète" },
];
const UNDO_MS = 6000;
/** « Ajouté » stays on the button this long before the dialog closes. */
const ADDED_MS = 900;

export const titleCount = (n: number) => `${n} ${n > 1 ? "titres" : "titre"}`;

type Props = { theme: Theme; open: boolean; onClose(): void };

/** Asks before adding an opening a second time to the same playlist. */
function ConfirmAgain(p: { text: string; onCancel(): void; onConfirm(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click; Escape is the keyboard way (cancel)
    <dialog
      ref={ref}
      className={`${styles.dialog} ${styles.confirm}`}
      aria-label={p.text}
      onCancel={(e) => {
        e.preventDefault();
        p.onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) p.onCancel();
      }}
    >
      <p className={styles.ask}>{p.text}</p>
      <div className={styles.foot}>
        <button type="button" className={buttons.tool} onClick={p.onCancel}>
          Annuler
        </button>
        <span className={styles.grow} />
        <button type="button" className={buttons.primary} onClick={p.onConfirm}>
          Ajouter quand même
        </button>
      </div>
    </dialog>
  );
}

/**
 * « Ajouter à une playlist » : toutes les playlists du compte, celles qui ont déjà l'opening (une version ou l'autre)
 * signalées, ajoutées de nouveau seulement après confirmation ; plusieurs à cocher, une nouvelle à créer ; la version 1 min 30 ou complète.
 */
export function PlaylistDialog({ theme, open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // Le lecteur se redessine sans cesse avec un nouvel `onClose` : hors des dépendances, sinon tout se relit en boucle.
  const close = useRef(onClose);
  close.current = onClose;
  const accounts = useYtSession((s) => s.accounts);
  const [accountId, setAccountId] = useState<string | null>(null);
  const playlists = useYtSession((s) => (accountId ? (s.playlists[accountId] ?? null) : null));
  const [yt, setYt] = useState<AccountClient | null>(null);
  const [has, setHas] = useState<Set<string> | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [version, setVersion] = useState<Version>("tv");
  const [query, setQuery] = useState("");
  const [naming, setNaming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Just added: the button says so, then the dialog closes. */
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** One number per opening of the dialog: an addition that ends late never closes the next one. */
  const visit = useRef(0);
  /** The playlist whose titles show in place of the list. */
  const [looked, setLooked] = useState<Playlist | null>(null);
  const [asking, setAsking] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  /** One number per account load: a slow answer for the previous account is dropped. */
  const loading = useRef(0);
  const place = useRef({ scroll: 0, height: 0 });
  const both = !!(theme.video.youtube && theme.video.youtubeFull);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  /**
   * Connexion au compte (fenêtre Google si son jeton a expiré, « add » : un compte de plus), ses playlists, puis
   * celles qui ont déjà l'opening. Les playlists déjà connues s'affichent sans attendre ; celles cochées la dernière
   * fois avec ce compte se recochent (sauf si l'opening y est déjà).
   */
  const load = async (target: string | "add" | undefined, first: boolean) => {
    const seq = ++loading.current;
    setError(null);
    setHas(null);
    setChecked(new Set());
    setNaming(null);
    setLooked(null);
    setYt(null);
    if (target && target !== "add") setAccountId(target);
    try {
      const c = target === "add" ? await addAccount() : await connect(target);
      if (seq !== loading.current) return;
      setAccountId(c.account);
      setYt(c);
      saveLast({ account: c.account });
      const list = await refreshPlaylists(c);
      const present = await playlistsWith(
        c,
        list.map((p) => p.id),
        theme,
      );
      if (seq !== loading.current) return;
      setHas(present);
      const again = (loadLast().playlists?.[c.account] ?? []).filter(
        (id) => list.some((p) => p.id === id) && !present.has(id),
      );
      if (again.length) {
        setChecked(new Set(again));
        requestAnimationFrame(() => addRef.current?.focus());
      }
    } catch (e) {
      console.error(e);
      if (seq !== loading.current) return;
      if (first) {
        useUi.getState().showToast(errorText(e), false);
        close.current();
      } else setError(errorText(e));
    }
  };
  const loadRef = useRef(load);
  loadRef.current = load;

  // biome-ignore lint/correctness/useExhaustiveDependencies: another opening reloads what holds it
  useEffect(() => {
    if (!open) return;
    visit.current += 1;
    setAdded(false);
    setAsking(false);
    void getOptions().then((o) => setVersion(o.version));
    const last = loadLast().account;
    const known = useYtSession.getState().accounts;
    void loadRef.current(known.some((a) => a.id === last) ? last : known[0]?.id, true);
    return () => {
      loading.current += 1;
    };
  }, [open, theme]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (playlists ?? []).filter((p) => !q || p.title.toLowerCase().includes(q));
  }, [playlists, query]);

  const look = (p: Playlist) => {
    place.current = { scroll: listRef.current?.scrollTop ?? 0, height: listRef.current?.offsetHeight ?? 0 };
    setLooked(p);
  };
  const unlook = () => {
    const id = looked?.id;
    flushSync(() => setLooked(null));
    if (listRef.current) listRef.current.scrollTop = place.current.scroll;
    ref.current?.querySelector<HTMLElement>(`[data-look="${id}"]`)?.focus({ preventScroll: true });
  };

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

  /** The ticked playlists that already hold the opening: added again only once confirmed. */
  const again = (playlists ?? []).filter((p) => checked.has(p.id) && has?.has(p.id));

  const add = async () => {
    if (!yt) return;
    const now = visit.current;
    setAsking(false);
    setError(null);
    setBusy(true);
    try {
      saveLast({ playlists: { [yt.account]: [...checked] } });
      const done = await addToPlaylists(
        yt,
        theme,
        version,
        [...checked],
        again.map((p) => p.id),
      );
      if (!done.length) {
        setError("Rien n'a été ajouté");
        return;
      }
      const names = done.map((d) => playlists?.find((p) => p.id === d.playlistId)?.title ?? "playlist");
      if (visit.current === now) setAdded(true);
      await new Promise((resolve) => setTimeout(resolve, ADDED_MS));
      if (visit.current === now) close.current();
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
      // Closed meanwhile: the toast says it; over the open dialog, it would be hidden.
      if (visit.current === now && ref.current?.open) setError(errorText(e));
      else useUi.getState().showToast(errorText(e), false);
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
        if (looked) unlook();
        else onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      // Opened from the video, the dialog is inside it: none of its gestures may reach it (pause, fullscreen, taps).
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onPointerCancel={(e) => e.stopPropagation()}
    >
      {open && (
        <>
          <div className={styles.head}>
            <img className={styles.thumb} src={theme.thumb} alt="" />
            <div className={styles.grow}>
              <span className={styles.song}>{theme.song.title}</span>
              <span className={styles.small}>
                {[[...new Set(theme.song.artists)].join(", "), theme.anime.titleFr ?? theme.anime.title]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <button type="button" className={styles.close} aria-label="Fermer" onClick={onClose}>
              <svg viewBox="0 0 14 14" aria-hidden="true">
                <path d="M2 2l10 10M12 2L2 12" />
              </svg>
            </button>
          </div>
          {looked && yt ? (
            <PlaylistTitles yt={yt} playlist={looked} height={place.current.height} onBack={unlook} />
          ) : (
            <>
              <div className={styles.line}>
                <span className={`${styles.label} ${styles.grow}`}>Compte</span>
                {accounts.length > 1 ? (
                  <Segmented<string>
                    label="Compte"
                    options={accounts.map((a) => ({ value: a.id, label: a.title }))}
                    value={accountId ?? undefined}
                    onChange={(id) => {
                      if (id !== accountId) void load(id, false);
                    }}
                  />
                ) : (
                  <span className={styles.small}>{accounts[0]?.title ?? "…"}</span>
                )}
                <button
                  type="button"
                  className={buttons.tool}
                  title="Connecter un autre compte Google"
                  onClick={() => void load("add", false)}
                >
                  + Compte
                </button>
              </div>
              {both && (
                <div className={styles.line}>
                  <span className={`${styles.label} ${styles.grow}`}>Version</span>
                  <Segmented<Version>
                    label="Version"
                    options={VERSIONS}
                    value={version}
                    onChange={setVersion}
                  />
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
              <div ref={listRef} className={styles.list}>
                {playlists === null ? (
                  <p className={styles.empty}>{error ? "" : "Chargement…"}</p>
                ) : (
                  shown.map((p) => {
                    const isIn = has?.has(p.id) ?? false;
                    return (
                      <div key={p.id} className={styles.row}>
                        <label className={styles.pick}>
                          <input
                            type="checkbox"
                            className={styles.check}
                            checked={checked.has(p.id)}
                            onChange={() => toggle(p.id)}
                          />
                          <span className={styles.grow}>
                            <span className={styles.song}>{p.title}</span>
                            <span className={styles.small}>{titleCount(p.count)}</span>
                          </span>
                          {isIn && <span className={styles.small}>Déjà dedans</span>}
                        </label>
                        <button
                          type="button"
                          className={styles.close}
                          data-look={p.id}
                          aria-label={`Voir les titres de ${p.title}`}
                          title="Voir les titres"
                          disabled={!yt || p.count === 0}
                          onClick={() => look(p)}
                        >
                          <svg viewBox="0 0 14 14" aria-hidden="true">
                            <path d="M5 2l5 5-5 5" />
                          </svg>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
              {error && (
                <p role="alert" className={styles.error}>
                  {error}
                </p>
              )}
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
                  ref={addRef}
                  type="button"
                  className={`${buttons.primary} ${styles.add}`}
                  aria-live="polite"
                  data-sent={busy || added || undefined}
                  disabled={busy || added || has === null || checked.size === 0}
                  onClick={() => (again.length ? setAsking(true) : void add())}
                >
                  {added ? (
                    <>
                      <Check />
                      Ajouté
                    </>
                  ) : busy && naming === null ? (
                    "Ajout…"
                  ) : checked.size > 1 ? (
                    `Ajouter à ${checked.size} playlists`
                  ) : (
                    "Ajouter"
                  )}
                </button>
              </div>
            </>
          )}
          {asking && (
            <ConfirmAgain
              text={`${theme.song.title} est déjà dans ${again.map((p) => `« ${p.title} »`).join(", ")}.`}
              onCancel={() => setAsking(false)}
              onConfirm={() => void add()}
            />
          )}
        </>
      )}
    </dialog>
  );
}
