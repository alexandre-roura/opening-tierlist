import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { DEFAULT_WEIGHTS, type Weights } from "./model.ts";

export type Curation = {
  weights: Weights;
  seenShare: number;
  /** Un opening compte comme vu dès qu'un joueur a vu une saison de sa franchise (sélection seulement). */
  seenByFranchise: boolean;
  caps: Record<string, number>;
  franchises: Record<number, string>;
  force: string[];
  exclude: string[];
  highlight: Record<string, number>;
  retire: string[];
  aliases: Record<string, string>;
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

export function parseCuration(text: string, file = "curation.yaml"): Curation {
  const doc = (parse(text) ?? {}) as unknown;
  if (!isObj(doc)) throw new ConfigError(`${file} : le document doit être un objet`);
  checkKeys(file, doc, [
    "weights",
    "seenShare",
    "seenByFranchise",
    "caps",
    "franchises",
    "force",
    "exclude",
    "highlight",
    "retire",
    "aliases",
    "frozenWaves",
  ]);
  const weights = { ...DEFAULT_WEIGHTS, ...record(file, "weights", doc.weights, isNum) };
  checkKeys(file, weights, Object.keys(DEFAULT_WEIGHTS));
  const seenShare = doc.seenShare ?? 0.5;
  if (!isNum(seenShare) || seenShare > 1) throw new ConfigError(`${file} : seenShare doit être entre 0 et 1`);
  const seenByFranchise = doc.seenByFranchise ?? false;
  if (typeof seenByFranchise !== "boolean")
    throw new ConfigError(`${file} : seenByFranchise doit être true ou false`);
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
    caps: record(file, "caps", doc.caps, isNum),
    franchises,
    force: strList(file, "force", doc.force),
    exclude: strList(file, "exclude", doc.exclude),
    highlight: record(file, "highlight", doc.highlight, isNum),
    retire: strList(file, "retire", doc.retire),
    aliases: record(file, "aliases", doc.aliases, isStr),
    frozenWaves: numList(file, "frozenWaves", doc.frozenWaves),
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
