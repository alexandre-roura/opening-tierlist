import rawCatalog from "../../../catalog/catalog.json";
import type { Catalog, Theme } from "./types";

export function loadCatalog(raw: Catalog = rawCatalog as Catalog): {
  themes: Theme[];
  byId: Map<string, Theme>;
  aliases: Record<string, string>;
} {
  const byId = new Map(raw.themes.map((t) => [t.id, t]));
  return { themes: raw.themes, byId, aliases: raw.aliases };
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
