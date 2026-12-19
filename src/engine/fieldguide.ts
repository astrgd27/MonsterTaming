import type { ContentIndex } from "./data/load";
import { addFeed, type GameState } from "./state";

/**
 * Field Guide completion. Every species counts toward its family (seasonal event species
 * included), and special recipes are tracked on their own. Discovering half of a family, and
 * all of it, pays a one-time reward claimed from the Field Guide once League 2 is cleared
 * (GUIDE_REWARDS_UNLOCK). Rewards scale with family size.
 */
export const GUIDE_REWARDS_UNLOCK = "league-3";
/** Gold per species in the family for discovering half of it. */
export const GUIDE_HALF_GOLD_PER_SPECIES = 150;
/** Gold per species in the family for discovering all of it. */
export const GUIDE_FULL_GOLD_PER_SPECIES = 600;
export const GUIDE_MILESTONES = [50, 100] as const;
export type GuideMilestone = (typeof GUIDE_MILESTONES)[number];

export interface FamilyProgress {
  family: string;
  found: number;
  total: number;
  /** 0-100, rounded down. */
  percent: number;
}

/** Discovery per family with monsters, in content order. */
export function familyProgress(state: GameState, content: ContentIndex): FamilyProgress[] {
  const found = new Set(state.discovered);
  const out: FamilyProgress[] = [];
  for (const f of content.bundle.families) {
    const list = content.bundle.species.filter((s) => s.family === f.id);
    if (!list.length) continue;
    const n = list.filter((s) => found.has(s.id)).length;
    out.push({ family: f.id, found: n, total: list.length, percent: Math.floor((n / list.length) * 100) });
  }
  return out;
}

/** Overall completion: species, special recipes, triple recipes and grand recipes. */
export function guideTotals(state: GameState, content: ContentIndex) {
  const species = content.bundle.species.length;
  const found = content.bundle.species.filter((s) => state.discovered.includes(s.id)).length;
  const allRecipes = [...content.bundle.specialRecipes, ...content.bundle.tripleRecipes, ...content.bundle.grandRecipes];
  const recipes = allRecipes.length;
  const recipesFound = allRecipes.filter((r) => state.recipesFound.includes(r.id)).length;
  return { species, found, recipes, recipesFound, percent: Math.floor(((found + recipesFound) / Math.max(1, species + recipes)) * 100) };
}

export function guideRewardKey(family: string, milestone: GuideMilestone) {
  return `${family}:${milestone}`;
}

/** Gold a family milestone pays. */
export function guideRewardGold(content: ContentIndex, family: string, milestone: GuideMilestone): number {
  const total = content.bundle.species.filter((s) => s.family === family).length;
  return total * (milestone === 100 ? GUIDE_FULL_GOLD_PER_SPECIES : GUIDE_HALF_GOLD_PER_SPECIES);
}

/** Why a milestone can't be claimed, or null if it can. */
export function guideRewardProblem(state: GameState, content: ContentIndex, family: string, milestone: GuideMilestone): string | null {
  if (!state.unlocks.includes(GUIDE_REWARDS_UNLOCK)) return "Field Guide rewards open after the County Fair Cup.";
  const p = familyProgress(state, content).find((x) => x.family === family);
  if (!p) return "Unknown family.";
  if ((state.guideRewards ?? []).includes(guideRewardKey(family, milestone))) return "Already claimed.";
  if (p.found * 100 < p.total * milestone) return `Discover ${Math.ceil((p.total * milestone) / 100)} of ${p.total} first.`;
  return null;
}

/** Claims a family milestone reward. */
export function claimGuideReward(state: GameState, content: ContentIndex, family: string, milestone: GuideMilestone, now: number): GameState {
  const problem = guideRewardProblem(state, content, family, milestone);
  if (problem) throw new Error(problem);
  const s = structuredClone(state);
  const gold = guideRewardGold(content, family, milestone);
  s.guideRewards = [...(s.guideRewards ?? []), guideRewardKey(family, milestone)];
  s.gold += gold;
  addFeed(s, now, `Field Guide: ${milestone}% of the ${content.families.get(family)?.name ?? family} family found. Reward: ${gold} gold.`);
  return s;
}

/** Every milestone claimable right now. */
export function claimableGuideRewards(state: GameState, content: ContentIndex): { family: string; milestone: GuideMilestone }[] {
  const out: { family: string; milestone: GuideMilestone }[] = [];
  for (const p of familyProgress(state, content)) {
    for (const m of GUIDE_MILESTONES) if (!guideRewardProblem(state, content, p.family, m)) out.push({ family: p.family, milestone: m });
  }
  return out;
}
