import type { Catalog, Theme } from "./model.ts";

export type MergeInput = {
  previous: Catalog;
  wave: number;
  built: Theme[];
  retire: string[];
  aliases: Record<string, string>;
  generatedAt: string;
  /** Qui a vu l'anime d'un opening déjà publié ; absent : `seenBy` des vagues antérieures inchangé. */
  seenBy?: (theme: Theme) => string[];
};

export type MergeDiff = { added: string[]; removed: string[]; changed: string[]; kept: string[] };

export class MergeError extends Error {}

/**
 * Fusionne la vague construite avec le catalogue publié.
 * - Les vagues antérieures gardent leurs openings, sauf ceux de `retire` ; seul `seenBy` y est remis à jour.
 * - Un id publié de la vague courante doit être reconstruit, retiré (`retire`) ou renommé (`aliases`).
 * - Un moment fort manuel déjà publié est conservé si la reconstruction n'en donne pas.
 */
export function mergeCatalog(input: MergeInput): { catalog: Catalog; diff: MergeDiff } {
  const { previous, wave, built } = input;
  const later = previous.themes.filter((t) => t.wave > wave);
  if (later.length) {
    throw new MergeError(`la vague ${wave} est antérieure à des vagues déjà publiées (${later[0]?.wave})`);
  }
  const retired = new Set(input.retire);
  const before = previous.themes.filter((t) => t.wave < wave);
  const earlier = before
    .filter((t) => !retired.has(t.id))
    .map((t) => {
      if (!input.seenBy) return t;
      const { seenBy: _old, ...rest } = t;
      const now = input.seenBy(t);
      return now.length ? { ...rest, seenBy: now } : rest;
    });
  const earlierIds = new Set(earlier.map((t) => t.id));
  const clash = built.filter((t) => earlierIds.has(t.id)).map((t) => t.id);
  if (clash.length) throw new MergeError(`déjà publiés dans une vague antérieure : ${clash.join(", ")}`);
  const dup = built.map((t) => t.id).filter((id, i, all) => all.indexOf(id) !== i);
  if (dup.length) throw new MergeError(`ids en double : ${dup.join(", ")}`);
  if (built.some((t) => t.wave !== wave))
    throw new MergeError(`un thème construit n'est pas dans la vague ${wave}`);

  const aliases = { ...previous.aliases, ...input.aliases };
  const builtById = new Map(built.map((t) => [t.id, t]));
  const prevCurrent = previous.themes.filter((t) => t.wave === wave);

  const missing = prevCurrent
    .map((t) => t.id)
    .filter(
      (id) => !builtById.has(id) && !retired.has(id) && !(id in aliases && builtById.has(aliases[id] ?? "")),
    );
  if (missing.length) {
    throw new MergeError(
      `ids publiés absents de la reconstruction (ajouter retire ou aliases dans curation.yaml) : ${missing.join(", ")}`,
    );
  }

  const prevById = new Map(prevCurrent.map((t) => [t.id, t]));
  const themes = built.map((t) => {
    const prev = prevById.get(t.id);
    if (!prev) return t;
    const keepHighlight = prev.highlight.source === "manual" && t.highlight.source !== "manual";
    // `youtube-full` remplit ce champ à part : la reconstruction ne le connaît pas.
    const youtubeFull = t.video.youtubeFull ?? prev.video.youtubeFull;
    return {
      ...t,
      video: { ...t.video, ...(youtubeFull ? { youtubeFull } : {}) },
      highlight: keepHighlight ? prev.highlight : t.highlight,
    };
  });

  const diff: MergeDiff = { added: [], removed: [], changed: [], kept: [] };
  for (const t of themes) {
    const prev = prevById.get(t.id);
    if (!prev) diff.added.push(t.id);
    else if (JSON.stringify(prev) !== JSON.stringify(t)) diff.changed.push(t.id);
    else diff.kept.push(t.id);
  }
  for (const t of prevCurrent) if (!builtById.has(t.id)) diff.removed.push(t.id);
  for (const t of before) if (retired.has(t.id)) diff.removed.push(t.id);

  const all = [...earlier, ...themes].sort((a, b) => a.wave - b.wave || a.id.localeCompare(b.id));
  const waves = [...new Set(all.map((t) => t.wave))].sort((a, b) => a - b);
  return {
    catalog: { schemaVersion: 1, generatedAt: input.generatedAt, waves, aliases, themes: all },
    diff,
  };
}
