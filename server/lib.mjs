// Fonctions pures du serveur vidéo, testées par server/lib.test.mjs (node --test server/).
import { isAbsolute, join, normalize, relative, sep } from "node:path";

/** Nom de fichier média accepté : un id d'opening (même règle que le pipeline) suivi de .webm. */
export const MEDIA_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*\.webm$/;

/**
 * Chemin sûr sous `root` pour un chemin d'URL encore encodé, ou null s'il en sort,
 * s'il contient un antislash, un octet nul ou un encodage invalide.
 */
export function inside(root, rel) {
  let decoded;
  try {
    decoded = decodeURIComponent(rel);
  } catch {
    return null;
  }
  if (decoded.includes("\\") || decoded.includes("\0")) return null;
  const base = normalize(root);
  const p = normalize(join(base, decoded));
  const r = relative(base, p);
  if (r === "") return p;
  if (r.startsWith("..") || isAbsolute(r) || r.split(sep).includes("..")) return null;
  return p;
}

/**
 * Lit un en-tête Range d'un seul intervalle.
 * Renvoie null (pas de Range utilisable : réponse 200 complète), "unsatisfiable" (416), ou { start, end }.
 */
export function parseRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null; // multi-range ou syntaxe inconnue : on renvoie tout le fichier
  const [, a, b] = m;
  if (a === "" && b === "") return null;
  let start;
  let end;
  if (a === "") {
    const n = Number(b);
    if (n === 0) return "unsatisfiable";
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(a);
    end = b === "" ? size - 1 : Math.min(Number(b), size - 1);
  }
  if (start >= size || start > end) return "unsatisfiable";
  return { start, end };
}

/** ETag fort tiré de la taille et de la date de modification : change quand le fichier est remplacé. */
export function etagFor(st) {
  return `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
}

/** If-None-Match correspond-il à l'ETag ? (`*` ou liste, préfixe faible W/ ignoré) */
export function matchesEtag(header, etag) {
  if (!header) return false;
  if (header.trim() === "*") return true;
  return header.split(",").some((t) => t.trim().replace(/^W\//, "") === etag);
}

/** If-Range : un Range n'est servi que si le validateur correspond encore au fichier. */
export function rangeStillValid(ifRange, etag, mtime) {
  if (!ifRange) return true;
  const v = ifRange.trim();
  if (v.startsWith('"') || v.startsWith("W/")) return v === etag;
  const d = Date.parse(v);
  return Number.isFinite(d) && Math.floor(mtime.getTime() / 1000) <= Math.floor(d / 1000);
}

/** Origines autorisées par défaut : la version GitHub Pages, l'adresse Tailscale et le développement local. */
export const DEFAULT_ORIGINS = [
  "https://alexandre-roura.github.io",
  "https://desktop-knv16qc.tailb4162d.ts.net",
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];

/** En-têtes CORS pour une requête venant de `origin`, ou {} si l'origine n'est pas autorisée. */
export function corsFor(origin, allowed = DEFAULT_ORIGINS) {
  if (!origin) return {};
  const ok = allowed.some((a) => (typeof a === "string" ? a === origin : a.test(origin)));
  if (!ok) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, HEAD, OPTIONS",
    "access-control-allow-headers": "range, if-range, if-none-match",
    "access-control-expose-headers": "content-length, content-range, accept-ranges, etag",
  };
}

/** Délai avant de relancer un processus tombé : exponentiel, plafonné ; remis à zéro après une longue vie. */
export function restartDelay(failures, { base = 5000, max = 300_000 } = {}) {
  return Math.min(max, base * 2 ** Math.max(0, failures));
}

/** Classement d'un fichier AnimeThemes : 1080 d'abord, puis le fichier du catalogue, puis NC, sans chevauchement, sans paroles. */
export function rank(v, catalogBase) {
  return [
    v.resolution ?? 0,
    v.basename === catalogBase ? 1 : 0,
    v.nc ? 1 : 0,
    v.overlap === "NONE" || v.overlap === "None" ? 1 : 0,
    v.lyrics || v.subbed ? 0 : 1,
  ];
}

export function compareRank(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i];
  return 0;
}

/**
 * Candidats du miroir pour un opening : les vidéos de l'entrée (version) qui contient le fichier du catalogue.
 * Les autres entrées du même opening (autres versions, autre montage) ne servent que si celle-ci est introuvable.
 */
export function candidatesFor(entries, catalogBase, alternates) {
  const own = entries.filter((e) => e.videos.some((v) => v.basename === catalogBase));
  const pool = own.length ? own : entries.filter((e) => e.videos.some((v) => alternates.has(v.basename)));
  const vids = pool.flatMap((e) => e.videos);
  return [...new Map(vids.map((v) => [v.basename, v])).values()];
}

/** Lien de téléchargement accepté pour le miroir : seulement le serveur vidéo d'AnimeThemes, en HTTPS. */
export function safeVideoLink(link, basename) {
  const fallback = `https://v.animethemes.moe/${encodeURIComponent(basename)}`;
  if (!link) return fallback;
  try {
    const u = new URL(link);
    return u.protocol === "https:" && u.hostname === "v.animethemes.moe" ? u.href : null;
  } catch {
    return null;
  }
}

/** La durée d'une vidéo est-elle à ±tolérance de la référence ? (fausse si l'une des deux est inconnue) */
export function sameDuration(duration, ref, tolerance) {
  return Number.isFinite(duration) && Number.isFinite(ref) && Math.abs(duration - ref) <= tolerance;
}

/**
 * Ligne du plan d'un opening écrit à la main (sans fichier AnimeThemes) : sa vidéo est le clip YouTube du
 * catalogue, pris tel quel par server/youtube.mjs. null pour un opening AnimeThemes.
 */
export function manualPlan(theme) {
  if (theme.video.url) return null;
  if (!theme.video.youtube) return { id: theme.id, error: "sans vidéo AnimeThemes ni YouTube" };
  const { youtube, duration } = theme.video;
  return { id: theme.id, file: `${theme.id}.webm`, youtube, ...(duration ? { duration } : {}) };
}

const REPORT_NAMES = { video: "vidéo", version: "version", clip: "extrait" };

/** Signalements d'un export JSON de l'app ; lève une erreur si ce n'en est pas un. Une ligne abîmée est ignorée. */
export function readReports(backup) {
  if (backup?.app !== "opening-tierlist") throw new Error("ce fichier n'est pas un export de l'app");
  const rows = backup.reports ?? []; // export d'avant les signalements
  if (!Array.isArray(rows)) throw new Error("signalements illisibles dans cet export");
  return rows.filter(
    (r) =>
      typeof r?.themeId === "string" &&
      Object.hasOwn(REPORT_NAMES, r.type) &&
      Number.isFinite(r.at) &&
      Math.abs(r.at) <= 8.64e15,
  );
}

/** Texte venu de l'export, sur une ligne et sans quitter son bloc de code Markdown. */
const code = (s) => `\`${String(s).replace(/[`\r\n|]/g, " ")}\``;

/**
 * Signalements pour le rapport : `lines` (Markdown, dans l'ordre du catalogue, du plus ancien au plus récent pour un
 * même opening) et `notes` (id → types, pour le tableau de détail). Les anciens ids suivent les alias.
 */
export function describeReports(reports, catalog) {
  const rank = new Map(catalog.themes.map((t, i) => [t.id, i]));
  const rows = reports
    .map((r) => {
      const aliases = catalog.aliases ?? {};
      return { ...r, id: Object.hasOwn(aliases, r.themeId) ? aliases[r.themeId] : r.themeId };
    })
    .sort((a, b) => (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size) || a.at - b.at);
  const notes = new Map();
  const lines = rows.map((r) => {
    const name = REPORT_NAMES[r.type];
    notes.set(r.id, [...(notes.get(r.id) ?? []), name]);
    const known = rank.has(r.id);
    return [
      `- ${known ? r.id : code(r.id)} : ${name}`,
      r.auto ? "automatique" : "manuel",
      new Date(r.at).toLocaleDateString("sv-SE"),
      ...(typeof r.source === "string" ? [code(r.source)] : []),
      ...(known ? [] : ["hors catalogue"]),
    ].join(", ");
  });
  return { lines, notes };
}
