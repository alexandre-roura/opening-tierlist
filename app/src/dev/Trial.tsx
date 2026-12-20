import { generateNKeysBetween } from "fractional-indexing";
import { playFinale } from "../board/finale";
import { ensureCurrent, getCatalog, snapshotOf } from "../db/actions";
import { db } from "../db/db";

/** Version d'essai seulement (VITE_ESSAI=1) : de quoi voir vite les stats, les duels et la fin. Jamais en ligne. */
async function fill(keep: number) {
  const current = await ensureCurrent();
  const tiers = (await db.tiers.toArray()).map((t) => t.id);
  const ids = getCatalog().themes.filter((t) => t.id !== current);
  const ranked = ids.slice(0, keep);
  const keys = generateNKeysBetween(null, null, ranked.length);
  await db.transaction("rw", db.placements, db.history, db.skipped, async () => {
    await db.placements.clear();
    await db.skipped.clear();
    await db.history.clear();
    await db.placements.bulkPut(
      ranked.map((t, i) => ({
        themeId: t.id,
        tier: tiers[(i * 7 + Math.floor(i / 3)) % tiers.length] as string,
        order: keys[i] as string,
        snapshot: snapshotOf(t),
      })),
    );
  });
  // Même page rechargée, pour repartir proprement.
  location.reload();
}

export function Trial() {
  return (
    <div
      style={{
        position: "fixed",
        left: "0.75rem",
        bottom: "0.75rem",
        zIndex: 30,
        display: "flex",
        gap: "0.35rem",
        padding: "0.35rem",
        background: "var(--color-card)",
        border: "1px solid var(--color-hairline)",
        borderRadius: "var(--radius-surface)",
        boxShadow: "var(--shadow-float)",
        fontSize: "0.8rem",
        fontWeight: 600,
      }}
    >
      {(
        [
          ["Classer 40", () => fill(40)],
          ["Tout classer sauf un", () => fill(Number.POSITIVE_INFINITY)],
          [
            "Rejouer la fin",
            () => {
              const board = document.querySelector("[data-board]");
              if (!board) return;
              // Après le clic lui-même, qui l'arrêterait.
              setTimeout(() => playFinale(board), 50);
            },
          ],
        ] as const
      ).map(([label, run]) => (
        <button key={label} type="button" onClick={() => void run()} style={{ padding: "0.4rem 0.6rem" }}>
          {label}
        </button>
      ))}
    </div>
  );
}
