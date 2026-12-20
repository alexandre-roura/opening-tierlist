import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { playFinale } from "../board/finale";
import { AddTierButton, EditTiersButton, type FocusRequest, TierEditor } from "../board/TierEditor";
import { ensureCurrent, getCatalog } from "../db/actions";
import { db } from "../db/db";
import { useFlags, usePlacements, useQueueState, useScoresOf, useTiers } from "../db/hooks";
import { isRevealed, suggestTier, type Verdict, verdictPulse } from "../domain/rating";
import type { Tier } from "../domain/tiers";
import { DuelButton } from "../duel/DuelButton";
import { DuelHost } from "../duel/DuelHost";
import { useSettings } from "../settings/useSettings";
import { useUi } from "../state/ui";
import { usePageTitle } from "../ui/usePageTitle";
import { AutoSync } from "../youtubeMusic/AutoSync";
import {
  moveReplayed,
  rankCurrent,
  redoWithFeedback,
  removeTier,
  skipCurrent,
  skipReviewed,
  toggleReview,
  undoLast,
  undoWithFeedback,
} from "./commands";
import { DndBoard } from "./DndBoard";
import { searchable } from "./find";
import styles from "./GamePage.module.css";
import type { PlayerControls, ReplayInfo } from "./PlayerCard";
import { QuickFind, QuickFindButton } from "./QuickFind";
import { ResumeCard } from "./ResumeCard";
import { ReviewButton } from "./ReviewButton";
import { useEvening } from "./useEvening";
import { useShortcuts } from "./useShortcuts";

/**
 * The game screen: the opening being played, then the tier list. Every action targets the opening on screen: the
 * current one, or a ranked one being replayed (then ranking keys move it, and nothing is ranked nor skipped).
 */
/** The suggested letter's pulse (Board.module.css, `verdict`) with its delay, and a little slack. */
export const PULSE_MS = 1500;
/** The last tile lands first. */
const FINALE_DELAY_MS = 450;

export function GamePage() {
  usePageTitle("Partie");
  // The id `ensureCurrent()` settled on: nothing is shown until the live queue agrees, so a stale opening
  // never flashes on screen (or the empty message before the first draw).
  const [ensured, setEnsured] = useState<{ id: string | null } | null>(null);
  const [synced, setSynced] = useState(false);
  // ensureCurrent() failed (IndexedDB blocked…): rethrown at render, so the route's RouteError shows.
  const [failed, setFailed] = useState<{ error: unknown } | null>(null);
  const queue = useQueueState();
  const placements = usePlacements();
  const tiers = useTiers();
  const settings = useSettings();
  const flags = useFlags();
  const controls = useRef<PlayerControls>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate();
  // « Modifier les tiers » in Paramètres: the page opens in tier edit mode, scrolled to the tier list. Read once,
  // at mount; the request is then dropped from the history entry, so a reload does not reopen the editor.
  const location = useLocation();
  const editRequest = useRef<boolean>((location.state as { editTiers?: unknown } | null)?.editTiers === true);
  // A visit with a request (its navigation state) goes straight to the game, without the resume screen: so does
  // « Reprendre » on the home page, which is that gesture already.
  const asked = useRef(location.state != null);
  // A ranked row of the Liste: the page opens on its replay. Read once and dropped, like the edit request.
  // With `review`, the marked openings to go on with.
  const replayRequest = useRef(location.state as { replay?: unknown; review?: string[] } | null);
  const editing = useUi((s) => s.editingTiers);
  const replayState = useUi((s) => s.replay);
  // Edit mode: whose label field takes the focus (a tier just added, selected; the heir of a deleted one).
  const [focusTier, setFocusTier] = useState<({ id: string } & FocusRequest) | null>(null);
  if (!editing && focusTier !== null) setFocusTier(null);
  const focusOn = (id: string, select: boolean) => setFocusTier((f) => ({ id, select, n: (f?.n ?? 0) + 1 }));

  useEffect(() => {
    let alive = true;
    ensureCurrent()
      .then((id) => {
        if (alive) setEnsured({ id });
      })
      .catch((error: unknown) => {
        if (alive) setFailed({ error });
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!synced && ensured && queue !== undefined && queue.current === ensured.id) setSynced(true);

  const { byId } = getCatalog();
  const currentId = queue?.current ?? null;
  const current = currentId ? (byId.get(currentId) ?? null) : null;

  // The replayed opening, its tile and its tier, read live: the banner follows a move, a rename or a recolour.
  const replayId = replayState?.themeId ?? null;
  const replayTheme = replayId ? byId.get(replayId) : undefined;
  const replayPlacement = replayId ? placements?.find((p) => p.themeId === replayId) : undefined;
  const replayTier = replayPlacement && tiers?.find((t) => t.id === replayPlacement.tier);
  // Two live queries (tiers, placements) may land one render apart: keep the last tier seen meanwhile.
  const lastInfo = useRef<ReplayInfo | null>(null);
  if (replayTier) lastInfo.current = { id: replayTier.id, label: replayTier.label, color: replayTier.color };
  // Until the replay ends, the card keeps the replayed opening (even once its tile is gone): no other one loads.
  const info = replayId ? lastInfo.current : null;
  const replay = replayTheme && info ? { theme: replayTheme, info } : null;
  // The notes of the opening on screen (stored, so they come back on a replay) mark their tier's letter.
  const shownId = (replay?.theme ?? current)?.id ?? null;
  const tagged = useScoresOf(shownId);
  const scores = tagged?.themeId === shownId ? tagged.scores : undefined;
  // Only once the note is revealed: before, nothing on the board hints at it.
  const noteAsked = useUi((s) => s.noteShownFor !== null && s.noteShownFor === shownId);
  const suggestedId =
    scores && tiers && isRevealed(scores, noteAsked) ? (suggestTier(scores, tiers)?.id ?? null) : null;

  // When the note is revealed, the suggested letter pulses once (« it would go there »): again only when it is
  // revealed again or points elsewhere, never for an opening that arrives already rated. Nothing is ranked.
  const [pulse, setPulse] = useState<{ tier: Tier; n: number } | null>(null);
  const lastVerdict = useRef<Verdict | null>(null);
  const verdictKnown = shownId !== null && scores !== undefined && tiers !== undefined;
  const verdictTier = verdictKnown ? suggestedId : null;
  useEffect(() => {
    if (!verdictKnown || shownId === null) return;
    const next = { themeId: shownId, tier: verdictTier };
    const tier = verdictPulse(lastVerdict.current, next);
    lastVerdict.current = next;
    if (tier) setPulse((p) => ({ tier, n: (p?.n ?? 0) + 1 }));
  }, [verdictKnown, shownId, verdictTier]);
  useEffect(() => {
    if (!pulse) return;
    const t = setTimeout(() => setPulse(null), PULSE_MS);
    return () => clearTimeout(t);
  }, [pulse]);

  // The replayed tile is gone (Annuler took its placement back): the replay ends. Undoing its rank makes it the
  // current opening again: it then keeps playing as is, and the opening that was waiting is not resumed.
  // That case waits for the live queue to show it as current too: ending the replay sooner would load the opening
  // that was waiting for one render (its version reset), then the undone one again.
  const gone = replayId !== null && placements !== undefined && (!replayTheme || !replayPlacement);
  const [endAs, setEndAs] = useState<{ themeId: string; restore: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!gone || !replayId) return;
    let alive = true;
    db.meta
      .get("queue")
      .then((q) => {
        if (alive) setEndAs({ themeId: replayId, restore: q?.value.current !== replayId });
      })
      .catch(console.error);
    return () => {
      alive = false;
    };
  }, [gone, replayId]);
  const liveCurrent = queue?.current;
  useLayoutEffect(() => {
    if (!endAs) return;
    if (useUi.getState().replay?.themeId !== endAs.themeId) {
      setEndAs(null);
      return;
    }
    if (!endAs.restore && liveCurrent !== endAs.themeId) return;
    setEndAs(null);
    useUi.getState().endReplay({ restore: endAs.restore });
  }, [endAs, liveCurrent]);
  // Leaving the page ends a replay, without a resume left over for the next visit, and the tier edit mode.
  // Here rather than in the edit button: that one mounts with the board, after an edit request from Paramètres
  // turned the mode on, and StrictMode's remount of it would turn the mode off again.
  useEffect(
    () => () => {
      useUi.getState().endReplay();
      useUi.setState({ returning: null, editingTiers: false, ratingOpen: false, noteShownFor: null });
    },
    [],
  );

  useEffect(() => {
    if (!editRequest.current) return;
    useUi.getState().setEditingTiers(true);
    navigate(".", { replace: true, state: null });
  }, [navigate]);

  useEffect(() => {
    // Dropped too: a later reload may open on the resume screen.
    if ((location.state as { resume?: unknown } | null)?.resume === true)
      navigate(".", { replace: true, state: null });
  }, [location, navigate]);

  // Started before the first card, so the current opening never loads first; it then starts as a new one on return.
  // An opening that is not ranked any more, or out of the catalogue, ends its replay at once (`gone`).
  useEffect(() => {
    const { replay: id, review } = replayRequest.current ?? {};
    if (typeof id !== "string") return;
    const resume = { mode: "clip", time: 0, themeId: null, positions: {}, playing: true } as const;
    useUi.getState().startReplay(id, resume, review);
    navigate(".", { replace: true, state: null });
  }, [navigate]);

  const skip = () => {
    if (current) skipCurrent(current.id).catch(console.error);
  };
  const back = () => useUi.getState().endReplay();
  const startReplay = (themeId: string, review?: string[]) => {
    const ui = useUi.getState();
    if (ui.editingTiers || !byId.has(themeId) || !placements?.some((p) => p.themeId === themeId)) return;
    ui.startReplay(
      themeId,
      {
        mode: ui.mode,
        time: controls.current?.position() ?? 0,
        themeId: current?.id ?? null,
        positions: ui.positions,
        playing: ui.playing,
      },
      review,
    );
  };
  // The marked openings that can be replayed, oldest mark first.
  const toReview = [...(flags ?? [])].filter(
    (id) => byId.has(id) && placements?.some((p) => p.themeId === id),
  );
  const startReview = () => {
    const [first, ...rest] = toReview;
    if (first === undefined) return;
    startReplay(first, rest);
    // The player back in sight: « Garder » and « Passer » are there.
    window.scrollTo?.(0, 0);
  };

  // « / »: the search among the ranked openings. None in edit mode (nothing is replayed there), nor with none ranked.
  const [finding, setFinding] = useState(false);
  const finder = useRef<HTMLButtonElement>(null);
  const closeFind = useCallback(() => setFinding(false), []);
  const ranked = useMemo(() => searchable(placements ?? [], byId, tiers ?? []), [placements, byId, tiers]);
  const canFind = !editing && ranked.length > 0;
  if (finding && !canFind) setFinding(false);
  const openFind = () => {
    // It would open out of sight: behind the fullscreen video, or under a modal dialog.
    if (!canFind || document.fullscreenElement || document.querySelector("dialog[open]")) return;
    useUi.getState().setRatingOpen(false);
    setFinding(true);
  };

  // Until the page shows the live queue (and its tiers), shortcuts do nothing: no rank, skip or undo blind.
  const ready = synced && placements !== undefined && tiers !== undefined && settings !== undefined;
  const { phase, recent, resume, resumed } = useEvening({
    ready,
    asked: asked.current,
    waiting: current !== null,
    placements,
  });
  // Nor do they on the resume screen, where Space resumes.
  const live = ready && phase === "game";
  const ifLive =
    <A extends unknown[]>(fn: (...args: A) => void) =>
    (...args: A) => {
      // The menu of a tile has its own keys.
      if (live && !useUi.getState().tileMenu) fn(...args);
    };

  // Escape closes the notes first; the replay ends on the next one.
  const leave = ifLive(() => {
    const ui = useUi.getState();
    if (finding) closeFind();
    else if (ui.ratingOpen) ui.setRatingOpen(false);
    else back();
  });

  useShortcuts(
    {
      onRank: ifLive((tier) => {
        const replaying = useUi.getState().replay?.themeId;
        if (replaying) moveReplayed(tier, undefined, replaying).catch(console.error);
        else if (current) rankCurrent(tier, undefined, current.id).catch(console.error);
      }),
      onToggle: phase === "resume" ? resume : ifLive(() => controls.current?.toggle()),
      onMode: ifLive(() => controls.current?.switchMode()),
      onIntro: ifLive(() => controls.current?.selectIntro()),
      onSkip: ifLive(() => {
        const { replay: on, review } = useUi.getState();
        if (on && review) skipReviewed(on.themeId).catch(console.error);
        else if (on) back();
        else skip();
      }),
      onUndo: ifLive(() => undoWithFeedback(undoLast)),
      onRedo: ifLive(redoWithFeedback),
      onReplay: ifLive((id) => startReplay(id)),
      onFind: ifLive(openFind),
      onBack: () => {
        // The notes opened from a tile's menu.
        if (useUi.getState().tileMenu) useUi.setState({ tileMenu: null });
        else leave();
      },
      onRate: ifLive(() => {
        const ui = useUi.getState();
        ui.setRatingOpen(!ui.ratingOpen);
      }),
      onMute: ifLive(() => controls.current?.toggleMute()),
      onJump: ifLive((side) => controls.current?.jump(side)),
      onVolume: (dir) => live && (controls.current?.stepVolume(dir) ?? false),
      onFlag: ifLive(() => {
        if (shownId) toggleReview(shownId).catch(console.error);
      }),
    },
    tiers ?? [],
  );

  // The last opening has just been ranked: the board builds itself again, once its tile has landed.
  const hadCurrent = useRef(false);
  const finished = live && currentId === null && !replayId && placements.length > 0;
  useEffect(() => {
    if (!finished) {
      if (live && currentId !== null) hadCurrent.current = true;
      return;
    }
    if (!hadCurrent.current) return;
    hadCurrent.current = false;
    const t = setTimeout(() => {
      const board = document.querySelector("[data-board]");
      if (board) playFinale(board);
    }, FINALE_DELAY_MS);
    return () => clearTimeout(t);
  }, [finished, live, currentId]);

  // Once the board is on screen, the requested edit mode brings its heading into view (once).
  useEffect(() => {
    if (!live || !editRequest.current) return;
    editRequest.current = false;
    heading.current?.scrollIntoView?.({ block: "start" });
  }, [live]);

  if (failed) throw failed.error;
  if (ready && phase === "resume") {
    return (
      <main className={styles.resume}>
        <ResumeCard recent={recent} tiers={tiers} byId={byId} onResume={resume} />
      </main>
    );
  }
  if (!live) return null;

  // Its tiles go to the next tier (the previous one for the last): that tier's label field takes the focus.
  const deleteTier = (id: string, index: number) => {
    const heir = tiers[index + 1] ?? tiers[index - 1];
    removeTier(id)
      .then(() => {
        if (heir) focusOn(heir.id, false);
      })
      .catch(console.error);
  };

  return (
    <main className={resumed ? styles.arrive : undefined}>
      <AutoSync />
      {finding && canFind && (
        <QuickFind openings={ranked} onPick={(id) => startReplay(id)} onClose={closeFind} opener={finder} />
      )}
      <DndBoard
        tiers={tiers}
        current={current}
        placements={placements}
        byId={byId}
        onSkip={skip}
        controls={controls}
        clipLen={settings.clipLen}
        startMode={settings.startMode}
        sound={settings.sound}
        replay={replay}
        onReplay={startReplay}
        onBack={back}
        suggestedId={suggestedId}
        pulse={pulse}
        empty={<h1 className={styles.empty}>Tout est classé pour l'instant</h1>}
        heading={
          <div className={styles.headingRow}>
            <h2 ref={heading} className={styles.heading}>
              Tier list
            </h2>
            <div className={styles.headingTools}>
              {canFind && (
                <QuickFindButton ref={finder} open={finding} onToggle={finding ? closeFind : openFind} />
              )}
              <DuelButton tiers={tiers} placements={placements} />
              {toReview.length > 0 && !replayId && !editing && <ReviewButton onClick={startReview} />}
              <EditTiersButton />
            </div>
          </div>
        }
        tierEditor={(tier, index) => (
          <TierEditor
            tier={tier}
            index={index}
            count={tiers.length}
            onDelete={() => deleteTier(tier.id, index)}
            focus={focusTier?.id === tier.id ? focusTier : null}
          />
        )}
      />
      <DuelHost
        tiers={tiers}
        placements={placements}
        byId={byId}
        clipLen={settings.clipLen}
        startMode={settings.startMode}
        controls={controls}
      />
      {editing && <AddTierButton tiers={tiers} onAdded={(id) => focusOn(id, true)} />}
    </main>
  );
}
