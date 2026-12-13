/**
 * Ajoute à un catalogue déjà publié l'id du clip YouTube de secours (`video.youtube`), sans reconstruire la
 * vague : seul ce champ change. `npm run youtube-ids [-- --refresh]`.
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Http } from "./http.ts";
import type { Catalog } from "./model.ts";
import {
  detectMode,
  isEmbeddable,
  matchingHits,
  pickEmbeddable,
  searchQuery,
  YoutubeSearch,
} from "./sources/youtube.ts";

const { values } = parseArgs({ options: { refresh: { type: "boolean", default: false } } });
const root = join(import.meta.dirname, "..", "..");
const file = join(root, "catalog", "catalog.json");
const cacheDir = join(import.meta.dirname, "..", ".cache");

const mode = await detectMode(false);
if (mode === "off") throw new Error("ni yt-dlp ni YOUTUBE_API_KEY");
const http = new Http({ cacheDir, refresh: values.refresh });
const yt = new YoutubeSearch(http, mode, cacheDir, values.refresh);
const catalog = JSON.parse(await readFile(file, "utf8")) as Catalog;

const todo = catalog.themes.filter((t) => values.refresh || !t.video.youtube);
let found = 0;
let done = 0;
const queue = [...todo];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      try {
        const hits = await yt.search(searchQuery(t.anime.title, t.sequence, t.song.title, t.song.artists[0]));
        const id = await pickEmbeddable(matchingHits(hits, t.song.title, t.anime.title, t.sequence), (v) =>
          isEmbeddable(http, v),
        );
        if (id) {
          t.video.youtube = id;
          found++;
        }
      } catch (err) {
        console.log(`  ${t.id} : ${(err as Error).message}`);
      }
      if (++done % 25 === 0) console.log(`${done}/${todo.length}`);
    }
  }),
);
await writeFile(file, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`${found}/${todo.length} openings avec un clip YouTube intégrable`);
