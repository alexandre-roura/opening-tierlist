import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { DEFAULT_WEIGHTS, type Weights } from "./model.ts";

/** Opening absent d'AnimeThemes, écrit à la main : sa vidéo vient de YouTube. Toujours pris, comme `force`. */
export type ManualOpening = {
  id: string;
  anilistId: number;
  /** Titre d'anime affiché. */
  title: string;
  song: string;
  artists: string[];
  year: number;
  sequence: number;
  /** Id de la vidéo YouTube (version TV). */
  youtube: string;
  /** Durée gardée, en secondes : la vidéo du miroir est coupée là (logo de l'éditeur à la fin). */
  duration?: number;
};

export type Curation = {
  weights: Weights;
  seenShare: number;
  /** Un opening compte comme vu dès qu'un joueur a vu une saison de sa franchise (sélection seulement). */
  seenByFranchise: boolean;
  /** Nombre minimal d'openings par vague que chaque joueur connaît. */
  minSeenBy: Record<string, number>;
  /** Vues YouTube exigées d'une saison que personne n'a vue dans une franchise vue (0 : pas de règle). */
  unseenSeasonMinViews: number;
  caps: Record<string, number>;
  franchises: Record<number, string>;
  force: string[];
  exclude: string[];
  manual: ManualOpening[];
  highlight: Record<string, number>;
  retire: string[];
  aliases: Record<string, string>;
  /** Openings (id) ou franchises gardés par l'option « Classiques seulement » même si personne n'a vu la série. */
  classics: string[];
  /** Vagues jouées (figées) : `--reset-wave` les refuse. */
  frozenWaves: number[];
};

export type Player = { name: string; mal?: string; anilist: number[]; malIds: number[] };
export type Seen = { players: Player[] };

class ConfigError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function checkKeys(file: string, obj: Record<string, unknown>, allowed: string[]) {
  const unknown = Object.keys(obj).filter((k) => !allowed.includes(k));
  if (unknown.length) throw new ConfigError(`${file} : clé inconnue ${unknown.join(", ")}`);
}

function strList(file: string, key: string, v: unknown): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) {
    throw new ConfigError(`${file} : ${key} doit être une liste de textes`);
  }
  return v;
}

function numList(file: string, key: string, v: unknown): number[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || !v.every((x) => Number.isInteger(x))) {
    throw new ConfigError(`${file} : ${key} doit être une liste d'entiers`);
  }
  return v;
}

function record<T>(file: string, key: string, v: unknown, check: (x: unknown) => x is T): Record<string, T> {
  if (v === undefined || v === null) return {};
  if (!isObj(v) || !Object.values(v).every(check))
    throw new ConfigError(`${file} : ${key} a une valeur invalide`);
  return v as Record<string, T>;
}

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;
const isStr = (x: unknown): x is string => typeof x === "string" && x.length > 0;

function manualList(file: string, v: unknown): ManualOpening[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new ConfigError(`${file} : manual doit être une liste`);
  return v.map((m, i) => {
    const where = `${file} : manual ${i + 1}`;
    if (!isObj(m)) throw new ConfigError(`${where} doit être un objet`);
    checkKeys(where, m, [
      "id",
      "anilistId",
      "title",
      "song",
      "artists",
      "year",
      "sequence",
      "youtube",
      "duration",
    ]);
    // L'id sert de nom de fichier (vidéo, vignette).
    if (!isStr(m.id) || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(m.id))
      throw new ConfigError(`${where} : id invalide`);
    if (!isStr(m.youtube) || !/^[A-Za-z0-9_-]{11}$/.test(m.youtube))
      throw new ConfigError(`${where} : youtube attend un id de vidéo`);
    if (!isStr(m.title) || !isStr(m.song))
      throw new ConfigError(`${where} : title et song sont obligatoires`);
    const sequence = m.sequence ?? 1;
    if (!isNum(m.anilistId) || !isNum(m.year) || !isNum(sequence))
      throw new ConfigError(`${where} : anilistId, year et sequence sont des nombres`);
    if (m.duration !== undefined && !isNum(m.duration))
      throw new ConfigError(`${where} : duration attend des secondes`);
    return {
      id: m.id,
      anilistId: m.anilistId,
      title: m.title,
      song: m.song,
      artists: strList(file, "manual.artists", m.artists),
      year: m.year,
      sequence,
      youtube: m.youtube,
      ...(m.duration !== undefined ? { duration: m.duration } : {}),
    };
  });
}

export function parseCuration(text: string, file = "curation.yaml"): Curation {
  const doc = (parse(text) ?? {}) as unknown;
  if (!isObj(doc)) throw new ConfigError(`${file} : le document doit être un objet`);
  checkKeys(file, doc, [
    "weights",
    "seenShare",
    "seenByFranchise",
    "minSeenBy",
    "unseenSeasonMinViews",
    "manual",
    "caps",
    "franchises",
    "force",
    "exclude",
    "highlight",
    "retire",
    "aliases",
    "frozenWaves",
    "classics",
  ]);
  const weights = { ...DEFAULT_WEIGHTS, ...record(file, "weights", doc.weights, isNum) };
  checkKeys(file, weights, Object.keys(DEFAULT_WEIGHTS));
  const seenShare = doc.seenShare ?? 0.5;
  if (!isNum(seenShare) || seenShare > 1) throw new ConfigError(`${file} : seenShare doit être entre 0 et 1`);
  const seenByFranchise = doc.seenByFranchise ?? false;
  if (typeof seenByFranchise !== "boolean")
    throw new ConfigError(`${file} : seenByFranchise doit être true ou false`);
  const unseenSeasonMinViews = doc.unseenSeasonMinViews ?? 0;
  if (!isNum(unseenSeasonMinViews))
    throw new ConfigError(`${file} : unseenSeasonMinViews doit être un nombre positif`);
  const franchisesRaw = record(file, "franchises", doc.franchises, isStr);
  const franchises: Record<number, string> = {};
  for (const [k, v] of Object.entries(franchisesRaw)) {
    if (!/^\d+$/.test(k)) throw new ConfigError(`${file} : franchises attend des ids AniList, pas ${k}`);
    franchises[Number(k)] = v;
  }
  return {
    weights,
    seenShare,
    seenByFranchise,
    minSeenBy: record(file, "minSeenBy", doc.minSeenBy, isNum),
    unseenSeasonMinViews,
    manual: manualList(file, doc.manual),
    caps: record(file, "caps", doc.caps, isNum),
    franchises,
    force: strList(file, "force", doc.force),
    exclude: strList(file, "exclude", doc.exclude),
    highlight: record(file, "highlight", doc.highlight, isNum),
    retire: strList(file, "retire", doc.retire),
    aliases: record(file, "aliases", doc.aliases, isStr),
    frozenWaves: numList(file, "frozenWaves", doc.frozenWaves),
    classics: strList(file, "classics", doc.classics),
  };
}

export function parseSeen(text: string, file = "seen.yaml"): Seen {
  const doc = (parse(text) ?? {}) as unknown;
  if (!isObj(doc)) throw new ConfigError(`${file} : le document doit être un objet`);
  checkKeys(file, doc, ["players"]);
  if (!Array.isArray(doc.players)) throw new ConfigError(`${file} : players doit être une liste`);
  const players = doc.players.map((p, i): Player => {
    if (!isObj(p) || !isStr(p.name)) throw new ConfigError(`${file} : joueur ${i + 1} sans nom`);
    checkKeys(file, p, ["name", "mal", "anilist", "malIds"]);
    if (p.mal !== undefined && p.mal !== null && !isStr(p.mal)) {
      throw new ConfigError(`${file} : mal de ${p.name} doit être un pseudo`);
    }
    return {
      name: p.name,
      mal: isStr(p.mal) ? p.mal : undefined,
      anilist: numList(file, `${p.name}.anilist`, p.anilist),
      malIds: numList(file, `${p.name}.malIds`, p.malIds),
    };
  });
  return { players };
}

export async function loadConfig(
  dir: string,
  curationFile = `${dir}/curation.yaml`,
): Promise<{ curation: Curation; seen: Seen }> {
  const [c, s] = await Promise.all([readFile(curationFile, "utf8"), readFile(`${dir}/seen.yaml`, "utf8")]);
  return { curation: parseCuration(c), seen: parseSeen(s) };
}
