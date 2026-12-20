import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import type { Theme } from "../catalog/types";
import { getCatalog } from "../db/actions";
import { usePlacements, useTiers } from "../db/hooks";
import { graphemeCount, type TierDef } from "../domain/tiers";
import { useCountUp } from "../rating/useCountUp";
import buttons from "../ui/buttons.module.css";
import { usePageTitle } from "../ui/usePageTitle";
import styles from "./StatsPage.module.css";
import { computeStats, type Gap, type Group } from "./stats";

/** Lignes montrées d'emblée ; les franchises suivantes s'ouvrent à la demande. */
const ROWS = 8;

const animeOf = (t: Theme) => t.anime.titleFr ?? t.anime.title;
const ordinal = (n: number) => (n === 1 ? "1er" : `${n}e`);

export function StatsPage() {
  usePageTitle("Stats");
  const { themes } = getCatalog();
  const placements = usePlacements();
  const tiers = useTiers();
  const stats = useMemo(
    () => placements && tiers && computeStats({ placements, tiers, themes }),
    [placements, tiers, themes],
  );
  // Toutes les pastilles ont la même largeur : elles s'alignent en colonne et se placent juste sur l'échelle.
  const long = tiers?.some((t) => graphemeCount(t.label) > 3);

  return (
    <main className={long ? `${styles.page} ${styles.long}` : styles.page}>
      <h1 className={styles.title}>Stats</h1>
      {stats?.total === 0 && (
        <div className={styles.empty}>
          <p>Aucun opening classé</p>
          <Link to="/partie" className={buttons.tool}>
            Lancer la partie
          </Link>
        </div>
      )}
      {stats && stats.total > 0 && (
        <>
          <Section title={stats.total > 1 ? `${stats.total} openings classés` : "1 opening classé"}>
            <Distribution rows={stats.distribution} />
          </Section>
          {stats.above.length + stats.below.length > 0 && (
            <Section title="À contre-courant de la popularité">
              <div className={styles.sides}>
                <Gaps title="Classés plus haut" gaps={stats.above} total={stats.compared} />
                <Gaps title="Classés plus bas" gaps={stats.below} total={stats.compared} />
              </div>
            </Section>
          )}
          {stats.decades.length > 0 && (
            <Section title="Tier moyen par décennie">
              <Means groups={stats.decades} stops={stats.distribution.length} />
            </Section>
          )}
          {stats.franchises.length > 0 && (
            <Section title="Tier moyen par franchise">
              <Franchises groups={stats.franchises} stops={stats.distribution.length} />
            </Section>
          )}
          {stats.artists.length > 0 && (
            <Section title="Artistes les mieux classés">
              <Means groups={stats.artists.slice(0, ROWS)} stops={stats.distribution.length} thumbs />
            </Section>
          )}
        </>
      )}
    </main>
  );
}

/** Its bars and pills start moving once it is in sight. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver !== "function");
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const watch = new IntersectionObserver(([entry]) => entry?.isIntersecting && setSeen(true), {
      rootMargin: "0px 0px -15% 0px",
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [seen]);
  return (
    <section ref={ref} className={styles.section} data-seen={seen || undefined}>
      <h2 className={styles.heading}>{title}</h2>
      {children}
    </section>
  );
}

function Pill({ tier, className = "" }: { tier: TierDef; className?: string }) {
  return (
    <span
      className={`${styles.pill} ${className}`}
      style={{ "--c": `var(--tier-${tier.color})` } as CSSProperties}
    >
      {tier.label}
    </span>
  );
}

/** --grow and its delay in StatsPage.module.css: the number counts as its bar grows. */
const GROW_MS = 800;
const ROW_MS = 60;

function Count({ n, row }: { n: number; row: number }) {
  const shown = Math.round(useCountUp(n, true, GROW_MS, row * ROW_MS));
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className={styles.sr}>{n}</span>
    </>
  );
}

function Distribution({ rows }: { rows: { tier: TierDef; count: number }[] }) {
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <ul className={styles.distribution}>
      {rows.map(({ tier, count }, i) => (
        <li key={tier.id} style={{ "--row": i } as CSSProperties}>
          <Pill tier={tier} />
          <span className={styles.bar} aria-hidden="true">
            <span style={{ width: `${(count / max) * 100}%` }} />
          </span>
          <span className={styles.number}>
            <Count n={count} row={i} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Gaps({ title, gaps, total }: { title: string; gaps: Gap[]; total: number }) {
  if (gaps.length === 0) return null;
  return (
    <div className={styles.side}>
      <div className={styles.gapHead}>
        <h3>{title}</h3>
        <span aria-hidden="true">Popularité</span>
        <span aria-hidden="true">Tier</span>
      </div>
      <ol>
        {gaps.map(({ theme, tier, rank }) => (
          <li key={theme.id} className={styles.gap} data-theme-id={theme.id}>
            <img className={styles.thumb} src={theme.thumb} alt="" loading="lazy" />
            <div className={styles.text}>
              <span className={styles.opening}>
                <span className={styles.name}>{animeOf(theme)}</span>
                {"\u00a0"}
                <span className={styles.seq}>{`${theme.kind}${theme.sequence}`}</span>
              </span>
              <span className={styles.detail}>{theme.song.title}</span>
            </div>
            <span className={styles.number}>
              {ordinal(rank)}
              <span className={styles.sr}>{` sur ${total} en popularité, tier `}</span>
            </span>
            <Pill tier={tier} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Une ligne par groupe : la pastille du tier le plus proche, posée à la moyenne sur l'échelle des tiers. */
function Means({ groups, stops, thumbs = false }: { groups: Group[]; stops: number; thumbs?: boolean }) {
  return (
    <ol className={styles.means} style={{ "--steps": stops - 1 } as CSSProperties}>
      {groups.map((g, i) => (
        <li
          key={g.key}
          className={thumbs ? `${styles.mean} ${styles.withThumb}` : styles.mean}
          style={{ "--row": i % ROWS } as CSSProperties}
        >
          {thumbs && <img className={styles.thumb} src={g.best.thumb} alt="" loading="lazy" />}
          <div className={styles.text}>
            <span className={styles.name}>{g.name}</span>
            <span className={styles.detail}>{g.count} openings</span>
          </div>
          <span className={styles.scale}>
            <span className={styles.at} style={{ left: `${g.at * 100}%` }}>
              <Pill tier={g.tier} />
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Franchises({ groups, stops }: { groups: Group[]; stops: number }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <Means groups={all ? groups : groups.slice(0, ROWS)} stops={stops} thumbs />
      {groups.length > ROWS && (
        <button
          type="button"
          className={`${buttons.tool} ${styles.more}`}
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Réduire" : `Les ${groups.length} franchises`}
        </button>
      )}
    </>
  );
}
