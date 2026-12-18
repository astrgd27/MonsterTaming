import type { ContentIndex } from "./data/load";
import { guideTotals } from "./fieldguide";
import { PERKS, perkRank, type PerkDef } from "./perks";
import { addFeed, type GameState } from "./state";

/**
 * Seasons, a light prestige loop (Hollywood Showdown tier 3). The player may close the Season:
 * tourney clears for leagues 1-8 reset (unlock keys and every system stay), gold drops to a
 * starting stipend and every monster goes back to level 1 (stars, plus levels, skills, gear and
 * traits stay). Closing pays Season Tokens for what the Season achieved; tokens buy permanent
 * perks (perks.ts). Re-clearing a tourney in a later Season pays its first-clear gold and XP
 * again, but never re-grants unlocks or first-clear items.
 */
export const SEASONS_UNLOCK = "seasons";
/** Gold on hand after closing, before the Producer's Advance perk. */
export const SEASON_STIPEND = 10_000;
export const STIPEND_PER_RANK = 15_000;
/** Tourneys in leagues up to this one reset when a Season closes. */
export const SEASON_RESET_MAX_LEAGUE = 8;
/** Tokens per legendary den beaten this Season (each den counts once). */
export const TOKENS_PER_DEN = 3;

export function seasonsUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(SEASONS_UNLOCK);
}

export interface TokenBreakdown {
  /** Sum of league numbers of main tourneys cleared (leagues 1-8). */
  mainLeagues: number;
  sideCups: number;
  dens: number;
  guidePercent: number;
  total: number;
}

/**
 * Season Tokens for closing now:
 *   floor((sum of league numbers of main tourneys cleared + 2 per side cup cleared) / 4)
 *   + 3 per legendary den beaten this Season + floor(Field Guide % / 10).
 * A full Season (all 24 main tiers and 8 side cups, all 6 dens, a 100% Field Guide) pays 31 + 18 + 10 = 59.
 */
export function seasonTokens(state: GameState, content: ContentIndex): TokenBreakdown {
  let mainLeagues = 0;
  let sideCups = 0;
  for (const id of state.clearedTourneys) {
    const t = content.tourneys.get(id);
    if (!t || t.league > SEASON_RESET_MAX_LEAGUE) continue;
    if (t.track === "main") mainLeagues += t.league;
    else sideCups++;
  }
  const dens = state.season.densBeaten.length;
  const guidePercent = guideTotals(state, content).percent;
  const total = Math.floor((mainLeagues + 2 * sideCups) / 4) + TOKENS_PER_DEN * dens + Math.floor(guidePercent / 10);
  return { mainLeagues, sideCups, dens, guidePercent, total };
}

/** Gold the player starts the next Season with. */
export function seasonStipend(state: GameState): number {
  return SEASON_STIPEND + STIPEND_PER_RANK * perkRank(state, "stipend");
}

/** The tourney a Season must clear before it can close (so every Season is earned, once). */
export const SEASON_FINAL = "hollywood-3";

export function closeSeasonProblem(state: GameState): string | null {
  if (!seasonsUnlocked(state)) return "Seasons unlock with the Hollywood Showdown final.";
  if (!state.clearedTourneys.includes(SEASON_FINAL)) return "Win the Hollywood Showdown final this Season to close it.";
  return null;
}

/**
 * Closes the Season: resets what's listed above, keeps everything else, and pays tokens.
 * Only after this Season's Showdown final, so a Season can't be closed again straight away for
 * free tokens or stipend gold.
 */
export function closeSeason(state: GameState, content: ContentIndex, now: number): { state: GameState; tokens: number } {
  const problem = closeSeasonProblem(state);
  if (problem) throw new Error(problem);
  const s = structuredClone(state);
  const { total } = seasonTokens(s, content);
  const resets = (id: string) => (content.tourneys.get(id)?.league ?? 0) <= SEASON_RESET_MAX_LEAGUE;
  for (const id of s.clearedTourneys) if (resets(id) && !s.season.pastClears.includes(id)) s.season.pastClears.push(id);
  s.clearedTourneys = s.clearedTourneys.filter((id) => !resets(id));
  s.gold = seasonStipend(s);
  for (const m of s.roster) {
    m.level = 1;
    m.xp = 0;
  }
  s.season.tokens += total;
  s.season.number++;
  s.season.densBeaten = [];
  addFeed(s, now, `Season ${s.season.number - 1} closed. +${total} Season Tokens. Season ${s.season.number} begins!`);
  return { state: s, tokens: total };
}

/** Tokens for the next rank of a perk, or null at its max rank. */
export function perkCost(state: GameState, perk: PerkDef): number | null {
  const rank = perkRank(state, perk.id);
  return rank >= perk.maxRank ? null : perk.cost * (rank + 1);
}

export function buyPerkProblem(state: GameState, perkId: string): string | null {
  if (!seasonsUnlocked(state)) return "Seasons unlock with the Hollywood Showdown final.";
  const perk = PERKS.find((p) => p.id === perkId);
  if (!perk) return "Unknown perk.";
  const cost = perkCost(state, perk);
  if (cost === null) return "Already at max rank.";
  if (state.season.tokens < cost) return `Needs ${cost} Season Tokens.`;
  return null;
}

export function buyPerk(state: GameState, perkId: string, now: number): GameState {
  const problem = buyPerkProblem(state, perkId);
  if (problem) throw new Error(problem);
  const s = structuredClone(state);
  const perk = PERKS.find((p) => p.id === perkId)!;
  s.season.tokens -= perkCost(s, perk)!;
  s.season.perks[perk.id] = perkRank(s, perk.id) + 1;
  addFeed(s, now, `Bought ${perk.name} rank ${s.season.perks[perk.id]}.`);
  return s;
}
