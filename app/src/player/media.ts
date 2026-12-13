/** AniList's large cover for a medium one (the audio fallback shows it on the whole screen). */
export const largeCover = (url: string): string => url.replace("/cover/medium/", "/cover/large/");

/** Whether the media volume can be set here: iOS keeps it read-only (the hardware buttons own it). */
export function volumeAdjustable(
  make: () => HTMLMediaElement = () => document.createElement("audio"),
): boolean {
  const a = make();
  a.volume = 0.5;
  return a.volume === 0.5;
}
