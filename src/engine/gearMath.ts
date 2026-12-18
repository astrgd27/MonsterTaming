/** Gear enhancement math, shared by the battle simulator and the gear screens (no dependencies). */

/** Highest enhancement level. */
export const MAX_ENHANCE = 10;
/** Each enhancement level adds this fraction of the gear's base stats. */
export const ENHANCE_STEP = 0.08;

/** A gear stat bonus at an enhancement level: +8% of the base per level, rounded. */
export function enhancedStat(base: number, level: number): number {
  return level > 0 ? Math.round(base * (1 + ENHANCE_STEP * level)) : base;
}
