import type { YoutubeHit } from "./sources/youtube.ts";

export type { Catalog, Theme } from "../../app/src/catalog/types.ts";

/** Anime tel que vu par AniList. */
export type AnimeInfo = {
  anilistId: number;
  malId?: number;
  titleRomaji: string;
  titleEnglish?: string;
  popularity: number;
  year?: number;
  format?: string;
  cover: string;
  relations: Array<{ type: string; anilistId: number }>;
};

/** Opening tel que vu par AnimeThemes. */
export type RawTheme = {
  id: string;
  anilistId: number;
  /** Nom de l'anime chez AnimeThemes (titre affiché). */
  animeName: string;
  sequence: number;
  songTitle: string;
  artists: string[];
  year?: number;
  /** Absente pour un opening écrit à la main (`manual`), dont la vidéo est `youtube`. */
  videoUrl?: string;
  youtube?: string;
  /** Autres fichiers du même opening, du plus proche au plus lointain. */
  alternates?: string[];
  hasNc: boolean;
  maxResolution: number;
  /** Nombre de playlists AnimeThemes qui contiennent cet opening (signal de popularité). */
  playlists?: number;
};

/** Valeurs brutes de popularité ; absentes quand la source n'a rien donné. */
export type RawSignals = {
  youtubeViews?: number;
  anilistPopularity?: number;
  malMembers?: number;
};

export type Candidate = {
  theme: RawTheme;
  anime: AnimeInfo;
  franchise: string;
  /** Joueurs qui connaissent la franchise (ou l'anime, selon seenByFranchise). */
  seenBy: string[];
  /** Joueurs qui ont vu cette saison précise. */
  seasonSeenBy?: string[];
  raw: RawSignals;
  score: number;
  /** Vidéos YouTube qui correspondent à l'opening, de la plus vue à la moins vue. */
  youtubeMatches?: YoutubeHit[];
};

export type Weights = { yt: number; al: number; mal: number; at: number };
export const DEFAULT_WEIGHTS: Weights = { yt: 0.45, al: 0.2, mal: 0.2, at: 0.15 };
