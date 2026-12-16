import type { ContentIndex } from "./data/load";
import { careUnlocked } from "./care";
import { toMember, type GameState, type MonsterInstance } from "./state";
import { bingoMultipliers, traitGridUnlocked } from "./traitgrid";

/** Battle entry for an owned monster with every unlocked bonus applied (care, trait grid bingos). */
export function ownedMember(state: GameState, content: ContentIndex, m: MonsterInstance) {
  return toMember(m, careUnlocked(state), traitGridUnlocked(state) ? bingoMultipliers(content, m.traits) : undefined);
}
