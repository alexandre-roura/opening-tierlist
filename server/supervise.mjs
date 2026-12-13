// Garde en vie le serveur vidéo (et le tunnel s'il est configuré). Un processus tombé est relancé après un délai
// qui double à chaque chute rapprochée (5 s, 10 s, 20 s… jusqu'à 5 min), et revient à 5 s après une heure de marche.
// Lancé par la tâche planifiée « OpeningTierlist » (server/start.ps1, installée par server/install-task.ps1).
import { spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config.mjs";
import { restartDelay } from "./lib.mjs";

const LOGS = process.env.OT_LOG_DIR ?? "D:/OpeningTierlist/logs";
const MAX_LOG = 10 * 1024 * 1024;
const HEALTHY_AFTER = 60 * 60 * 1000;
mkdirSync(LOGS, { recursive: true });

const children = new Set();

/** Journal en ajout, mis de côté en .old quand il dépasse 10 Mo (vérifié à chaque démarrage du processus). */
function openLog(name) {
  const path = join(LOGS, `${name}.log`);
  try {
    if (statSync(path).size > MAX_LOG) renameSync(path, `${path}.old`);
  } catch {}
  return createWriteStream(path, { flags: "a" });
}

function keep(name, cmd, args, opts = {}) {
  let failures = 0;
  const start = () => {
    const log = openLog(name);
    const startedAt = Date.now();
    log.write(`${new Date().toISOString()} démarrage\n`);
    let p;
    const retry = (why) => {
      children.delete(p);
      if (Date.now() - startedAt > HEALTHY_AFTER) failures = 0;
      const delay = restartDelay(failures++);
      log.write(`${new Date().toISOString()} ${why}, relance dans ${Math.round(delay / 1000)} s\n`);
      log.end();
      setTimeout(start, delay);
    };
    try {
      p = spawn(cmd, args, { cwd: ROOT, windowsHide: true, ...opts });
    } catch (e) {
      return retry(`lancement impossible (${e.message})`);
    }
    children.add(p);
    p.stdout.pipe(log, { end: false });
    p.stderr.pipe(log, { end: false });
    let done = false;
    p.on("error", (e) => !done && ((done = true), retry(`erreur (${e.message})`)));
    p.on("exit", (code) => !done && ((done = true), retry(`arrêt (code ${code})`)));
  };
  start();
}

// Les enfants ne doivent pas survivre au superviseur : un serveur orphelin garderait le port 8787.
const stopAll = () => {
  for (const p of children) p.kill();
};
process.on("exit", stopAll);
for (const sig of ["SIGINT", "SIGTERM", "SIGBREAK", "SIGHUP"]) {
  process.on(sig, () => {
    stopAll();
    process.exit(0);
  });
}

// Canal IPC : si le superviseur meurt sans prévenir (tâche arrêtée), le serveur le voit et s'arrête aussi.
keep("serveur", process.execPath, ["server/serve.mjs"], { stdio: ["ignore", "pipe", "pipe", "ipc"] });
const tunnel = join(ROOT, "server", "tunnel.cmd");
// Chemin avec des espaces : on passe par cmd.exe avec des guillemets explicites.
if (existsSync(tunnel)) {
  keep("tunnel", "cmd.exe", ["/d", "/s", "/c", `"${tunnel}"`], { windowsVerbatimArguments: true });
}
