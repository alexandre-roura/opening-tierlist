import type { ReportType } from "../db/db";

/** Les mots de chaque type : le choix du menu, le toast, le filtre de la Liste. */
export const REPORT_LABELS: Record<ReportType, { choice: string; done: string; short: string }> = {
  video: { choice: "Mauvaise vidéo", done: "Vidéo signalée", short: "Vidéo" },
  version: { choice: "Mauvaise version", done: "Version signalée", short: "Version" },
  clip: { choice: "Mauvais extrait", done: "Extrait signalé", short: "Extrait" },
};
