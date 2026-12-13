// Garde en vie le serveur vidéo (et le tunnel s'il est configuré) : relance chaque processus 5 s après un arrêt.
// Lancé à l'ouverture de session par la tâche planifiée « OpeningTierlist » (server/start.ps1).
import { spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config.mjs";

const LOGS = process.env.OT_LOG_DIR ?? "D:/OpeningTierlist/logs";
mkdirSync(LOGS, { recursive: true });

function keep(name, cmd, args) {
  const log = createWriteStream(join(LOGS, `${name}.log`), { flags: "a" });
  const start = () => {
    log.write(`${new Date().toISOString()} démarrage\n`);
    const p = spawn(cmd, args, { cwd: ROOT, windowsHide: true, shell: cmd.endsWith(".cmd") });
    p.stdout.pipe(log, { end: false });
    p.stderr.pipe(log, { end: false });
    p.on("exit", (code) => {
      log.write(`${new Date().toISOString()} arrêt (code ${code}), relance dans 5 s\n`);
      setTimeout(start, 5000);
    });
  };
  start();
}

keep("serveur", process.execPath, ["server/serve.mjs"]);
const tunnel = join(ROOT, "server", "tunnel.cmd");
if (existsSync(tunnel)) keep("tunnel", tunnel, []);
