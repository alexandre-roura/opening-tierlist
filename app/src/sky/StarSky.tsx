import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { reducedMotion } from "../ui/media";
import styles from "./StarSky.module.css";
import { playStars } from "./stars";

/** The starry sky behind every page: whole on the home page, fainter behind what there is to read. */
export function StarSky() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const home = useLocation().pathname === "/";
  useEffect(() => {
    if (canvas.current) return playStars(canvas.current, { calm: reducedMotion(), quiet: !home });
  }, [home]);
  return (
    <div className={styles.sky} data-quiet={!home || undefined} aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
