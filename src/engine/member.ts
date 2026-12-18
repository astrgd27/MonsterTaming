import type { ContentIndex } from "./data/load";
import { careUnlocked } from "./care";
import { BATTLE_SKILLS, toMember, type GameState, type MonsterInstance } from "./state";
import { bingoMultipliers, traitGridUnlocked } from "./traitgrid";

/** With plus levels, owned monsters bring this many skills into battle (up from BATTLE_SKILLS). */
export const PLUS_BATTLE_SKILLS = 8;

/** Battle entry for an owned monster with every unlocked bonus applied (care, trait grid bingos, plus-level skill room). */
export function ownedMember(state: GameState, content: ContentIndex, m: MonsterInstance) {
  const skills = state.unlocks.includes("plus-levels") ? PLUS_BATTLE_SKILLS : BATTLE_SKILLS;
  return toMember(m, careUnlocked(state), traitGridUnlocked(state) ? bingoMultipliers(content, m.traits) : undefined, skills);
}
