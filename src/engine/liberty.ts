import type { ContentIndex } from "./data/load";
import type { Tourney } from "./data/schema";
import { addFeed, type GameState } from "./state";

/**
 * Liberty League Finals (League 10). Three tiers, teams of six, and a "no repeats from earlier
 * rounds" rule: every monster on the team that first clears a no-repeats tier is written down for
 * good (League 10 is never reset by Seasons), and none of them may enter a later no-repeats tier of
 * the same league. Clearing all three takes a roster of 18 strong monsters. A fused or re-summoned
 * child is a new monster with a new uid, so it may play again.
 *
 * Clearing the National Championship (the tier that grants post-game) is the champion moment: a
 * celebratory feed entry, the champion title in the header, and the post-game systems (weekly
 * cups, Ascension and Marathon mode).
 */
export const LEAGUE_10_UNLOCK = "league-10";
export const POST_GAME_UNLOCK = "post-game";
export const CHAMPION_TITLE = "Liberty League Champion";

export function postGameUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(POST_GAME_UNLOCK);
}

export function isChampion(state: GameState): boolean {
  return state.liberty.championAt !== null;
}

/** Uids that won an earlier no-repeats tier of this tourney's league (empty for other tourneys). */
export function usedInEarlierRounds(state: GameState, content: ContentIndex, t: Tourney): Set<string> {
  const out = new Set<string>();
  if (!t.restrict?.noRepeats) return out;
  for (const [id, uids] of Object.entries(state.liberty.teams)) {
    const other = content.tourneys.get(id);
    if (!other?.restrict?.noRepeats || other.league !== t.league || other.tier >= t.tier) continue;
    for (const uid of uids) out.add(uid);
  }
  return out;
}

/** The no-repeats rule for one monster, or null if it may enter. */
export function repeatProblem(state: GameState, content: ContentIndex, t: Tourney, uid: string): string | null {
  if (!usedInEarlierRounds(state, content, t).has(uid)) return null;
  return "No repeats from earlier rounds: a monster that won an earlier round of the finals can't enter this one.";
}

/**
 * After a first clear: writes the winning team down for a no-repeats tier, and crowns the champion
 * when the tier grants post-game. Mutates `s` (called inside runTourney on its clone).
 */
export function recordLibertyClear(s: GameState, t: Tourney, uids: readonly string[], now: number) {
  if (t.restrict?.noRepeats && !s.liberty.teams[t.id]) s.liberty.teams[t.id] = [...uids];
  if (t.grants.includes(POST_GAME_UNLOCK) && s.liberty.championAt === null) {
    s.liberty.championAt = now;
    addFeed(s, now, `🎆 Fireworks over the reservoir! Your team is the ${CHAMPION_TITLE}! The bandstand crowd won't stop cheering. Weekly cups, Ascension and Marathon mode are open.`);
  }
}
