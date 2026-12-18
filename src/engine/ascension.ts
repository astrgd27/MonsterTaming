import type { ContentIndex } from "./data/load";
import { LIBERTY_MEDAL } from "./cups";
import { MAX_LEVEL } from "./leveling";
import { postGameUnlocked } from "./liberty";
import { GOLD_STAR, MAX_STARS } from "./stars";
import { addFeed, addItem, displayName, findMonster, type GameState } from "./state";

/**
 * Ascension (post-game). A level 99 monster with five stars can ascend past them, up to ten stars in
 * all: each ascended star adds ASCENSION_STAT_BONUS (+4%) to every stat (stats.ts). It costs Liberty
 * Medals and Gold Stars, rising with each step. Liberty Medals come only from League 10 first clears
 * (10 in all), the weekly cup (1 a week) and Marathon milestones (up to 2 a day), so ascension is
 * paced by the calendar. Ascended stars stay through Seasons; a fused child starts over at 0.
 */
export const MAX_ASCENDED = 5;
/** Total star display cap: five stars plus five ascended. */
export const MAX_TOTAL_STARS = MAX_STARS + MAX_ASCENDED;

/** Cost of the next ascended star, indexed by ascended stars now (6th star is index 0). 15 medals and 100 Gold Stars in all. */
export const ASCENSION_COSTS: readonly { medals: number; goldStars: number }[] = [
  { medals: 1, goldStars: 10 },
  { medals: 2, goldStars: 15 },
  { medals: 3, goldStars: 20 },
  { medals: 4, goldStars: 25 },
  { medals: 5, goldStars: 30 },
];

export function ascensionUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return postGameUnlocked(state);
}

/** What the next ascended star costs, or null at the cap. */
export function ascendCost(ascended: number): { medals: number; goldStars: number } | null {
  if (ascended >= MAX_ASCENDED) return null;
  const c = ASCENSION_COSTS[ascended];
  return c ? { ...c } : null;
}

/** Why a monster can't ascend right now, or null if it can. */
export function ascendProblem(state: GameState, content: ContentIndex, uid: string): string | null {
  if (!ascensionUnlocked(state)) return "Ascension opens after you win the Liberty League Finals.";
  const m = state.roster.find((r) => r.uid === uid);
  if (!m || !content.species.has(m.species)) return "Unknown monster.";
  if (m.ascended >= MAX_ASCENDED) return `Already at ${MAX_TOTAL_STARS} stars.`;
  if (m.stars < MAX_STARS) return `Only ${MAX_STARS}-star monsters can ascend.`;
  if (m.level < MAX_LEVEL) return `Only level ${MAX_LEVEL} monsters can ascend.`;
  const cost = ascendCost(m.ascended)!;
  if ((state.inventory[LIBERTY_MEDAL] ?? 0) < cost.medals) return `Needs ${cost.medals} Liberty Medal${cost.medals > 1 ? "s" : ""}.`;
  if ((state.inventory[GOLD_STAR] ?? 0) < cost.goldStars) return `Needs ${cost.goldStars} Gold Stars.`;
  return null;
}

/** Ascends a five-star monster one step past five stars. */
export function ascend(state: GameState, content: ContentIndex, uid: string, now: number): GameState {
  const problem = ascendProblem(state, content, uid);
  if (problem) throw new Error(problem);
  const s = structuredClone(state);
  const m = findMonster(s, uid);
  const cost = ascendCost(m.ascended)!;
  addItem(s, LIBERTY_MEDAL, -cost.medals);
  addItem(s, GOLD_STAR, -cost.goldStars);
  m.ascended++;
  addFeed(s, now, `${displayName(content, m)} ascended to ${MAX_STARS + m.ascended} stars!`);
  return s;
}

/** "★★★★★✪✪"-style label: stars, then ascended stars. Empty for none. */
export function fullStarLabel(stars: number, ascended = 0): string {
  return "★".repeat(stars) + "✪".repeat(ascended);
}
