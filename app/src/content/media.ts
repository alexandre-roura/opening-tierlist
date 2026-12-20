import coherenceClip from "./assets/coherence.mp4";
import coherence from "./assets/coherence.webp";
import emotions from "./assets/emotions.webp";
import musicalite from "./assets/musicalite.webp";
import trigger from "./assets/trigger.webp";
import visuel from "./assets/visuel.webm";

/** The criteria's media are in the repo (agreed on 2026-12-20); the others stay remote (Tenor). */
export type Media =
  /** `whole`: shown entire (a portrait image), the frame around it. */
  | { kind: "image"; src: string; label: string; whole?: boolean }
  /** Muted YouTube clip looped from `start` to `end` (seconds) through the IFrame API. */
  | { kind: "youtube"; videoId: string; start: number; end: number; label: string }
  /** Muted video looped from `start` to `end` (seconds); no `#t=` fragment in `src`. */
  | { kind: "video"; src: string; start: number; end: number; label: string };

/** A whole video with its sound, looped, for the slideshow. */
export type Clip = { src: string; label: string };

/** `clip`: what the slideshow plays in place of `media`. */
export type Criterion = {
  n: 1 | 2 | 3 | 4 | 5;
  title: string;
  /** The name used while rating (« Musicalité »). */
  short: string;
  media: Media | null;
  clip?: Clip;
  description?: string;
};

/** Embed URL for the IFrame API: muted, start/end bounds, no `loop=1&playlist` (it restarts at 0). */
export function youtubeEmbedUrl(m: { videoId: string; start: number; end: number }): string {
  return `https://www.youtube-nocookie.com/embed/${m.videoId}?autoplay=1&mute=1&controls=0&start=${m.start}&end=${m.end}&playsinline=1&rel=0&enablejsapi=1`;
}

export const CRITERIA: readonly Criterion[] = [
  {
    n: 1,
    title: "La musicalité",
    short: "Musicalité",
    media: {
      kind: "image",
      src: musicalite,
      label: "K-On!, le groupe qui joue",
    },
  },
  {
    n: 2,
    title: "Les émotions",
    short: "Émotions",
    media: {
      kind: "image",
      src: emotions,
      label: "Zidane, « c'est les émotions »",
    },
  },
  {
    n: 3,
    title: "Le trigger, l'intro",
    short: "Trigger",
    media: {
      kind: "image",
      src: trigger,
      label: "Bunny Girl Senpai, Mai et Sakuta",
    },
  },
  {
    n: 4,
    title: "Le visuel",
    short: "Visuel",
    media: {
      kind: "video",
      src: visuel,
      start: 0,
      end: 14.5,
      label: "Les Carnets de l'apothicaire, opening",
    },
  },
  {
    n: 5,
    title: "La cohérence avec son anime",
    short: "Cohérence",
    media: { kind: "image", src: coherence, label: "Pikachu, puis Dracaufeu", whole: true },
    clip: { src: coherenceClip, label: "Pikachu, puis Dracaufeu" },
  },
];

export const POPUP_MEDIA: { never: Media; already: Media } = {
  never: {
    kind: "image",
    src: "https://media.tenor.com/dGx7QjIRZ7wAAAAd/me-and-bro-celebrating.gif",
    label: "Squid Game, joueurs qui célèbrent",
  },
  already: {
    kind: "image",
    src: "https://media.tenor.com/RjDeK3TpvXIAAAAd/squid-game-i%27ve-played-these-games-before.gif",
    label: "Squid Game, Gi-hun dans la foule",
  },
};
