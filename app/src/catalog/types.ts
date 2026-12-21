export type Theme = {
  id: string;
  kind: "OP" | "ED";
  anime: {
    title: string;
    titleFr?: string;
    anilistId: number;
    malId?: number;
    franchise: string;
    cover: string;
  };
  song: { title: string; artists: string[] };
  sequence: number;
  year: number;
  /**
   * `url` : fichier AnimeThemes, absent pour un opening écrit à la main (sa vidéo est alors `youtube`) ;
   * `alternates` : autres fichiers du même opening, essayés si `url` ne se charge pas ; `youtube` : id d'un clip
   * YouTube intégrable, essayé ensuite, avant la piste audio seule ; `youtubeFull` : la chanson complète sur YouTube
   * (playlist YouTube Music, version « Complète »).
   */
  video: { url?: string; alternates?: string[]; youtube?: string; youtubeFull?: string; duration?: number };
  highlight: { start: number; source: "default" | "heatmap" | "audio" | "manual" };
  thumb: string;
  popularity: { anilist: number; youtubeViews?: number; score: number };
  /** Lot de construction du pipeline : jamais montré ni utilisé par l'app. */
  wave: number;
  /** Joueurs qui ont vu cette saison. */
  seenBy?: string[];
  /** Joueurs qui ont vu au moins une saison de la franchise. */
  franchiseSeenBy?: string[];
  /** Classique : gardé même si personne n'a vu la série (`classics` de pipeline/curation.yaml). */
  classic?: true;
};

export type Catalog = {
  schemaVersion: 1;
  generatedAt: string;
  waves: number[];
  aliases: Record<string, string>;
  themes: Theme[];
};
