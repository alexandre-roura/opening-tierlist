import { execFile } from "node:child_process";
import { access, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { USER_AGENT } from "./http.ts";

const exec = promisify(execFile);

export type Runner = (cmd: string, args: string[]) => Promise<{ stdout: string }>;
const defaultRunner: Runner = (cmd, args) => exec(cmd, args, { timeout: 90_000, maxBuffer: 4 * 1024 * 1024 });

export const THUMB_SIZE = 200;

export function ffmpegArgs(url: string, at: number, out: string): string[] {
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-user_agent",
    USER_AGENT,
    "-ss",
    String(at),
    "-i",
    url,
    "-frames:v",
    "1",
    "-vf",
    `crop='min(iw,ih)':'min(iw,ih)',scale=${THUMB_SIZE}:${THUMB_SIZE}`,
    out,
  ];
}

/** Le ffmpeg local n'a pas libwebp : on passe par un PNG, puis `cwebp`. */
export function cwebpArgs(png: string, out: string): string[] {
  return ["-quiet", "-q", "72", png, "-o", out];
}

/**
 * Vignette tirée d'une vidéo du miroir local : l'image la plus représentative (filtre `thumbnail`) des 8 s
 * du moment fort, encodée directement en webp (ffmpeg du PC Windows avec libwebp).
 */
export function localThumbArgs(file: string, start: number, out: string): string[] {
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-ss",
    String(start),
    "-t",
    "8",
    "-i",
    file,
    "-frames:v",
    "1",
    "-vf",
    `thumbnail=120,crop='min(iw,ih)':'min(iw,ih)',scale=${THUMB_SIZE}:${THUMB_SIZE}`,
    "-c:v",
    "libwebp",
    "-quality",
    "72",
    out,
  ];
}

/** Durée de la vidéo en secondes, ou `undefined` si ffprobe ne peut pas la lire. */
export async function probeDuration(
  url: string,
  runner: Runner = defaultRunner,
): Promise<number | undefined> {
  try {
    const { stdout } = await runner("ffprobe", [
      "-v",
      "error",
      "-user_agent",
      USER_AGENT,
      "-show_entries",
      "format=duration",
      "-of",
      "default=nw=1:nk=1",
      url,
    ]);
    const d = Number.parseFloat(stdout.trim());
    return Number.isFinite(d) && d > 0 ? Math.round(d * 100) / 100 : undefined;
  } catch {
    return undefined;
  }
}

export type ThumbJob = {
  id: string;
  videoUrl: string;
  /** Instant de l'image, en secondes (vidéo locale : début de la fenêtre de 8 s). */
  at: number;
  fallback: string;
  /** Vidéo du miroir local (`--thumbs-from`) : préférée à `videoUrl`. */
  localFile?: string;
};
export type ThumbResult = { id: string; thumb: string; fallback: boolean };

/**
 * Vignette webp carrée par opening dans `outDir`, référencée `thumbs/<id>.webp`.
 * Un fichier déjà présent est réutilisé. Si ffmpeg échoue, la vignette est l'image de repli (couverture).
 */
export async function makeThumbs(
  jobs: ThumbJob[],
  outDir: string,
  opts: {
    concurrency?: number;
    runner?: Runner;
    onProgress?: (done: number) => void;
    retryDelay?: number;
  } = {},
): Promise<ThumbResult[]> {
  const runner = opts.runner ?? defaultRunner;
  await mkdir(outDir, { recursive: true });
  const results: ThumbResult[] = new Array(jobs.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      const job = jobs[i] as ThumbJob;
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(job.id)) throw new Error(`id de vignette invalide : ${job.id}`);
      const file = join(outDir, `${job.id}.webp`);
      const rel = `thumbs/${job.id}.webp`;
      const exists = await access(file).then(
        () => true,
        () => false,
      );
      if (exists) {
        results[i] = { id: job.id, thumb: rel, fallback: false };
      } else {
        try {
          if (job.localFile) {
            await runner("ffmpeg", localThumbArgs(job.localFile, job.at, file));
          } else {
            const png = join(outDir, `${job.id}.tmp.png`);
            try {
              // Le serveur vidéo répond parfois 503 : un second essai après une pause.
              await runner("ffmpeg", ffmpegArgs(job.videoUrl, job.at, png)).catch(async () => {
                await new Promise((r) => setTimeout(r, opts.retryDelay ?? 3000));
                return runner("ffmpeg", ffmpegArgs(job.videoUrl, job.at, png));
              });
              await runner("cwebp", cwebpArgs(png, file));
            } finally {
              await rm(png, { force: true });
            }
          }
          await access(file);
          results[i] = { id: job.id, thumb: rel, fallback: false };
        } catch {
          results[i] = { id: job.id, thumb: job.fallback, fallback: true };
        }
      }
      opts.onProgress?.(++done);
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 2 }, worker));
  return results;
}
