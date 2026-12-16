import type { ContentIndex } from "./data/load";
import { addItem, findMonster, type GameState } from "./state";

export const GEAR_UNLOCK = "gear-slot-1";

export function gearUnlocked(state: GameState) {
  return state.unlocks.includes(GEAR_UNLOCK);
}

/** Equip a gear item from the bag (or null to unequip). The old item goes back to the bag. */
export function equipGear(state: GameState, content: ContentIndex, uid: string, itemId: string | null): GameState {
  if (!gearUnlocked(state)) throw new Error("Gear unlocks after the Backyard Brawl.");
  const s = structuredClone(state);
  const m = findMonster(s, uid);
  if (itemId) {
    if (!content.items.get(itemId)?.gear) throw new Error("That isn't gear.");
    if ((s.inventory[itemId] ?? 0) < 1) throw new Error("You don't have that item.");
    addItem(s, itemId, -1);
  }
  if (m.gear) addItem(s, m.gear);
  m.gear = itemId;
  return s;
}
