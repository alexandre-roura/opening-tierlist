import { type ChangeEvent, type ReactNode, useRef, useState } from "react";
import { Link } from "react-router";
import { AutosaveRows } from "../autosave/AutosaveRows";
import { VOICE_CREDIT } from "../board/voices";
import type { UnseenSeries } from "../catalog/pool";
import { type Backup, backupFileName, exportBackup, parseBackup } from "../db/backup";
import { db } from "../db/db";
import { useTiers } from "../db/hooks";
import { importBackup, mergeImported, wipeTierList } from "../game/commands";
import type { Mode } from "../player/clip";
import { addressesOf, type Sending } from "../share/address";
import { SendDialog } from "../share/SendDialog";
import { useUi } from "../state/ui";
import buttons from "../ui/buttons.module.css";
import { usePageTitle } from "../ui/usePageTitle";
import { CLIENT_ID } from "../youtubeMusic/auth";
import { ImportDialog } from "./ImportDialog";
import { Segmented } from "./Segmented";
import styles from "./SettingsPage.module.css";
import { CLIP_LENS, type ClipLen, saveSetting } from "./settings";
import { useSettings } from "./useSettings";

const CLIP_OPTIONS = CLIP_LENS.map((n) => ({ value: n, label: `${n} s` }));
const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: "intro", label: "Intro" },
  { value: "clip", label: "Extrait" },
  { value: "full", label: "Complet" },
];
const UNSEEN_OPTIONS: { value: UnseenSeries; label: string }[] = [
  { value: "all", label: "Toutes" },
  { value: "classics", label: "Classiques seulement" },
];

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.set}>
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

async function download(): Promise<void> {
  const backup = await exportBackup();
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = backupFileName(new Date());
  document.body.append(a);
  a.click();
  a.remove();
  // Revoked once the click has handed the file to the browser.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const UNRECOGNIZED = "Fichier non reconnu";

/** A file that is not a backup, or one whose import fails (nothing written then): « Fichier non reconnu ». */
async function orUnrecognized(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (e) {
    console.error(e);
    useUi.getState().showToast(UNRECOGNIZED, false);
  }
}

export function SettingsPage() {
  usePageTitle("Paramètres");
  const settings = useSettings();
  const tiers = useTiers();
  const fileInput = useRef<HTMLInputElement>(null);
  /** The backup waiting for « Fusionner » or « Remplacer ». */
  const [chosen, setChosen] = useState<Backup | null>(null);
  const [sending, setSending] = useState<Sending | null>(null);

  const open = async (file: File) => {
    const backup = parseBackup(await file.text());
    if (!backup) useUi.getState().showToast(UNRECOGNIZED, false);
    // Nothing ranked here: nothing to merge with.
    else if ((await db.placements.count()) === 0) await importBackup(backup);
    else setChosen(backup);
  };
  const importWith = (run: (backup: Backup) => Promise<void>) => {
    if (chosen) void orUnrecognized(() => run(chosen));
    setChosen(null);
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    // Emptied at once: choosing the same file again fires `change` again.
    input.value = "";
    if (file) void orUnrecognized(() => open(file));
  };

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Paramètres</h1>

      <Section title="Partie">
        <Row label="Durée de l'extrait">
          <Segmented<ClipLen>
            label="Durée de l'extrait"
            options={CLIP_OPTIONS}
            value={settings?.clipLen}
            onChange={(n) => saveSetting("clipLen", n).catch(console.error)}
          />
        </Row>
        <Row label="Version au lancement">
          <Segmented<Mode>
            label="Version au lancement"
            options={MODE_OPTIONS}
            value={settings?.startMode}
            onChange={(m) => saveSetting("startMode", m).catch(console.error)}
          />
        </Row>
        <Row label="Séries non vues">
          <Segmented<UnseenSeries>
            label="Séries non vues"
            options={UNSEEN_OPTIONS}
            value={settings?.unseen}
            onChange={(u) => saveSetting("unseen", u).catch(console.error)}
          />
        </Row>
        <Row label="L'intro">
          <Link className={buttons.tool} to="/intro">
            Revoir l'intro
          </Link>
        </Row>
      </Section>

      <Section title="Tiers">
        <Row label={tiers?.map((t) => t.label).join(", ")}>
          <Link className={buttons.tool} to="/partie" state={{ editTiers: true }}>
            Modifier les tiers
          </Link>
        </Row>
      </Section>

      {CLIENT_ID && (
        <Section title="YouTube Music">
          <Row label="Playlists et signets">
            <Link className={buttons.tool} to="/youtube-music">
              Ouvrir
            </Link>
          </Row>
        </Section>
      )}

      <Section title="Sauvegarde">
        <Row label="Export / import">
          <div className={styles.acts}>
            <button type="button" className={buttons.tool} onClick={() => download().catch(console.error)}>
              Exporter
            </button>
            <button type="button" className={buttons.tool} onClick={() => fileInput.current?.click()}>
              Importer
            </button>
            <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={onFile} />
          </div>
        </Row>
        <AutosaveRows />
        <Row label="Autre appareil">
          <button
            type="button"
            className={buttons.tool}
            onClick={() =>
              exportBackup()
                .then((b) => setSending(addressesOf(b)))
                .catch(console.error)
            }
          >
            Envoyer
          </button>
        </Row>
        <Row label="Tout recommencer">
          <button type="button" className={buttons.tool} onClick={() => wipeTierList().catch(console.error)}>
            Tout effacer
          </button>
        </Row>
      </Section>

      <Section title="Crédits">
        <Row label="Voix">
          <span className={styles.credit}>
            VOICEVOX : <span lang="ja">{VOICE_CREDIT.join("、")}</span>
          </span>
        </Row>
      </Section>

      <ImportDialog
        backup={chosen}
        onClose={() => setChosen(null)}
        onMerge={() => importWith(mergeImported)}
        onReplace={() => importWith(importBackup)}
      />
      <SendDialog sending={sending} onClose={() => setSending(null)} />
    </main>
  );
}
