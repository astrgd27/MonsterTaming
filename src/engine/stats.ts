import type { Species, StatKey, Stats } from "./data/schema";
import { STAT_KEYS } from "./data/schema";
import type { MonsterInstance, Temperament } from "./state";

const TEMPERAMENT_LEAN: Record<Temperament, Partial<Record<StatKey, number>>> = {
  steady: {},
  brave: { atk: 1.1, def: 0.9 },
  sturdy: { def: 1.1, agi: 0.9 },
  clever: { wis: 1.1, atk: 0.9 },
  speedy: { agi: 1.1, hp: 0.9 },
  hardy: { hp: 1.1, wis: 0.9 },
  jittery: { agi: 1.15, def: 0.85 },
  lazy: { hp: 1.15, agi: 0.85 },
};

/** Each star tier (star ranks, Hollywood Showdown tier 1) adds this much to every stat. */
export const STAR_STAT_BONUS = 0.05;

/** Each ascended star (Ascension, post-game: stars 6-10) adds this much to every stat. */
export const ASCENSION_STAT_BONUS = 0.04;

/** A mutation (mutation fusion, Space Coast Grand Prix tier 1) adds this much to every stat. */
export const MUTATION_STAT_BONUS = 0.1;

/**
 * Effective stats for a monster: base + growth per level, scaled by potentials (0..31 adds up to +15%),
 * temperament lean, plus level (+2% per plus), stars (+5% per star), ascended stars (+4% each) and a mutation (+10%). Gear and traits are applied later in battle.
 */
export function computeStats(
  species: Species,
  m: Pick<MonsterInstance, "level" | "potentials" | "temperament" | "plus"> & { stars?: number; ascended?: number; mutation?: unknown },
): Stats {
  const out = {} as Stats;
  for (const k of STAT_KEYS) {
    const raw = species.baseStats[k] + species.growth[k] * (m.level - 1);
    const potential = 1 + (m.potentials[k] / 31) * 0.15;
    const lean = TEMPERAMENT_LEAN[m.temperament][k] ?? 1;
    const plus = 1 + m.plus * 0.02;
    const stars = 1 + (m.stars ?? 0) * STAR_STAT_BONUS;
    const ascended = m.ascended ? 1 + m.ascended * ASCENSION_STAT_BONUS : 1;
    const mutated = m.mutation ? 1 + MUTATION_STAT_BONUS : 1;
    out[k] = Math.max(k === "hp" ? 1 : 0, Math.round(raw * potential * lean * plus * stars * ascended * mutated));
  }
  return out;
}
