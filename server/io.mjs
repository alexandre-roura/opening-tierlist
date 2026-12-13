// Lecture et écriture des fichiers JSON de travail du miroir (plan, sources, choix YouTube).
import { readFile, rename, writeFile } from "node:fs/promises";

/** Lit un JSON ; `fallback` si le fichier manque. Un fichier abîmé arrête le script avec un message clair. */
export async function readJson(path, fallback) {
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch (e) {
    if (e.code === "ENOENT" && fallback !== undefined) return fallback;
    throw new Error(`${path} illisible : ${e.message}`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${path} n'est pas un JSON valide (${e.message}) : le réparer ou le supprimer`);
  }
}

/** Écrit un JSON d'un seul coup (fichier temporaire puis renommage) : une coupure ne laisse pas un fichier tronqué. */
export async function writeJson(path, data) {
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 1));
  await rename(tmp, path);
}
