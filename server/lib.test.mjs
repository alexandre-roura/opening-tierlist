// Tests du serveur vidéo : node --test server/
import assert from "node:assert/strict";
import { join, normalize } from "node:path";
import { test } from "node:test";
import {
  candidatesFor,
  corsFor,
  describeReports,
  etagFor,
  inside,
  manualPlan,
  MEDIA_NAME,
  matchesEtag,
  parseRange,
  rangeStillValid,
  readReports,
  restartDelay,
  safeVideoLink,
  sameDuration,
} from "./lib.mjs";

const root = normalize(join(process.cwd(), "srv", "dist"));

test("inside garde les chemins sous la racine", () => {
  assert.equal(inside(root, "index.html"), join(root, "index.html"));
  assert.equal(inside(root, "assets/a.js"), join(root, "assets", "a.js"));
  assert.equal(inside(root, ""), root);
});

test("inside refuse la traversée, l'antislash, l'octet nul et un encodage invalide", () => {
  for (const bad of [
    "../secret",
    "%2e%2e/secret",
    "a/../../secret",
    "..%2fsecret",
    "..%5cdist-old%5cx",
    "%5c..%5cx",
    "a%00.html",
    "%E0",
  ]) {
    assert.equal(inside(root, bad), null, bad);
  }
});

test("inside refuse un dossier frère au nom qui commence pareil", () => {
  assert.equal(inside(root, "../dist-old/x"), null);
});

test("MEDIA_NAME n'accepte que des ids simples", () => {
  assert.ok(MEDIA_NAME.test("TokyoGhoul-OP1.webm"));
  for (const bad of ["x.yt.f248.webm", ".cache.webm", "a/b.webm", "a.webm.part", "CON", "-x.webm"]) {
    assert.ok(!MEDIA_NAME.test(bad), bad);
  }
});

test("parseRange", () => {
  assert.equal(parseRange(undefined, 100), null);
  assert.deepEqual(parseRange("bytes=0-9", 100), { start: 0, end: 9 });
  assert.deepEqual(parseRange("bytes=90-", 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange("bytes=90-500", 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange("bytes=-500", 100), { start: 0, end: 99 });
  assert.equal(parseRange("bytes=-", 100), null);
  assert.equal(parseRange("bytes=0-1,5-6", 100), null);
  assert.equal(parseRange("items=0-1", 100), null);
  assert.equal(parseRange("bytes=5-2", 100), "unsatisfiable");
  assert.equal(parseRange("bytes=100-", 100), "unsatisfiable");
  assert.equal(parseRange("bytes=-0", 100), "unsatisfiable");
});

test("ETag, If-None-Match et If-Range", () => {
  const mtime = new Date("2026-12-13T10:00:00Z");
  const etag = etagFor({ size: 1234, mtimeMs: mtime.getTime() });
  assert.notEqual(etag, etagFor({ size: 1235, mtimeMs: mtime.getTime() }));
  assert.ok(matchesEtag(etag, etag));
  assert.ok(matchesEtag(`"x", W/${etag}`, etag));
  assert.ok(matchesEtag("*", etag));
  assert.ok(!matchesEtag(undefined, etag));
  assert.ok(rangeStillValid(undefined, etag, mtime));
  assert.ok(rangeStillValid(etag, etag, mtime));
  assert.ok(!rangeStillValid('"autre"', etag, mtime));
  assert.ok(rangeStillValid(mtime.toUTCString(), etag, mtime));
  assert.ok(!rangeStillValid(new Date("2026-12-12T10:00:00Z").toUTCString(), etag, mtime));
});

test("corsFor n'autorise que les origines connues", () => {
  assert.equal(corsFor("https://alexandre-roura.github.io")["access-control-allow-origin"], "https://alexandre-roura.github.io");
  assert.equal(corsFor("http://localhost:5180")["access-control-allow-origin"], "http://localhost:5180");
  assert.deepEqual(corsFor("https://evil.example"), {});
  assert.deepEqual(corsFor("http://localhost.evil.example"), {});
  assert.deepEqual(corsFor(undefined), {});
});

test("restartDelay croît puis plafonne", () => {
  assert.equal(restartDelay(0), 5000);
  assert.equal(restartDelay(1), 10000);
  assert.equal(restartDelay(20), 300000);
});

test("candidatesFor préfère l'entrée du fichier du catalogue", () => {
  const v1 = { videos: [{ basename: "A-OP1.webm", resolution: 720 }, { basename: "A-OP1-NC.webm", resolution: 720 }] };
  const v2 = { videos: [{ basename: "A-OP1v2.webm", resolution: 1080 }] };
  const names = (l) => l.map((v) => v.basename).sort();
  assert.deepEqual(names(candidatesFor([v1, v2], "A-OP1.webm", new Set(["A-OP1v2.webm"]))), ["A-OP1-NC.webm", "A-OP1.webm"]);
  assert.deepEqual(names(candidatesFor([v1, v2], "absent.webm", new Set(["A-OP1v2.webm"]))), ["A-OP1v2.webm"]);
  assert.deepEqual(candidatesFor([v1, v2], "absent.webm", new Set()), []);
});

test("safeVideoLink n'accepte que v.animethemes.moe en HTTPS", () => {
  assert.equal(safeVideoLink(undefined, "A.webm"), "https://v.animethemes.moe/A.webm");
  assert.equal(safeVideoLink("https://v.animethemes.moe/A.webm", "A.webm"), "https://v.animethemes.moe/A.webm");
  assert.equal(safeVideoLink("http://v.animethemes.moe/A.webm", "A.webm"), null);
  assert.equal(safeVideoLink("https://evil.example/A.webm", "A.webm"), null);
  assert.equal(safeVideoLink("pas une url", "A.webm"), null);
});

test("sameDuration est fausse si une durée manque", () => {
  assert.ok(sameDuration(90, 92, 5));
  assert.ok(!sameDuration(90, 100, 5));
  assert.ok(!sameDuration(null, 90, 5));
  assert.ok(!sameDuration(Number.NaN, 90, 5));
});

test("manualPlan prend la vidéo YouTube d'une entrée hors AnimeThemes", () => {
  assert.deepEqual(manualPlan({ id: "Pokemon-OP1-FR", video: { youtube: "abcdefghijk" } }), {
    id: "Pokemon-OP1-FR",
    file: "Pokemon-OP1-FR.webm",
    youtube: "abcdefghijk",
  });
  // Durée écrite à la main : la vidéo YouTube est coupée là (logo de l'éditeur à la fin).
  assert.equal(manualPlan({ id: "Y-OP1-FR", video: { youtube: "abcdefghijk", duration: 60 } }).duration, 60);
  assert.equal(manualPlan({ id: "A-OP1", video: { url: "https://v.animethemes.moe/A-OP1.webm", youtube: "x" } }), null);
  assert.match(manualPlan({ id: "B-OP1", video: {} }).error, /sans vidéo/);
});

test("readReports lit l'export, accepte un export ancien, refuse un autre fichier", () => {
  const app = "opening-tierlist";
  const good = { themeId: "A-OP1", type: "clip", at: 1, auto: false };
  const bad = [null, { ...good, type: "toString" }, { ...good, at: "1" }, { ...good, at: 1e300 }];
  assert.deepEqual(readReports({ app, reports: [good, ...bad] }), [good]);
  assert.deepEqual(readReports({ app }), []);
  for (const other of [null, [], {}, { app: "autre", reports: [] }, { app, reports: {} }])
    assert.throws(() => readReports(other));
});

test("describeReports suit le catalogue et les alias, et garde le texte sur sa ligne", () => {
  const at = new Date(2026, 11, 19, 12).getTime();
  const catalog = { aliases: { "Old-OP1": "B-OP1" }, themes: [{ id: "A-OP1" }, { id: "B-OP1" }] };
  const { lines, notes } = describeReports(
    [
      { themeId: "X`\n# x", type: "video", at, auto: false },
      { themeId: "Old-OP1", type: "version", at: at + 1, auto: false },
      { themeId: "B-OP1", type: "video", at, auto: true, source: "https://v.animethemes.moe/B-OP1.webm" },
      { themeId: "A-OP1", type: "clip", at, auto: false },
    ],
    catalog,
  );
  assert.deepEqual(lines, [
    "- A-OP1 : extrait, manuel, 2026-12-19",
    "- B-OP1 : vidéo, automatique, 2026-12-19, `https://v.animethemes.moe/B-OP1.webm`",
    "- B-OP1 : version, manuel, 2026-12-19",
    "- `X  # x` : vidéo, manuel, 2026-12-19, hors catalogue",
  ]);
  assert.deepEqual(notes.get("B-OP1"), ["vidéo", "version"]);
});
