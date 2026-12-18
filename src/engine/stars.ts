import type { ContentIndex } from "./data/load";
import { MAX_LEVEL } from "./leveling";
import { addFeed, addItem, displayName, findMonster, type GameState } from "./state";

/**
 * Star ranks (Hollywood Showdown tier 1). A level 99 monster can rank up to gain a star, up to
 * five. Each star adds STAR_STAT_BONUS (+5%) to every stat (stats.ts); the level stays 99. Ranking
 * up costs Gold Stars (a material from League 8 tourneys, legendary dens and late expeditions)
 * plus gold, rising with each star. Fused children keep floor(average parent stars / 2) (fusion.ts).
 */
export const STAR_RANKS_UNLOCK = "star-ranks";
export const MAX_STARS = 5;
export const GOLD_STAR = "gold-star";

/**
 * Cost of the next star, indexed by the stars a monster has now (0 -> 1 is index 0). Late League 7
 * and League 8 idle play earns very roughly 15,000-25,000 gold an hour, so the first star is a
 * couple of hours of gold and the fifth most of a day; Gold Stars are the real limit.
 */
export const STAR_COSTS: readonly { goldStars: number; gold: number }[] = [
  { goldStars: 2, gold: 20_000 },
  { goldStars: 4, gold: 40_000 },
  { goldStars: 6, gold: 70_000 },
  { goldStars: 10, gold: 110_000 },
  { goldStars: 15, gold: 160_000 },
];

export function starRanksUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(STAR_RANKS_UNLOCK);
}

/** What the next star costs, or null at the cap. */
export function rankUpCost(stars: number): { goldStars: number; gold: number } | null {
  const c = STAR_COSTS[stars];
  if (!c || stars >= MAX_STARS) return null;
  return { ...c };
}

/** Why a monster can't rank up right now, or null if it can. */
export function rankUpProblem(state: GameState, content: ContentIndex, uid: string): string | null {
  if (!starRanksUnlocked(state)) return "Star ranks unlock with the Hollywood Showdown: Drive-In Double Feature.";
  const m = state.roster.find((r) => r.uid === uid);
  if (!m || !content.species.has(m.species)) return "Unknown monster.";
  if (m.stars >= MAX_STARS) return `Already at ${MAX_STARS} stars.`;
  if (m.level < MAX_LEVEL) return `Only level ${MAX_LEVEL} monsters can rank up.`;
  const cost = rankUpCost(m.stars)!;
  if ((state.inventory[GOLD_STAR] ?? 0) < cost.goldStars) return `Needs ${cost.goldStars} Gold Stars.`;
  if (state.gold < cost.gold) return `Needs ${cost.gold} gold.`;
  return null;
}

/** Ranks a level 99 monster up one star for Gold Stars and gold. */
export function rankUp(state: GameState, content: ContentIndex, uid: string, now: number): GameState {
  const problem = rankUpProblem(state, content, uid);
  if (problem) throw new Error(problem);
  const s = structuredClone(state);
  const m = findMonster(s, uid);
  const cost = rankUpCost(m.stars)!;
  addItem(s, GOLD_STAR, -cost.goldStars);
  s.gold -= cost.gold;
  m.stars++;
  addFeed(s, now, `${displayName(content, m)} ranked up to ${"★".repeat(m.stars)}!`);
  return s;
}

/** "★★☆☆☆"-style label; empty for a monster with no stars. */
export function starLabel(stars: number | undefined): string {
  return stars ? "★".repeat(stars) : "";
}
