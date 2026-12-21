import { useEffect, useMemo, useRef, useState } from "react";
import { getCatalog } from "../db/actions";
import type { TierDef } from "../domain/tiers";
import { Segmented } from "../settings/Segmented";
import { useUi } from "../state/ui";
import buttons from "../ui/buttons.module.css";
import { Select } from "../ui/Select";
import { useGlide } from "../ui/useGlide";
import { connect, errorText, refreshPlaylists, syncAccount, useYtSession } from "./session";
import { setTrack, type Version, videoFor, videosOf } from "./store";
import type { YtData } from "./useYtData";
import { SongRow } from "./YouTubeMusicPage";
import styles from "./YouTubeMusicPage.module.css";

const VERSIONS: { value: Version; label: string }[] = [
  { value: "tv", label: "1:30" },
  { value: "full", label: "Complète" },
];

/** Les signets : cocher, choisir la version et la playlist, ajouter d'un coup (sans doublon). */
export function Bookmarks({ data }: { data: YtData; tierById: ReadonlyMap<string, TierDef> }) {
  const { byId } = getCatalog();
  const accounts = useYtSession((s) => s.accounts);
  const [accountChoice, setAccountChoice] = useState<string>("");
  const account = accounts.find((a) => a.id === accountChoice) ?? syncAccount(accounts, data.options.account);
  const accountId = account?.id;
  const playlists = useYtSession((s) => (accountId ? (s.playlists[accountId] ?? null) : null));
  const client = () => connect(accountId);
  const ids = useMemo(
    () =>
      Object.entries(data.bookmarks)
        .sort((a, b) => b[1] - a[1])
        .map(([id]) => id)
        .filter((id) => byId.has(id)),
    [data.bookmarks, byId],
  );
  const [target, setTarget] = useState<string>("");
  const [present, setPresent] = useState<Set<string>>(new Set());
  const [off, setOff] = useState<Set<string>>(new Set());
  const [onlyNew, setOnlyNew] = useState(false);
  const [busy, setBusy] = useState(false);

  const defaultTarget =
    playlists?.find((p) => Object.values(data.playlists).includes(p.id))?.id ?? playlists?.[0]?.id;
  const chosenTarget = target || defaultTarget || "";
  const idsKey = ids.join(",");

  // Ce qui est déjà dans la playlist choisie (une version ou l'autre), relu à chaque changement de cible.
  // biome-ignore lint/correctness/useExhaustiveDependencies: idsKey stands for ids
  useEffect(() => {
    if (!chosenTarget || !accountId) return;
    let alive = true;
    void (async () => {
      try {
        const yt = await client();
        const videos = ids.flatMap((id) => videosOf(byId.get(id), data.tracks[id]));
        const items = await yt.itemsOf(chosenTarget, videos);
        const found = new Set(items.map((i) => i.videoId));
        if (alive)
          setPresent(
            new Set(ids.filter((id) => videosOf(byId.get(id), data.tracks[id]).some((v) => found.has(v)))),
          );
      } catch (e) {
        console.error(e);
      }
    })();
    return () => {
      alive = false;
    };
  }, [chosenTarget, accountId, idsKey]);

  const shown = onlyNew ? ids.filter((id) => !present.has(id)) : ids;
  // Added, they leave « Pas encore dans la playlist ».
  const card = useRef<HTMLDivElement>(null);
  useGlide(card, [shown.join(",")], { by: "data-song", fold: "top" });
  if (ids.length === 0) return null;
  const selectable = ids.filter((id) => !present.has(id));
  const selected = selectable.filter((id) => !off.has(id));
  const versionOf = (id: string): Version => data.tracks[id]?.version ?? data.options.version;
  const allOn = selected.length === selectable.length;

  const choosePlaylist = async () => {
    try {
      await refreshPlaylists(await client());
    } catch (e) {
      console.error(e);
      useUi.getState().showToast(errorText(e), false);
    }
  };

  const addAll = async () => {
    setBusy(true);
    try {
      const yt = await client();
      // Relu juste avant : jamais de doublon, même si la playlist a changé ailleurs.
      const items = await yt.itemsOf(
        chosenTarget,
        selected.flatMap((id) => videosOf(byId.get(id), data.tracks[id])),
      );
      const found = new Set(items.map((i) => i.videoId));
      let added = 0;
      for (const id of selected) {
        const theme = byId.get(id);
        if (videosOf(theme, data.tracks[id]).some((v) => found.has(v))) continue;
        const video = videoFor(theme, data.tracks[id], versionOf(id));
        if (!video) continue;
        await yt.addItem(chosenTarget, video);
        added++;
      }
      setPresent(new Set([...present, ...selected]));
      const title = playlists?.find((p) => p.id === chosenTarget)?.title ?? "la playlist";
      useUi.getState().showToast(`${added} ajouté${added > 1 ? "s" : ""} à « ${title} »`, false);
      await refreshPlaylists(yt);
    } catch (e) {
      console.error(e);
      useUi.getState().showToast(errorText(e), false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <div className={`${styles.head} ${styles.listHead}`}>
        <h2 className={styles.section}>{`Signets · ${ids.length}`}</h2>
        <Segmented
          label="Signets affichés"
          options={[
            { value: "all", label: "Tous" },
            { value: "new", label: `Pas encore dans la playlist · ${selectable.length}` },
          ]}
          value={onlyNew ? "new" : "all"}
          onChange={(v) => setOnlyNew(v === "new")}
        />
      </div>
      <div ref={card} className={styles.card}>
        <div className={styles.bulk}>
          <input
            type="checkbox"
            className={styles.check}
            aria-label="Tout cocher"
            checked={allOn && selectable.length > 0}
            ref={(el) => {
              if (el) el.indeterminate = !allOn && selected.length > 0;
            }}
            onChange={() => setOff(allOn ? new Set(selectable) : new Set())}
          />
          <span className={`${styles.label} ${styles.count}`}>{`${selected.length} sélectionnés`}</span>
          <div className={styles.acts}>
            <span className={styles.small}>Version de tous</span>
            <Segmented<Version>
              label="Version de tous"
              options={VERSIONS}
              value={selected.every((id) => versionOf(id) === "full") && selected.length ? "full" : "tv"}
              onChange={(version) => void Promise.all(selected.map((id) => setTrack(id, { version })))}
            />
          </div>
          {accounts.length > 1 && (
            <Select
              label="Compte"
              labelled="hidden"
              className={styles.select}
              options={accounts.map((a) => ({ value: a.id, label: a.title }))}
              value={accountId ?? ""}
              onChange={(id) => {
                setAccountChoice(id);
                setTarget("");
                setPresent(new Set());
                void connect(id)
                  .then(refreshPlaylists)
                  .catch((e: unknown) => {
                    console.error(e);
                    useUi.getState().showToast(errorText(e), false);
                  });
              }}
            />
          )}
          {playlists ? (
            <Select
              label="Playlist"
              labelled="hidden"
              className={styles.select}
              options={playlists.map((p) => ({ value: p.id, label: p.title }))}
              value={chosenTarget}
              onChange={setTarget}
            />
          ) : (
            <button type="button" className={buttons.tool} onClick={() => void choosePlaylist()}>
              Choisir la playlist
            </button>
          )}
          <button
            type="button"
            className={buttons.primary}
            disabled={busy || !chosenTarget || selected.length === 0}
            onClick={() => void addAll()}
          >
            {`Ajouter les ${selected.length}`}
          </button>
        </div>
        {shown.map((id) => {
          const theme = byId.get(id);
          const isIn = present.has(id);
          const both = theme?.video.youtube && theme.video.youtubeFull;
          return (
            <SongRow
              key={id}
              theme={theme}
              off={isIn}
              note={isIn ? "déjà dans la playlist" : undefined}
              lead={
                <input
                  type="checkbox"
                  className={styles.check}
                  aria-label={theme?.song.title ?? id}
                  disabled={isIn}
                  checked={isIn || !off.has(id)}
                  onChange={() => {
                    const next = new Set(off);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    setOff(next);
                  }}
                />
              }
            >
              {!isIn && both && (
                <Segmented<Version>
                  label={`Version de ${theme.song.title}`}
                  options={VERSIONS}
                  value={versionOf(id)}
                  onChange={(version) => void setTrack(id, { version })}
                />
              )}
            </SongRow>
          );
        })}
      </div>
    </section>
  );
}
