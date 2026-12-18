import type { ContentIndex } from "./data/load";
import { STAT_KEYS, type StatKey } from "./data/schema";
import { incubatorSlots, rosterLimit } from "./buildings";
import { Rng } from "./rng";
import { questEvent } from "./quests";
import { perkHatchMult } from "./perks";
import { addFeed, addItem, createMonster, type GameState, type MonsterInstance } from "./state";

export const EGGS_UNLOCK = "eggs";
/** Hatchlings roll potentials from this floor instead of 0. */
export const HATCH_POTENTIAL_MIN = 8;

export function eggsUnlocked(state: GameState) {
  return state.unlocks.includes(EGGS_UNLOCK);
}

/** Put an egg from the bag into a free incubator slot. */
export function placeEgg(state: GameState, content: ContentIndex, itemId: string, now: number): GameState {
  if (!eggsUnlocked(state)) throw new Error("The incubator unlocks with the County Fair Cup.");
  const item = content.items.get(itemId);
  if (!item?.egg) throw new Error("That isn't an egg.");
  if ((state.inventory[itemId] ?? 0) < 1) throw new Error(`You don't have a ${item.name}.`);
  if (state.incubator.length >= incubatorSlots(state)) throw new Error("Every incubator slot is full.");
  const s = structuredClone(state);
  addItem(s, itemId, -1);
  s.incubator.push({ egg: itemId, placedAt: now, hatchAt: now + Math.round(item.egg.hatchMinutes * 60_000 * perkHatchMult(s)) });
  return s;
}

/**
 * Hatches the egg in slot `index` if there's room in the barn. Returns the hatchling, or null
 * when the barn is full (the egg waits). Mutates `s`; used by the idle loop.
 */
export function hatchSlot(s: GameState, content: ContentIndex, index: number, at: number, rng: Rng): MonsterInstance | null {
  const slot = s.incubator[index];
  if (!slot) return null;
  if (s.roster.length >= rosterLimit(s)) return null;
  const egg = content.items.get(slot.egg)?.egg;
  if (!egg) {
    s.incubator.splice(index, 1);
    return null;
  }
  const species = rng.weighted(egg.pool.map((p) => ({ value: p.species, weight: p.weight })));
  const m = createMonster(s, content, species, 1, rng, at);
  m.origin = "hatched";
  m.potentials = Object.fromEntries(STAT_KEYS.map((k) => [k, rng.int(HATCH_POTENTIAL_MIN, 31)])) as Record<StatKey, number>;
  m.care = { food: 70, mood: 70, discipline: 50, fitness: 50 };
  s.roster.push(m);
  s.incubator.splice(index, 1);
  questEvent(s, content, { type: "hatch" });
  const isNew = !s.discovered.includes(species);
  if (isNew) s.discovered.push(species);
  const name = content.species.get(species)?.name ?? species;
  addFeed(s, at, `A ${name} hatched from the ${content.items.get(slot.egg)?.name ?? "egg"}!${isNew ? " New to your Field Guide!" : ""}`);
  return m;
}
