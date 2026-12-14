import type { MergeDiff } from "./merge.ts";
import type { Theme } from "./model.ts";

export type ReportInput = {
  wave: number;
  generatedAt: string;
  sources: Record<string, string>;
  candidates: number;
  themes: Theme[];
  diff: MergeDiff;
  capped: Map<string, { kept: number; total: number }>;
  thumbFallbacks: string[];
  players: string[];
  seenTotals?: Record<string, { animes: number; franchises: number }>;
  /** Openings dont la franchise est vue (critère de la sélection quand seenByFranchise est vrai). */
  seenFranchise?: number;
};

const pct = (n: number, d: number) => (d === 0 ? "0 %" : `${Math.round((100 * n) / d)} %`);
const fmt = (n?: number) => (n === undefined ? "—" : new Intl.NumberFormat("fr-FR").format(n));

export function renderReport(r: ReportInput): string {
  const wave = r.themes.filter((t) => t.wave === r.wave);
  const seen = wave.filter((t) => (t.seenBy ?? []).length > 0);
  const lines: string[] = [];
  lines.push(`# Vague ${r.wave}`, "", `Généré le ${r.generatedAt}.`, "");
  lines.push("## Sources", "");
  for (const [name, state] of Object.entries(r.sources)) lines.push(`- ${name} : ${state}`);
  lines.push("", "## Chiffres", "");
  lines.push(`- Candidats : ${r.candidates}`);
  lines.push(`- Openings dans la vague : ${wave.length}`);
  lines.push(`- Vus par au moins un joueur : ${seen.length} (${pct(seen.length, wave.length)})`);
  if (r.seenFranchise !== undefined)
    lines.push(
      `- Franchise vue par au moins un joueur (critère de sélection) : ${r.seenFranchise} (${pct(r.seenFranchise, wave.length)})`,
    );
  for (const p of r.players) {
    const n = wave.filter((t) => (t.seenBy ?? []).includes(p)).length;
    lines.push(`- Vus par ${p} : ${n}`);
  }
  const uniq = (list: typeof wave, key: (t: (typeof wave)[number]) => string | number) =>
    new Set(list.map(key)).size;
  const unseen = wave.filter((t) => (t.seenBy ?? []).length === 0);
  lines.push(
    `- Animes distincts : ${uniq(wave, (t) => t.anime.anilistId)} (vus ${uniq(seen, (t) => t.anime.anilistId)}, non vus ${uniq(unseen, (t) => t.anime.anilistId)})`,
  );
  lines.push(
    `- Franchises distinctes : ${uniq(wave, (t) => t.anime.franchise)} (vues ${uniq(seen, (t) => t.anime.franchise)}, non vues ${uniq(unseen, (t) => t.anime.franchise)})`,
  );
  for (const [p, n] of Object.entries(r.seenTotals ?? {})) {
    lines.push(`- Total vu par ${p} (toutes ses listes) : ${n.animes} animes, ${n.franchises} franchises`);
  }
  lines.push(`- Avec vues YouTube : ${wave.filter((t) => t.popularity.youtubeViews !== undefined).length}`);
  lines.push(`- Vignettes en repli (couverture) : ${r.thumbFallbacks.length}`);
  lines.push("", "## Différences avec le catalogue publié", "");
  lines.push(`- Ajoutés : ${r.diff.added.length}`);
  lines.push(
    `- Modifiés : ${r.diff.changed.length}${r.diff.changed.length ? ` (${r.diff.changed.join(", ")})` : ""}`,
  );
  lines.push(
    `- Retirés : ${r.diff.removed.length}${r.diff.removed.length ? ` (${r.diff.removed.join(", ")})` : ""}`,
  );
  lines.push(`- Inchangés : ${r.diff.kept.length}`);

  const byFranchise = new Map<string, number>();
  for (const t of wave) byFranchise.set(t.anime.franchise, (byFranchise.get(t.anime.franchise) ?? 0) + 1);
  const top = [...byFranchise].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 15);
  lines.push("", "## Franchises les plus présentes", "");
  for (const [f, n] of top) lines.push(`- ${f} : ${n}`);

  if (r.capped.size) {
    lines.push("", "## Franchises plafonnées", "");
    const capped = [...r.capped].sort((a, b) => b[1].total - a[1].total);
    for (const [f, c] of capped) lines.push(`- ${f} : ${c.kept} gardés sur ${c.total}`);
  }

  if (r.thumbFallbacks.length) {
    lines.push("", "## Vignettes en repli", "", r.thumbFallbacks.join(", "));
  }

  lines.push("", "## Openings de la vague (score décroissant)", "");
  lines.push("| # | Id | Anime | Chanson | Vues YouTube | Pop. AniList | Score | Vu par |");
  lines.push("|---|---|---|---|---|---|---|---|");
  const sorted = [...wave].sort((a, b) => b.popularity.score - a.popularity.score);
  sorted.forEach((t, i) => {
    const cells = [
      String(i + 1),
      t.id,
      t.anime.title,
      t.song.title,
      fmt(t.popularity.youtubeViews),
      fmt(t.popularity.anilist),
      t.popularity.score.toFixed(3),
      (t.seenBy ?? []).join(", "),
    ].map((c) => c.replace(/\|/g, "\\|"));
    lines.push(`| ${cells.join(" | ")} |`);
  });
  return `${lines.join("\n")}\n`;
}
