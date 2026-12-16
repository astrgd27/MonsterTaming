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

/**
 * Effective stats for a monster: base + growth per level, scaled by potentials (0..31 adds up to +15%),
 * temperament lean, and plus level (+2% per plus). Gear and traits are applied later in battle.
 */
export function computeStats(species: Species, m: Pick<MonsterInstance, "level" | "potentials" | "temperament" | "plus">): Stats {
  const out = {} as Stats;
  for (const k of STAT_KEYS) {
    const raw = species.baseStats[k] + species.growth[k] * (m.level - 1);
    const potential = 1 + (m.potentials[k] / 31) * 0.15;
    const lean = TEMPERAMENT_LEAN[m.temperament][k] ?? 1;
    const plus = 1 + m.plus * 0.02;
    out[k] = Math.max(k === "hp" ? 1 : 0, Math.round(raw * potential * lean * plus));
  }
  return out;
}
