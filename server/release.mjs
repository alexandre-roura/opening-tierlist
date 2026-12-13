// Construit l'app servie par le miroir à partir d'un commit (par défaut `main`), jamais de l'arbre de travail :
// ce que les agents modifient sans commit n'est donc jamais mis en ligne. Usage : node server/release.mjs [ref]
// Résultat dans RELEASE_DIR (D:/OpeningTierlist/app), remplacé d'un coup ; le serveur le sert sans redémarrer.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { RELEASE_DIR, ROOT } from "./config.mjs";

const ref = process.argv[2] ?? "main";
const work = join(dirname(RELEASE_DIR), "release-build");
const npm = join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", ...opts });

const commit = execFileSync("git", ["rev-parse", "--verify", `${ref}^{commit}`], { cwd: ROOT, encoding: "utf8" }).trim();
console.log(`Build de ${ref} (${commit.slice(0, 7)})`);

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const tar = join(work, "src.tar");
run("git", ["archive", "--format=tar", "-o", tar, commit], { cwd: ROOT });
run("tar", ["-xf", "src.tar"], { cwd: work });

const app = join(work, "app");
run(process.execPath, [npm, "ci", "--no-audit", "--no-fund"], { cwd: app });
run(process.execPath, [join(app, "node_modules", "vite", "bin", "vite.js"), "build"], {
  cwd: app,
  env: { ...process.env, VITE_MEDIA_BASE: "/media/" },
});
const dist = join(app, "dist");
if (!existsSync(join(dist, "index.html"))) throw new Error("build sans index.html");
writeFileSync(join(dist, "version.txt"), `${commit}\n`);

// Échange : l'ancienne version reste en .old jusqu'au prochain build (retour arrière à la main si besoin).
const old = `${RELEASE_DIR}.old`;
rmSync(old, { recursive: true, force: true });
if (existsSync(RELEASE_DIR)) renameSync(RELEASE_DIR, old);
renameSync(dist, RELEASE_DIR);
rmSync(work, { recursive: true, force: true });
console.log(`App en ligne : ${RELEASE_DIR} (${commit.slice(0, 7)})`);
