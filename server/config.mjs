// Réglages partagés du serveur vidéo local. Les vidéos vivent hors du dépôt.
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, "..");
export const CATALOG = join(ROOT, "catalog", "catalog.json");
export const APP_DIST = join(ROOT, "app", "dist");
export const MEDIA_DIR = process.env.OT_MEDIA_DIR ?? "D:/OpeningTierlist/media";
export const PORT = Number(process.env.OT_PORT ?? 8787);
export const UA = "opening-tierlist-mirror/0.1 (usage personnel)";
