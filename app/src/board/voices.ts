import { squeak } from "./squeak";

/**
 * Essai : de petites voix d'anime de synthèse (VOICEVOX, crédit à afficher), lues chez tts.quest. Les adresses peuvent
 * disparaître : à remplacer par des fichiers de l'app avant toute mise en ligne.
 * Par personnage, dans l'ordre de STICKERS (party.ts) : tapé, puis envoyé en l'air.
 */
const VOICES: readonly (readonly [string, string])[] = [
  // VOICEVOX:もち子(cv 明日葉よもぎ) : きゃっ, きゃああっ
  [
    "audio2/1f4da8d6e420916ea7720ac64382b4b2b456c3f32e823717f94fd631118bea6e",
    "audio2/423427fc68e1554934bb449b2d36efd98a7c10694708fb42aca327da74fe181f",
  ],
  // VOICEVOX:ずんだもん : うにゃっ, うにゃああっ
  [
    "audio1/00bae5604f16eefc2c69f041aed1a44b6e05537bf1a97de35f3417cfc17a7c00",
    "audio2/a48c9c6c2672d606c8330836698538a1ebb2fabdf12e5e4d84bed484a4dffb63",
  ],
  // VOICEVOX:冥鳴ひまり : わっ, わああっ
  [
    "audio2/a2435a519d8e8cbfaa245356c7b16137c934de30a39593d5d81f89696d004f84",
    "audio2/662459462107105f9d47e57db26992dd1859ca044148c6cb13d7b6032bd6a4ed",
  ],
  // VOICEVOX:春日部つむぎ : えっ, うわあああっ
  [
    "audio2/35990388aa1f7e502e00baeb833ad11bd32b959a09d169b7c88be75baeb30600",
    "audio1/fdae98075027db9088efd83262848485d9efa8add864fdd8fa8bcc3099ea8e6e",
  ],
  // VOICEVOX:四国めたん : ひゃあっ, ひゃああっ
  [
    "audio2/73e9f04074756f76ad5835e797bd05290580ae6d41d20d8ad64d8fcee618e058",
    "audio1/4628c316ee55e5fa59f4cfd7b0f44759dcd24d591d4ea44b043afcfc7c5c9877",
  ],
  // VOICEVOX:雨晴はう : あれっ, あれええっ
  [
    "audio1/993f16f506182c73d0b16f5994aea4220ffd0ca650fb9060ec73cce969e7afc1",
    "audio2/efe8251b89f48303d8d4c9903863a9584f167cc913098d9d07d8c0d78ae37bcc",
  ],
  // VOICEVOX:九州そら : きゃっ, きゃああっ
  [
    "audio1/f0ab0d583c22a340a78412a0d9ecf44bc3bce3bd72f259c0888f9e2f77edfa24",
    "audio2/91f7240856563bd398395c00cf1c7ba69ea5085db2c4f9753777ff485e535031",
  ],
];
/** The silence VOICEVOX leaves before the voice: skipped, so that it answers the tap. */
const LEAD_S = 0.12;
/** Played faster, so higher: about five semitones up. */
const PITCH = 1.33;

const loaded = new Map<string, HTMLAudioElement>();

/** Downloads them ahead: a tap must answer at once. */
export function preloadVoices(): void {
  for (const id of VOICES.flat()) {
    if (loaded.has(id)) continue;
    const [host, name] = id.split("/");
    const audio = new Audio(`https://${host}.tts.quest/v1/data/${name}/audio.mp3`);
    audio.preload = "auto";
    audio.preservesPitch = false;
    audio.defaultPlaybackRate = PITCH;
    audio.playbackRate = PITCH;
    loaded.set(id, audio);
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
