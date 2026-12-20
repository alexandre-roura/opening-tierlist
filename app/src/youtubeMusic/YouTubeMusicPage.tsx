import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { Theme } from "../catalog/types";
import { getCatalog } from "../db/actions";
import { usePlacements, useTiers } from "../db/hooks";
import type { TierDef } from "../domain/tiers";
import { Segmented } from "../settings/Segmented";
import { useUi } from "../state/ui";
import buttons from "../ui/buttons.module.css";
import { Check } from "../ui/Check";
import { usePageTitle } from "../ui/usePageTitle";
import type { YouTubeClient } from "./api";
import { preloadGis } from "./auth";
import { Bookmarks } from "./Bookmarks";
import { type Op, opsCost, targets, wanted } from "./plan";
import { Switch } from "./Switch";
import { connect, disconnect, errorText, refreshPlaylists, useYtSession } from "./session";
import { QUOTA_LIMIT, setOptions, setTrack, type Version } from "./store";
import {
  type ApplyResult,
  applyPlan,
  buildPlan,
  opKey,
  type PlanResult,
  type Progress,
  playlistUrl,
} from "./sync";
import { parseVideoId, useYtData } from "./useYtData";
import styles from "./YouTubeMusicPage.module.css";

type View =
  | { kind: "home" }
  | { kind: "preview"; plans: PlanResult[]; off: Set<string> }
  | { kind: "running"; progress: Progress; log: Op[] }
  | { kind: "done"; result: ApplyResult };

export const VERSION_OPTIONS: { value: Version; label: string }[] = [
  { value: "tv", label: "1 min 30" },
  { value: "full", label: "Complète" },
];
const SHORT_VERSIONS: { value: Version; label: string }[] = [
  { value: "tv", label: "1:30" },
  { value: "full", label: "Complète" },
];
const FILTERS = [
  { value: "all", label: "Tout" },
  { value: "add", label: "Ajouts" },
  { value: "remove", label: "Retraits" },
  { value: "move", label: "Déplacés" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;
const nf = new Intl.NumberFormat("fr-FR");
const when = (at: number) =>
  new Intl.DateTimeFormat("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" }).format(at);
const toast = (text: string) => useUi.getState().showToast(text, false);

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <span className={styles.label}>{label}</span>
      {children}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className={styles.section}>{title}</h2>
      <div className={styles.card}>{children}</div>
    </section>
  );
}

export function TierBadge({ tier }: { tier: TierDef | undefined }) {
  if (!tier) return null;
  return (
    <span className={styles.badge} style={{ "--c": `var(--tier-${tier.color})` } as CSSProperties}>
      {tier.label}
    </span>
  );
}

export function SongRow({
  theme,
  note,
  lead,
  children,
  off,
}: {
  theme: Theme | undefined;
  note?: ReactNode;
  /** Avant la vignette (case à cocher) ; `children` vont à droite. */
  lead?: ReactNode;
  children?: ReactNode;
  off?: boolean;
}) {
  return (
    <div className={styles.item} data-song={theme?.id} data-off={off || undefined}>
      {lead}
      <img className={styles.thumb} src={theme?.thumb} alt="" loading="lazy" />
      <div className={styles.song}>
        <b>{theme?.song.title ?? "?"}</b>
        <span className={styles.small}>
          {[[...new Set(theme?.song.artists)].join(", "), theme?.anime.titleFr ?? theme?.anime.title, note]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      {children}
    </div>
  );
}

export function YouTubeMusicPage() {
  usePageTitle("YouTube Music");
  const { byId } = getCatalog();
  const data = useYtData();
  const tiers = useTiers();
  const placements = usePlacements();
  const account = useYtSession((s) => s.account);
  const [view, setView] = useState<View>({ kind: "home" });
  const [busy, setBusy] = useState(false);
  const yt = useRef<YouTubeClient | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => preloadGis(), []);

  const tierById = useMemo(() => new Map((tiers ?? []).map((t) => [t.id, t])), [tiers]);
  const options = data?.options;
  const sent = useMemo(
    () => (tiers && options ? targets(tiers, options).flatMap((t) => t.tiers) : []),
    [tiers, options],
  );
  const inPlaylist = useMemo(() => {
    if (!tiers || !options || !placements || !data) return [];
    return targets(tiers, options).flatMap(
      (t) => wanted(t, placements, byId, data.tracks, options.version).wanted,
    );
  }, [tiers, options, placements, data, byId]);
  if (!data || !tiers || !options) return <main className={styles.page} />;

  const slots = targets(tiers, options);
  const firstPlaylist = slots.map((s) => data.playlists[s.slot]).find(Boolean);

  const client = async () => {
    yt.current = await connect();
    return yt.current;
  };

  const start = async () => {
    setBusy(true);
    try {
      const c = await client();
      const plans = await buildPlan(c, getCatalog().themes);
      if (options.alwaysPreview) setView({ kind: "preview", plans, off: new Set() });
      else await run(c, plans, () => true);
    } catch (e) {
      console.error(e);
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const run = async (c: YouTubeClient, plans: PlanResult[], keep: (slot: string, op: Op) => boolean) => {
    const controller = new AbortController();
    stop.current = controller;
    const log: Op[] = [];
    setView({ kind: "running", progress: { done: 0, total: 0, current: null }, log });
    try {
      const result = await applyPlan(
        c,
        plans,
        keep,
        (progress) => {
          if (progress.current) log.push(progress.current);
          setView({ kind: "running", progress, log: [...log] });
        },
        controller.signal,
      );
      setView({ kind: "done", result });
      await refreshPlaylists(c).catch(console.error);
    } catch (e) {
      console.error(e);
      toast(errorText(e));
      setView({ kind: "home" });
    }
  };

  const replan = async () => {
    if (!yt.current) return;
    setView({ kind: "preview", plans: await buildPlan(yt.current, getCatalog().themes), off: new Set() });
  };

  if (view.kind === "preview") {
    return (
      <Preview
        view={view}
        byId={byId}
        tierById={tierById}
        quota={data.quota}
        tracks={data.tracks}
        onChange={(off) => setView({ ...view, off })}
        onVersion={async (op, version) => {
          await setTrack(op.themeId, { version });
          await replan();
        }}
        onPaste={async (themeId, videoId) => {
          await setTrack(themeId, { custom: videoId });
          await replan();
        }}
        onCancel={() => setView({ kind: "home" })}
        onApply={() => {
          const c = yt.current;
          if (c) void run(c, view.plans, (slot, op) => !view.off.has(opKey(slot, op)));
        }}
      />
    );
  }

  if (view.kind === "running") {
    const { done, total } = view.progress;
    return (
      <main className={styles.page}>
        <h1 className={styles.title}>Synchronisation…</h1>
        <div className={`${styles.card} ${styles.pad}`}>
          <div className={styles.bar}>
            <span style={{ width: `${total ? (100 * done) / total : 0}%` }} />
          </div>
          <span className={styles.small}>{`${done} sur ${total}`}</span>
          <div>
            {view.log.map((op, i) => (
              <SongRow
                key={op.kind === "add" ? `a${op.videoId}` : `${op.kind}${op.item.itemId}`}
                theme={op.themeId ? byId.get(op.themeId) : undefined}
                note={op.kind === "add" ? "ajout" : op.kind === "remove" ? "retrait" : "déplacement"}
                lead={
                  <span className={styles.step} aria-hidden="true">
                    {i < done ? <Check /> : "…"}
                  </span>
                }
              />
            ))}
          </div>
          <button type="button" className={buttons.tool} onClick={() => stop.current?.abort()}>
            Arrêter
          </button>
        </div>
      </main>
    );
  }

  if (view.kind === "done") {
    const r = view.result;
    return (
      <main className={styles.page}>
        <h1 className={styles.title}>Playlist à jour</h1>
        <div className={`${styles.card} ${styles.pad}`}>
          <div className={styles.stats}>
            <div>
              <b>{`+${r.added}`}</b>
              <span className={styles.small}>{r.added > 1 ? "ajoutés" : "ajouté"}</span>
            </div>
            <div>
              <b>{`−${r.removed}`}</b>
              <span className={styles.small}>{r.removed > 1 ? "retirés" : "retiré"}</span>
            </div>
            <div>
              <b>{r.moved}</b>
              <span className={styles.small}>{r.moved > 1 ? "déplacés" : "déplacé"}</span>
            </div>
          </div>
          {r.skipped.map((id) => (
            <SongRow key={id} theme={byId.get(id)} note="vidéo introuvable sur YouTube" />
          ))}
          <span
            className={styles.small}
          >{`Quota du jour : ${nf.format(data.quota)} / ${nf.format(QUOTA_LIMIT)}`}</span>
          <div className={styles.acts} style={{ justifyContent: "flex-start" }}>
            {firstPlaylist && (
              <a
                className={buttons.primary}
                href={playlistUrl(firstPlaylist)}
                target="_blank"
                rel="noreferrer"
              >
                Ouvrir dans YouTube Music
              </a>
            )}
            <button type="button" className={buttons.tool} onClick={() => setView({ kind: "home" })}>
              Fermer
            </button>
          </div>
        </div>
      </main>
    );
  }

  const last = data.history[0];
  const mosaic = inPlaylist.slice(0, 4).map((w) => byId.get(w.themeId)?.thumb);
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>YouTube Music</h1>

      <div className={`${styles.card} ${styles.status}`}>
        <div className={styles.mosaic} aria-hidden="true">
          {mosaic.map((src, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: four fixed cells
            <img key={i} src={src} alt="" />
          ))}
        </div>
        <div className={styles.statusText}>
          <span className={styles.playlistName}>{slots.map((s) => s.title).join(" · ")}</span>
          <span className={`${styles.small} ${styles.meta}`}>
            <span>{plural(inPlaylist.length, "titre")}</span>
            <span>Privée</span>
            <span>{account ?? "Google non connecté"}</span>
          </span>
          {last && (
            <span className={styles.small}>
              {`Dernière synchro ${when(last.at)} · +${last.added} −${last.removed}`}
            </span>
          )}
        </div>
        <div className={styles.actions}>
          <button type="button" className={buttons.primary} disabled={busy} onClick={() => void start()}>
            {busy ? "Connexion…" : "Synchroniser"}
          </button>
          {firstPlaylist && (
            <a className={buttons.tool} href={playlistUrl(firstPlaylist)} target="_blank" rel="noreferrer">
              Ouvrir dans YouTube Music
            </a>
          )}
        </div>
      </div>

      <Section title="Contenu">
        <Row label="Tiers">
          {/* biome-ignore lint/a11y/useSemanticElements: a row of toggle buttons */}
          <div className={styles.tiers} role="group" aria-label="Tiers">
            {tiers.map((t) => (
              <button
                key={t.id}
                type="button"
                className={styles.tier}
                style={{ "--c": `var(--tier-${t.color})` } as CSSProperties}
                aria-pressed={sent.includes(t.id)}
                onClick={() => {
                  const next = sent.includes(t.id) ? sent.filter((x) => x !== t.id) : [...sent, t.id];
                  if (next.length) void setOptions({ tiers: next });
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </Row>
        <Row label="Playlists">
          <Segmented
            label="Playlists"
            options={[
              { value: "one", label: "Une seule" },
              { value: "tier", label: "Une par tier" },
            ]}
            value={options.perTier ? "tier" : "one"}
            onChange={(v) => void setOptions({ perTier: v === "tier" })}
          />
        </Row>
        <Row label="Version ajoutée">
          <Segmented
            label="Version ajoutée"
            options={VERSION_OPTIONS}
            value={options.version}
            onChange={(version) => void setOptions({ version })}
          />
        </Row>
        <Row label="Ordre">
          <Segmented
            label="Ordre"
            options={[
              { value: "tiers", label: "Comme la tier list" },
              { value: "added", label: "Date d'ajout" },
            ]}
            value={options.keepOrder ? "tiers" : "added"}
            onChange={(v) => void setOptions({ keepOrder: v === "tiers" })}
          />
        </Row>
      </Section>

      <Section title="Synchronisation">
        <Row label="Après chaque classement">
          <Switch
            label="Après chaque classement"
            on={options.autoSync}
            onChange={(autoSync) => void setOptions({ autoSync })}
          />
        </Row>
        <Row label="Retirer ceux qui descendent">
          <Switch
            label="Retirer ceux qui descendent"
            on={options.removeDemoted}
            onChange={(removeDemoted) => void setOptions({ removeDemoted })}
          />
        </Row>
        <Row label="Toujours montrer l'aperçu">
          <Switch
            label="Toujours montrer l'aperçu"
            on={options.alwaysPreview}
            onChange={(alwaysPreview) => void setOptions({ alwaysPreview })}
          />
        </Row>
        <Row label="Quota du jour">
          <div className={styles.acts}>
            <div className={styles.meter}>
              <span style={{ width: `${Math.min(100, (100 * data.quota) / QUOTA_LIMIT)}%` }} />
            </div>
            <span className={styles.small}>{`${nf.format(data.quota)} / ${nf.format(QUOTA_LIMIT)}`}</span>
          </div>
        </Row>
      </Section>

      <Bookmarks data={data} tierById={tierById} client={client} />

      {data.history.length > 0 && (
        <Section title="Historique">
          {data.history.map((h) => (
            <Row key={h.at} label={<span className={styles.small}>{when(h.at)}</span>}>
              <span className={styles.small}>
                {[
                  `+${h.added}`,
                  h.removed ? `−${h.removed}` : "",
                  h.moved ? `${h.moved} déplacés` : "",
                  h.created ? "playlist créée" : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </Row>
          ))}
        </Section>
      )}

      {account && (
        <div className={styles.acts} style={{ justifyContent: "flex-start" }}>
          <button type="button" className={buttons.tool} onClick={() => void disconnect()}>
            Se déconnecter de Google
          </button>
        </div>
      )}
    </main>
  );
}

function Preview({
  view,
  byId,
  tierById,
  quota,
  tracks,
  onChange,
  onVersion,
  onPaste,
  onCancel,
  onApply,
}: {
  view: Extract<View, { kind: "preview" }>;
  byId: ReadonlyMap<string, Theme>;
  tierById: ReadonlyMap<string, TierDef>;
  quota: number;
  tracks: Record<string, { version?: Version; custom?: string }>;
  onChange(off: Set<string>): void;
  onVersion(op: Extract<Op, { kind: "add" }>, version: Version): Promise<void>;
  onPaste(themeId: string, videoId: string): Promise<void>;
  onCancel(): void;
  onApply(): void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [paste, setPaste] = useState<Record<string, string>>({});
  const all = view.plans.flatMap((p) => p.ops.map((op) => ({ slot: p.slot, op, key: opKey(p.slot, op) })));
  const chosen = all.filter((x) => !view.off.has(x.key));
  const count = (k: Op["kind"]) => all.filter((x) => x.op.kind === k).length;
  const toggle = (key: string) => {
    const off = new Set(view.off);
    if (off.has(key)) off.delete(key);
    else off.add(key);
    onChange(off);
  };
  const missing = [...new Set(view.plans.flatMap((p) => p.missing))];
  const groups: { kind: Op["kind"]; title: string }[] = [
    { kind: "add", title: "À ajouter" },
    { kind: "remove", title: "À retirer" },
    { kind: "move", title: "À déplacer" },
  ];
  const tierOf = (op: Op) => (op.kind === "add" ? tierById.get(op.tier) : undefined);

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <h1 className={styles.title}>Aperçu</h1>
        <span className={styles.small}>
          {`≈ ${nf.format(opsCost(chosen.map((x) => x.op)))} unités de quota sur ${nf.format(QUOTA_LIMIT - quota)} restantes`}
        </span>
      </div>
      <Segmented<Filter>
        label="Changements"
        options={FILTERS.map((f) => ({
          value: f.value,
          label: `${f.label} · ${f.value === "all" ? all.length : count(f.value)}`,
        }))}
        value={filter}
        onChange={setFilter}
      />
      {all.length === 0 && missing.length === 0 && <p>Playlist déjà à jour</p>}
      {groups
        .filter((g) => (filter === "all" || filter === g.kind) && count(g.kind) > 0)
        .map((g) => (
          <Section key={g.kind} title={g.title}>
            {all
              .filter((x) => x.op.kind === g.kind)
              .map(({ op, key, slot }) => {
                const theme = op.themeId ? byId.get(op.themeId) : undefined;
                const note =
                  op.kind === "move"
                    ? `${op.from + 1}ᵉ → ${op.position + 1}ᵉ`
                    : op.kind === "remove"
                      ? op.reason === "duplicate"
                        ? "en double"
                        : "n'est plus dans les tiers envoyés"
                      : view.plans.length > 1
                        ? view.plans.find((p) => p.slot === slot)?.title
                        : undefined;
                const both =
                  theme?.video.youtube && theme.video.youtubeFull && !tracks[op.themeId ?? ""]?.custom;
                return (
                  <SongRow
                    key={key}
                    theme={theme}
                    note={note}
                    off={view.off.has(key)}
                    lead={
                      <input
                        type="checkbox"
                        className={styles.check}
                        aria-label={theme?.song.title ?? "Vidéo"}
                        checked={!view.off.has(key)}
                        onChange={() => toggle(key)}
                      />
                    }
                  >
                    <TierBadge tier={tierOf(op)} />
                    {op.kind === "add" && both && (
                      <Segmented
                        label={`Version de ${theme?.song.title}`}
                        options={SHORT_VERSIONS}
                        value={op.videoId === theme?.video.youtubeFull ? "full" : "tv"}
                        onChange={(v) => void onVersion(op, v)}
                      />
                    )}
                  </SongRow>
                );
              })}
          </Section>
        ))}
      {missing.length > 0 && filter === "all" && (
        <Section title="Sans vidéo YouTube">
          {missing.map((id) => (
            <SongRow key={id} theme={byId.get(id)}>
              <input
                className={styles.paste}
                placeholder="Lien YouTube"
                aria-label={`Lien YouTube pour ${byId.get(id)?.song.title}`}
                value={paste[id] ?? ""}
                onChange={(e) => setPaste({ ...paste, [id]: e.target.value })}
              />
              <button
                type="button"
                className={buttons.tool}
                disabled={!parseVideoId(paste[id] ?? "")}
                onClick={() => {
                  const v = parseVideoId(paste[id] ?? "");
                  if (v) void onPaste(id, v);
                }}
              >
                Choisir
              </button>
            </SongRow>
          ))}
        </Section>
      )}
      <div className={styles.acts}>
        <button type="button" className={buttons.tool} onClick={onCancel}>
          Annuler
        </button>
        <button type="button" className={buttons.primary} disabled={chosen.length === 0} onClick={onApply}>
          {`Appliquer ${plural(chosen.length, "changement")}`}
        </button>
      </div>
    </main>
  );
}
