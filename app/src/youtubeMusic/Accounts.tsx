import { useState } from "react";
import { Segmented } from "../settings/Segmented";
import { useUi } from "../state/ui";
import buttons from "../ui/buttons.module.css";
import { addAccount, connect, disconnect, errorText, refreshPlaylists, useYtSession } from "./session";
import { setOptions } from "./store";
import { Row, Section } from "./YouTubeMusicPage";
import styles from "./YouTubeMusicPage.module.css";

const toast = (text: string) => useUi.getState().showToast(text, false);

/** « Nouvelle playlist » d'un compte : le nom, puis Créer (privée). */
function NewPlaylist({ accountId }: { accountId: string }) {
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const create = async () => {
    const title = name?.trim();
    if (!title) return;
    setBusy(true);
    try {
      const yt = await connect(accountId);
      await yt.createPlaylist(title);
      await refreshPlaylists(yt);
      setName(null);
      toast(`Playlist « ${title} » créée`);
    } catch (e) {
      console.error(e);
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (name === null)
    return (
      <button type="button" className={buttons.tool} onClick={() => setName("")}>
        + Nouvelle playlist
      </button>
    );
  return (
    <span className={styles.acts}>
      <input
        className={styles.paste}
        aria-label="Nom de la playlist"
        placeholder="Nom"
        // biome-ignore lint/a11y/noAutofocus: opened by a click to type the name
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void create();
          if (e.key === "Escape") setName(null);
        }}
      />
      <button
        type="button"
        className={buttons.tool}
        disabled={busy || !name.trim()}
        onClick={() => void create()}
      >
        Créer
      </button>
    </span>
  );
}

/**
 * Les comptes Google connectés (restent connectés au rechargement) : un de plus, la nouvelle playlist de chacun, la
 * déconnexion, et le compte de la synchro quand il y en a plusieurs.
 */
export function Accounts({ syncId }: { syncId: string | undefined }) {
  const accounts = useYtSession((s) => s.accounts);
  const playlists = useYtSession((s) => s.playlists);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    setBusy(true);
    try {
      await refreshPlaylists(await addAccount());
    } catch (e) {
      console.error(e);
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Comptes Google">
      {accounts.map((a) => {
        const list = playlists[a.id];
        return (
          <Row
            key={a.id}
            label={
              <span className={styles.song}>
                <b>{a.title}</b>
                <span className={styles.small}>
                  {[a.email, list ? `${list.length} playlists` : null].filter(Boolean).join(" · ")}
                </span>
              </span>
            }
          >
            <span className={styles.acts}>
              <NewPlaylist accountId={a.id} />
              <button
                type="button"
                className={buttons.tool}
                aria-label={`Déconnecter ${a.title}`}
                onClick={() => void disconnect(a.id)}
              >
                Se déconnecter
              </button>
            </span>
          </Row>
        );
      })}
      {accounts.length > 1 && (
        <Row label="Synchro sur">
          <Segmented<string>
            label="Synchro sur"
            options={accounts.map((a) => ({ value: a.id, label: a.title }))}
            value={syncId}
            onChange={(account) => void setOptions({ account })}
          />
        </Row>
      )}
      <Row label={accounts.length ? "Un autre compte" : "Aucun compte connecté"}>
        <button type="button" className={buttons.tool} disabled={busy} onClick={() => void add()}>
          {busy ? "Connexion…" : "+ Connecter un compte Google"}
        </button>
      </Row>
    </Section>
  );
}
