import type { RawSignals, RawTheme, Weights } from "./model.ts";

/** Signal AnimeThemes : rang de l'opening dans son anime, plus un bonus de qualité vidéo. */
export function animeThemesSignal(theme: Pick<RawTheme, "sequence" | "hasNc" | "maxResolution">): number {
  const rank = 1 / (1 + 0.25 * (Math.max(1, theme.sequence) - 1));
  const quality = (theme.hasNc ? 0.5 : 0) + (theme.maxResolution >= 1080 ? 0.5 : 0);
  return 0.85 * rank + 0.15 * quality;
}

/** log10 puis normalisation min-max sur les valeurs présentes ; `undefined` reste absent. */
export function normalizeLog(values: Array<number | undefined>): Array<number | undefined> {
  const logs = values.map((v) => (v !== undefined && v > 0 ? Math.log10(v) : undefined));
  const present = logs.filter((v): v is number => v !== undefined);
  if (present.length === 0) return logs;
  const min = Math.min(...present);
  const max = Math.max(...present);
  return logs.map((v) => (v === undefined ? undefined : max === min ? 1 : (v - min) / (max - min)));
}

export type Scorable = {
  theme: Pick<RawTheme, "sequence" | "hasNc" | "maxResolution" | "playlists">;
  raw: RawSignals;
};

/** Score combiné entre 0 et 1 ; les signaux manquants sont retirés de la moyenne pondérée. */
export function computeScores(items: Scorable[], weights: Weights): number[] {
  const yt = normalizeLog(items.map((i) => i.raw.youtubeViews));
  const al = normalizeLog(items.map((i) => i.raw.anilistPopularity));
  const mal = normalizeLog(items.map((i) => i.raw.malMembers));
  // AnimeThemes : nombre de playlists (popularité chez leurs utilisateurs), complété par rang et qualité.
  const playlists = normalizeLog(items.map((i) => (i.theme.playlists ?? 0) + 1));
  const at = items.map((item, i) => {
    const base = animeThemesSignal(item.theme);
    const pl = playlists[i];
    return item.theme.playlists === undefined || pl === undefined ? base : 0.7 * pl + 0.3 * base;
  });
  return items.map((_item, i) => {
    const parts: Array<[number | undefined, number]> = [
      [yt[i], weights.yt],
      [al[i], weights.al],
      [mal[i], weights.mal],
      [at[i], weights.at],
    ];
    let sum = 0;
    let total = 0;
    for (const [value, weight] of parts) {
      if (value === undefined || weight <= 0) continue;
      sum += value * weight;
      total += weight;
    }
    return total === 0 ? 0 : sum / total;
  });
}
