import { squeak } from "./squeak";
import hauOut from "./voices/hau-out.mp3";
import hauTap from "./voices/hau-tap.mp3";
import himariOut from "./voices/himari-out.mp3";
import himariTap from "./voices/himari-tap.mp3";
import kiritanOut from "./voices/kiritan-out.mp3";
import kiritanTap from "./voices/kiritan-tap.mp3";
import metanOut from "./voices/metan-out.mp3";
import metanTap from "./voices/metan-tap.mp3";
import soraOut from "./voices/sora-out.mp3";
import soraTap from "./voices/sora-tap.mp3";
import usagiOut from "./voices/usagi-out.mp3";
import usagiTap from "./voices/usagi-tap.mp3";
import zundamonOut from "./voices/zundamon-out.mp3";
import zundamonTap from "./voices/zundamon-tap.mp3";

/**
 * Little anime cries made with VOICEVOX, one voice per character, in the order of STICKERS (party.ts): tapped, then
 * sent up in the air. Each voice has its terms (docs/voix.md): check them before adding one, and keep the credit.
 */
const VOICES: readonly (readonly [string, string])[] = [
  [kiritanTap, kiritanOut],
  [zundamonTap, zundamonOut],
  [himariTap, himariOut],
  [usagiTap, usagiOut],
  [metanTap, metanOut],
  [hauTap, hauOut],
  [soraTap, soraOut],
];
/** Shown in Paramètres: the licence asks for it. */
export const VOICE_CREDIT = [
  "東北きりたん",
  "ずんだもん",
  "冥鳴ひまり",
  "中国うさぎ",
  "四国めたん",
  "雨晴はう",
  "九州そら",
];
/** The silence VOICEVOX leaves before the voice: skipped, so that it answers the tap. */
const LEAD_S = 0.12;
/** Played faster, so higher: about four semitones up. */
const PITCH = 1.25;

const loaded = new Map<string, HTMLAudioElement>();

/** Downloads them ahead: a tap must answer at once. */
export function preloadVoices(): void {
  for (const src of VOICES.flat()) {
    if (loaded.has(src)) continue;
    const audio = new Audio(src);
    audio.preload = "auto";
    audio.preservesPitch = false;
    audio.defaultPlaybackRate = PITCH;
    audio.playbackRate = PITCH;
    loaded.set(src, audio);
  }
}

/** The character's little cry; the squeak instead while its voice is not there. */
export function cry(voice: number, volume: number, out: boolean): void {
  const audio = loaded.get(VOICES[voice % VOICES.length]?.[out ? 1 : 0] ?? "");
  if (!audio || audio.error || audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
    squeak(voice, volume, out);
    return;
  }
  audio.volume = volume;
  audio.currentTime = LEAD_S;
  audio.play().catch(() => squeak(voice, volume, out));
}
