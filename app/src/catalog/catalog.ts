import rawCatalog from "../../../catalog/catalog.json";
import type { Catalog, Theme } from "./types";

// Vignettes produites par le pipeline : `thumbs/<id>.webp` dans le catalogue, servies par Vite.
const localThumbs = import.meta.glob<string>("../../../catalog/thumbs/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

export function resolveThumb(theme: Theme, files: Record<string, string> = localThumbs): string {
  if (!theme.thumb.startsWith("thumbs/")) return theme.thumb;
  return files[`../../../catalog/${theme.thumb}`] ?? theme.anime.cover;
}

export function loadCatalog(
  raw: Catalog = rawCatalog as Catalog,
  files: Record<string, string> = localThumbs,
): {
  themes: Theme[];
  byId: Map<string, Theme>;
  aliases: Record<string, string>;
} {
  const themes = raw.themes.map((t) => ({ ...t, thumb: resolveThumb(t, files) }));
  const byId = new Map(themes.map((t) => [t.id, t]));
  return { themes, byId, aliases: raw.aliases };
}

export function resolveId(id: string, aliases: Record<string, string>): string {
  const seen = new Set<string>();
  let current = id;
  while (Object.hasOwn(aliases, current)) {
    if (seen.has(current)) return current;
    seen.add(current);
    current = aliases[current] as string;
  }
  return current;
}
