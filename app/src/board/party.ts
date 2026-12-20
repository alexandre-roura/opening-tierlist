import { db } from "../db/db";
import { readSettings } from "../settings/settings";
import { reducedMotion } from "../ui/media";
import { mirrorClip } from "./clip";
import { gather } from "./crowd";
import styles from "./party.module.css";
import { playSky, SHOW_MS } from "./sky";
import { cry, preloadVoices } from "./voices";

/** Dancing anime stickers (transparent), loaded from Tenor like the start dialog's GIFs. The first ones fit a phone. */
const STICKERS = [
  "https://media.tenor.com/b46GRzAmGeYAAAAm/chika-dance.webp",
  "https://media.tenor.com/KVvbMEs_8a8AAAAm/umaru-party-anime-girl.webp",
  "https://media.tenor.com/6mTiVuQDgacAAAAm/happy-dance.webp",
  "https://media.tenor.com/qXqUKrNuP8MAAAAm/anya-yaya.webp",
  "https://media.tenor.com/34ruH--QN5oAAAAm/shake-bocchi-the-rock.webp",
  "https://media.tenor.com/_n7-7ifNhhoAAAAm/azumanga-daioh-osaka.webp",
  "https://media.tenor.com/STBXSVflTdcAAAAm/rem-rotating-the-finger.webp",
];
const ON_PHONE = 3;
/** The night goes (`data-day` in the CSS). */
const DAWN_MS = 900;

/** Downloads the stickers and their voices ahead, so that they are there when the board is complete. */
export function preloadParty(): HTMLImageElement[] {
  if (!muteForced()) preloadVoices();
  return STICKERS.slice(0, innerWidth < 860 ? ON_PHONE : undefined).map((src) => {
    const img = new Image();
    img.alt = "";
    img.src = src;
    return img;
  });
}

const muteForced = () => new URLSearchParams(location.search).has("mute");

/** At the player's volume, and silent with it. */
async function onHit(voice: number, out: boolean): Promise<void> {
  if (muteForced()) return;
  const { sound } = readSettings(await db.settings.toArray());
  if (!sound.muted) cry(voice, sound.volume, out);
}

let end: (() => void) | null = null;

/**
 * Night falls on the page, the clip playing across the sky: fireworks, then petals, and the characters at the bottom.
 * A press elsewhere than on the player's video brings the day back; the characters stay to be played with. Escape, or leaving the page, ends it all.
 */
export function playParty(images: HTMLImageElement[], board: Element): void {
  if (reducedMotion()) return;
  end?.();
  const html = document.documentElement;
  const root = document.createElement("div");
  root.className = styles.party as string;
  root.dataset.party = "";
  root.setAttribute("aria-hidden", "true");
  const night = document.createElement("div");
  night.className = styles.night as string;
  const clip = document.createElement("canvas");
  clip.className = styles.clip as string;
  night.append(clip);
  const light = document.createElement("canvas");
  light.className = styles.sky as string;
  const petals = document.createElement("canvas");
  petals.className = styles.sky as string;
  root.append(light, petals);
  document.body.append(night, root);
  html.dataset.night = "";

  const stopFireworks = playSky(light, petals);
  const stopClip = mirrorClip(clip);
  const stopSky = () => {
    stopFireworks();
    stopClip();
  };
  let dark = true;
  let empty = false;
  let clearing: ReturnType<typeof setTimeout> | undefined;
  const dawn = () => {
    if (clearing) return;
    for (const el of [night, light, petals]) el.dataset.day = "";
    delete html.dataset.clip;
    clearing = setTimeout(() => {
      stopSky();
      for (const el of [night, light, petals]) el.remove();
      delete html.dataset.night;
      dark = false;
      if (empty) remove();
    }, DAWN_MS);
  };
  const dusk = setTimeout(dawn, SHOW_MS);
  const remove = () => {
    clearInterval(watch);
    clearTimeout(dusk);
    clearTimeout(clearing);
    stopSky();
    removeEventListener("pointerdown", onPress, true);
    removeEventListener("keydown", onKey, true);
    delete html.dataset.night;
    delete html.dataset.clip;
    night.remove();
    root.remove();
    end = null;
  };
  const onPress = (e: Event) => {
    const on = e.target instanceof Element ? e.target : null;
    if (!on || (!root.contains(on) && !on.closest("[data-frame]"))) dawn();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    dawn();
    dismiss();
  };
  addEventListener("pointerdown", onPress, true);
  addEventListener("keydown", onKey, true);
  const watch = setInterval(() => {
    if (!board.isConnected) remove();
  }, 300);
  end = remove;
  // Not there in time (slow or no network): the others dance without it.
  const ready = images.filter((img) => img.complete && img.naturalWidth > 0);
  const dismiss = gather(root, ready, {
    onHit: (voice, out) => onHit(voice, out).catch(console.error),
    onEmpty: () => {
      empty = true;
      if (!dark) remove();
    },
  });
}
