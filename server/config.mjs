// Réglages partagés du serveur vidéo local. Les vidéos vivent hors du dépôt.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, "..");
export const CATALOG = join(ROOT, "catalog", "catalog.json");
/** Build propre de `main` fait par server/release.mjs (hors du dépôt). */
export const RELEASE_DIR = process.env.OT_RELEASE_DIR ?? "D:/OpeningTierlist/app";
/** App servie : OT_APP_DIST, sinon le build propre s'il existe, sinon app/dist de l'arbre de travail. */
export const APP_DIST =
  process.env.OT_APP_DIST ?? (existsSync(join(RELEASE_DIR, "index.html")) ? RELEASE_DIR : join(ROOT, "app", "dist"));
export const MEDIA_DIR = process.env.OT_MEDIA_DIR ?? "D:/OpeningTierlist/media";
export const PORT = Number(process.env.OT_PORT ?? 8787);
export const UA = "opening-tierlist-mirror/0.1 (usage personnel)";
