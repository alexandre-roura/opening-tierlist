/** Drawn small and stretched: it is a background, and a whole screen of pixels 30 times a second is not free. */
const WIDTH = 960;
const FRAME_MS = 1000 / 30;

/**
 * The clip playing in the player, drawn over the whole of `canvas` (cropped to fill it). `data-on` once there is a
 * picture, and `data-clip` on the page: the player's card then hides (party.module.css). Nothing to draw from a YouTube
 * clip. Returns what stops it.
 */
export function mirrorClip(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  canvas.width = Math.min(WIDTH, innerWidth);
  canvas.height = Math.round((canvas.width * innerHeight) / innerWidth);
  let raf = 0;
  let last = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (now - last < FRAME_MS - 4) return;
    const video = document.querySelector<HTMLVideoElement>("[data-frame] video");
    if (!video || video.hidden || video.readyState < 2 || !video.videoWidth) return;
    last = now;
    const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
    const w = video.videoWidth * scale;
    const h = video.videoHeight * scale;
    ctx.drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    if (canvas.dataset.on === undefined) {
      canvas.dataset.on = "";
      document.documentElement.dataset.clip = "";
    }
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}
