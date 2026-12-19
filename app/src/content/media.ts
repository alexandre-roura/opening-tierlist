/** Remote media only (Tenor, YouTube nocookie, AnimeThemes): nothing is downloaded into the repo. */
export type Media =
  | { kind: "image"; src: string; label: string }
  /** Muted YouTube clip looped from `start` to `end` (seconds) through the IFrame API. */
  | { kind: "youtube"; videoId: string; start: number; end: number; label: string }
  /** Muted video looped from `start` to `end` (seconds); no `#t=` fragment in `src`. */
  | { kind: "video"; src: string; mirror?: string; start: number; end: number; label: string };

export type Criterion = { n: 1 | 2 | 3 | 4 | 5; title: string; media: Media | null; description?: string };

/** Embed URL for the IFrame API: muted, start/end bounds, no `loop=1&playlist` (it restarts at 0). */
export function youtubeEmbedUrl(m: { videoId: string; start: number; end: number }): string {
  return `https://www.youtube-nocookie.com/embed/${m.videoId}?autoplay=1&mute=1&controls=0&start=${m.start}&end=${m.end}&playsinline=1&rel=0&enablejsapi=1`;
}

export const CRITERIA: readonly Criterion[] = [
  {
    n: 1,
    title: "La musicalité",
    media: {
      kind: "image",
      src: "https://media.tenor.com/Ldo8K8OS9T4AAAAd/k-on.gif",
      label: "K-On!, le groupe qui joue",
    },
  },
  {
    n: 2,
    title: "Les émotions",
    media: {
      kind: "image",
      src: "https://media.tenor.com/cdkTE6EwKFAAAAAd/zidane-c%27est-les-%C3%A9motions.gif",
      label: "Zidane, « c'est les émotions »",
    },
  },
  {
    n: 3,
    title: "Le trigger, l'intro",
    media: {
      kind: "image",
      src: "https://media.tenor.com/XztwMF83LlIAAAAd/mai-headpats.gif",
      label: "Bunny Girl Senpai, Mai et Sakuta",
    },
  },
  {
    n: 4,
    title: "Le visuel",
    media: {
      kind: "video",
      src: "https://v.animethemes.moe/KusuriyaNoHitorigoto-OP1-NCBD1080.webm",
      mirror: "KusuriyaNoHitorigoto-OP1",
      start: 58,
      end: 72.5,
      label: "Les Carnets de l'apothicaire, opening",
    },
  },
  { n: 5, title: "La cohérence avec son anime", media: null },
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
