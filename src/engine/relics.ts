import type { ContentIndex } from "./data/load";
import type { TraitEffect } from "./data/schema";
import type { GameState } from "./state";

/**
 * Relics (Tornado Alley Classic final): team-wide passives. Relics are items of kind "relic";
 * gaining one adds it to GameState.relics (a second copy pays RELIC_DUPLICATE_GOLD instead).
 * When entering a tourney the player may bring RELICS_PER_TEAM relic; its effects apply to every
 * team member (stat-mult effects may be limited to a family or element), and "fight-heal"
 * restores HP or MP to the standing team at the start of each fight. Inert until `relics` is owned.
 */
export const RELICS_UNLOCK = "relics";
export const RELICS_PER_TEAM = 1;
export const RELIC_DUPLICATE_GOLD = 2500;

export function relicsUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(RELICS_UNLOCK);
}

/** Relics the player can bring right now (none before the unlock). */
export function usableRelics(state: GameState): string[] {
  return relicsUnlocked(state) ? [...(state.relics ?? [])] : [];
}

/** Why a relic can't be brought, or null if it can (null relic = none, always fine). */
export function relicProblem(state: GameState, content: ContentIndex, relic: string | null | undefined): string | null {
  if (!relic) return null;
  if (!relicsUnlocked(state)) return "Relics unlock with the Tornado Alley Classic final.";
  if (!content.items.get(relic)?.relic) return "That isn't a relic.";
  if (!(state.relics ?? []).includes(relic)) return "You don't have that relic.";
  return null;
}

/** What a relic does for one team member: trait-shaped effects and whether weather dampening is ignored. */
export function relicMemberMods(content: ContentIndex, relic: string, speciesId: string): { effects: TraitEffect[]; weatherShield: boolean } {
  const def = content.items.get(relic)?.relic;
  const sp = content.species.get(speciesId);
  const effects: TraitEffect[] = [];
  let weatherShield = false;
  for (const eff of def?.effects ?? []) {
    if (eff.type === "stat-mult") {
      if (eff.family && sp?.family !== eff.family) continue;
      if (eff.element && !sp?.elements.includes(eff.element)) continue;
      effects.push({ type: "stat-mult", stat: eff.stat, mult: eff.mult });
    } else if (eff.type === "regen") effects.push({ type: "regen", resource: eff.resource, percentPerTurn: eff.percentPerTurn });
    else if (eff.type === "element-resist") effects.push({ type: "element-resist", element: eff.element, mult: eff.mult });
    else if (eff.type === "weather-shield") weatherShield = true;
  }
  return { effects, weatherShield };
}

/** Share of max HP and MP a relic restores at the start of each tourney fight. */
export function relicFightHeal(content: ContentIndex, relic: string | null | undefined): { hp: number; mp: number } {
  const out = { hp: 0, mp: 0 };
  for (const eff of (relic ? content.items.get(relic)?.relic?.effects : undefined) ?? []) {
    if (eff.type === "fight-heal") out[eff.resource] += eff.percent;
  }
  return out;
}

/** Adds a relic to the collection (mutates `s`); a duplicate turns into gold. Returns true if new. */
export function gainRelic(s: GameState, relic: string): boolean {
  s.relics ??= [];
  if (s.relics.includes(relic)) {
    s.gold += RELIC_DUPLICATE_GOLD;
    return false;
  }
  s.relics.push(relic);
  return true;
}
