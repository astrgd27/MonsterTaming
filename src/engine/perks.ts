import type { GameState } from "./state";

/**
 * Season perks (Seasons, Hollywood Showdown tier 3): permanent bonuses bought with Season Tokens.
 * They live in code rather than content because each one changes a rule somewhere in the engine.
 * Rank r of a perk costs `cost * r` tokens (5, 10, 15 for a 3-rank perk at cost 5).
 */
export interface PerkDef {
  id: string;
  name: string;
  /** What one rank does. */
  description: string;
  maxRank: number;
  /** Tokens for rank 1; rank r costs cost * r. */
  cost: number;
}

export const PERKS: readonly PerkDef[] = [
  { id: "xp", name: "Film School", description: "+10% XP from battles and tourneys per rank.", maxRank: 3, cost: 5 },
  { id: "gold", name: "Box Office", description: "+10% gold from battles and tourney prizes per rank.", maxRank: 3, cost: 5 },
  { id: "offline", name: "Late Show", description: "+1 hour offline progress cap per rank.", maxRank: 3, cost: 4 },
  { id: "scout", name: "Second Unit", description: "+1 scouting party.", maxRank: 1, cost: 15 },
  { id: "eggs", name: "Warm Projector", description: "Eggs hatch 15% faster per rank.", maxRank: 3, cost: 4 },
  { id: "resummon", name: "Rerun Rights", description: "Field Guide re-summons cost 20% less per rank.", maxRank: 3, cost: 3 },
  { id: "stipend", name: "Producer's Advance", description: "+15,000 starting gold when a Season closes, per rank.", maxRank: 3, cost: 3 },
];

export function perkRank(state: Pick<GameState, "season"> | { season?: GameState["season"] }, id: string): number {
  return state.season?.perks?.[id] ?? 0;
}

/** XP multiplier from Film School. */
export function perkXpMult(state: Pick<GameState, "season">): number {
  return 1 + 0.1 * perkRank(state, "xp");
}

/** Gold multiplier from Box Office. */
export function perkGoldMult(state: Pick<GameState, "season">): number {
  return 1 + 0.1 * perkRank(state, "gold");
}

/** Extra offline cap from Late Show, in ms. */
export function perkOfflineMs(state: Pick<GameState, "season">): number {
  return perkRank(state, "offline") * 60 * 60 * 1000;
}

/** Hatch time multiplier from Warm Projector. */
export function perkHatchMult(state: Pick<GameState, "season">): number {
  return 1 - 0.15 * perkRank(state, "eggs");
}

/** Re-summon cost multiplier from Rerun Rights. */
export function perkResummonMult(state: Pick<GameState, "season">): number {
  return 1 - 0.2 * perkRank(state, "resummon");
}
