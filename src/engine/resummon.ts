import type { ContentIndex } from "./data/load";
import type { Rank } from "./data/schema";
import { rosterLimit } from "./buildings";
import { Rng } from "./rng";
import { perkResummonMult } from "./perks";
import { addFeed, createMonster, type GameState, type MonsterInstance } from "./state";

/**
 * Field Guide re-summon (Big Apple Invitational tier 2). Any species the player has ever owned
 * (GameState.discovered) can be called back from the Field Guide as a fresh level 1 monster, for
 * gold by rank. It needs room in the barn, like hatching and taming.
 */
export const RESUMMON_UNLOCK = "field-guide-resummon";

/**
 * Gold per re-summon by rank. Late League 5 / League 6 play earns very roughly 4,000-8,000 gold an
 * hour, so a rank F-D monster is an impulse buy, rank C about an hour of play, and rank A a real
 * decision (most of a day's idle income).
 */
export const RESUMMON_COST: Record<Rank, number> = { F: 1500, E: 3000, D: 6000, C: 12000, B: 25000, A: 60000, S: 120000, X: 240000 };
/** A Grand monster (Grand Fusion) costs more than a rank X mythic to call back. */
export const GRAND_RESUMMON_COST = 400000;

export function resummonUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(RESUMMON_UNLOCK);
}

/** Gold for a re-summon; pass the state to apply the Rerun Rights season perk. */
export function resummonCost(content: ContentIndex, speciesId: string, state?: Pick<GameState, "season">): number {
  const sp = content.species.get(speciesId);
  if (!sp) throw new Error("Unknown monster.");
  return Math.round((sp.grand ? GRAND_RESUMMON_COST : RESUMMON_COST[sp.rank]) * (state ? perkResummonMult(state) : 1));
}

/** Why a species can't be re-summoned right now, or null if it can. */
export function resummonProblem(state: GameState, content: ContentIndex, speciesId: string): string | null {
  if (!resummonUnlocked(state)) return "Re-summoning unlocks with the Big Apple Invitational: Rooftop Round.";
  if (!content.species.has(speciesId)) return "Unknown monster.";
  if (content.species.get(speciesId)!.legendary) return "Legendaries can't be re-summoned. Find them in their den.";
  // Mythics stay out of re-summon unless one has been owned already (made by triple fusion): the same rule as everything else.
  if (!state.discovered.includes(speciesId)) {
    const sp = content.species.get(speciesId)!;
    if (sp.grand) return "Grand monsters come from grand fusion. Make one first.";
    if (sp.mythic) return "Mythics come from triple fusion. Make one first.";
    if (sp.cupPrize) return `Win the ${content.bundle.cups.find((c) => c.prize?.species === speciesId)?.name ?? "weekly cup"} first.`;
    return "You can only re-summon monsters you've owned before.";
  }
  if (state.roster.length >= rosterLimit(state)) return "The barn is full. Release a monster or build a bigger barn first.";
  const cost = resummonCost(content, speciesId, state);
  if (state.gold < cost) return `Needs ${cost} gold.`;
  return null;
}

/** Re-summons a level 1 monster of an ever-owned species for gold. */
export function resummon(state: GameState, content: ContentIndex, speciesId: string, now: number): { state: GameState; monster: MonsterInstance } {
  const problem = resummonProblem(state, content, speciesId);
  if (problem) throw new Error(problem);
  const s = structuredClone(state);
  const rng = new Rng(s.rng);
  s.gold -= resummonCost(content, speciesId, s);
  const m = createMonster(s, content, speciesId, 1, rng, now);
  m.origin = "summoned";
  s.roster.push(m);
  s.rng = rng.state();
  addFeed(s, now, `Re-summoned a ${content.species.get(speciesId)!.name} from the Field Guide.`);
  return { state: s, monster: m };
}
