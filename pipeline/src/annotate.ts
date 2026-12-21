/**
 * Remet à jour `franchiseSeenBy` et `classic` dans catalog/catalog.json sans rien reconstruire ni appeler de source :
 * à lancer après avoir modifié `classics` dans curation.yaml (`npm run annotate`). La sélection ne change pas.
 */
import { readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { annotateThemes, catalogFranchiseSeen, unknownClassics } from "./classics.ts";
import { parseCuration, parseSeen } from "./curation.ts";
import type { Catalog } from "./model.ts";

const PIPELINE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const file = join(PIPELINE, "..", "catalog", "catalog.json");

const catalog = JSON.parse(await readFile(file, "utf8")) as Catalog;
const curation = parseCuration(await readFile(join(PIPELINE, "curation.yaml"), "utf8"));
const seen = parseSeen(await readFile(join(PIPELINE, "seen.yaml"), "utf8"));

const stray = unknownClassics(catalog.themes, curation.classics);
if (stray.length) {
  console.error(`classics : aucun opening ni franchise pour ${stray.join(", ")}`);
  process.exit(1);
}
const players = seen.players.map((p) => p.name);
const themes = annotateThemes(catalog.themes, {
  franchiseSeenBy: catalogFranchiseSeen(catalog.themes, players),
  classics: curation.classics,
});
const tmp = `${file}.tmp`;
await writeFile(tmp, `${JSON.stringify({ ...catalog, themes }, null, 2)}\n`);
await rename(tmp, file);

const unseen = themes.filter((t) => !t.franchiseSeenBy?.length);
const out = unseen.filter((t) => !t.classic);
console.log(
  `${themes.length} openings ; séries non vues : ${unseen.length}, dont ${unseen.length - out.length} classiques ; ` +
    `« Classiques seulement » en garde ${themes.length - out.length}`,
);
