import type { ContentIndex } from "./data/load";
import { STAT_KEYS, type StatKey } from "./data/schema";
import { MAX_ENHANCE, enhancedStat } from "./gearMath";
import { addFeed, addItem, findMonster, type GameState, type GearInstance, type MonsterInstance } from "./state";

export { MAX_ENHANCE, ENHANCE_STEP, enhancedStat } from "./gearMath";

export const GEAR_UNLOCK = "gear-slot-1";
/** Gear layer 3 (Gold Rush Open tier 2): enhancement +1..+10 and charm sockets. */
export const ENHANCE_UNLOCK = "gear-enhancement";

export function gearUnlocked(state: GameState) {
  return state.unlocks.includes(GEAR_UNLOCK);
}

export function enhanceUnlocked(state: GameState) {
  return state.unlocks.includes(ENHANCE_UNLOCK);
}

/** A fresh, unenhanced piece of gear with its own id (mutates `s` for the id counter). */
export function newGear(s: GameState, item: string): GearInstance {
  return { id: `g${s.nextGearId++}`, item, level: 0, charms: [] };
}

/**
 * Adds items to the player's things (mutates `s`): gear becomes new pieces in the gear bag,
 * everything else goes into the inventory by count. Every reward path uses this.
 */
export function gainItem(s: GameState, content: ContentIndex, item: string, n = 1) {
  if (content.items.get(item)?.gear) {
    for (let i = 0; i < n; i++) s.gearBag.push(newGear(s, item));
  } else addItem(s, item, n);
}

/** How many of an item the player has: gear pieces in the bag (not equipped), or inventory count. */
export function ownedCount(s: GameState, content: ContentIndex, item: string): number {
  if (content.items.get(item)?.gear) return s.gearBag.filter((g) => g.item === item).length;
  return s.inventory[item] ?? 0;
}

/** A plain piece: no enhancement and no charms, so it is interchangeable with others of its item. */
export function isPlainGear(g: GearInstance): boolean {
  return g.level === 0 && !g.charms.some((c) => c);
}

/** Finds a piece of gear in the bag or on a monster. */
export function findGear(s: GameState, gearId: string): { gear: GearInstance; owner: MonsterInstance | null } {
  const inBag = s.gearBag.find((g) => g.id === gearId);
  if (inBag) return { gear: inBag, owner: null };
  const owner = s.roster.find((m) => m.gear?.id === gearId);
  if (owner) return { gear: owner.gear!, owner };
  throw new Error("You don't have that gear.");
}

/** Equip a piece of gear from the bag (or null to unequip). The old piece goes back to the bag. */
export function equipGear(state: GameState, content: ContentIndex, uid: string, gearId: string | null): GameState {
  if (!gearUnlocked(state)) throw new Error("Gear unlocks after the Backyard Brawl.");
  // Expedition power is fixed at departure, so gear can't move on or off an away monster.
  if ((state.expeditions?.active ?? []).some((e) => e.members.includes(uid))) throw new Error("That monster is away on an expedition.");
  const s = structuredClone(state);
  const m = findMonster(s, uid);
  if (gearId && m.gear?.id === gearId) return s;
  let next: GearInstance | null = null;
  if (gearId) {
    const i = s.gearBag.findIndex((g) => g.id === gearId);
    if (i < 0) throw new Error("That gear isn't in the bag.");
    if (!content.items.get(s.gearBag[i]!.item)?.gear) throw new Error("That isn't gear.");
    next = s.gearBag.splice(i, 1)[0]!;
  }
  if (m.gear) s.gearBag.push(m.gear);
  m.gear = next;
  return s;
}

/** Equip any plain piece of an item from the bag (convenience for tests, the bot and old call sites). */
export function equipGearItem(state: GameState, content: ContentIndex, uid: string, itemId: string | null): GameState {
  if (!itemId) return equipGear(state, content, uid, null);
  const g = state.gearBag.find((x) => x.item === itemId && isPlainGear(x)) ?? state.gearBag.find((x) => x.item === itemId);
  if (!g) throw new Error("You don't have that item.");
  return equipGear(state, content, uid, g.id);
}

/** Sockets on a piece of gear (0-2, from its item). */
export function gearSockets(content: ContentIndex, g: GearInstance): number {
  return content.items.get(g.item)?.gear?.sockets ?? 0;
}

/** Gear stats after enhancement and charm flat stats. */
export function gearStats(content: ContentIndex, g: GearInstance): Partial<Record<StatKey, number>> {
  const def = content.items.get(g.item)?.gear;
  const out: Partial<Record<StatKey, number>> = {};
  if (!def) return out;
  for (const k of STAT_KEYS) {
    const v = def.stats[k];
    if (v) out[k] = enhancedStat(v, g.level);
  }
  for (const cid of g.charms.slice(0, def.sockets)) {
    const c = cid ? content.items.get(cid)?.charm : undefined;
    for (const k of STAT_KEYS) if (c?.stats[k]) out[k] = (out[k] ?? 0) + c.stats[k]!;
  }
  return out;
}

/** Base value of a gear item for costs and the bot: its stat total plus 6 per passive. */
export function gearValue(content: ContentIndex, item: string): number {
  const g = content.items.get(item)?.gear;
  if (!g) return 0;
  return Object.values(g.stats).reduce((a: number, v) => a + (v ?? 0), 0) + 6 * g.effects.length;
}

/** Enhancement materials: scrap bolts for +1..+5, then gold nuggets (and five bolts) for +6..+10. */
export const ENHANCE_BOLT = "scrap-bolt";
export const ENHANCE_NUGGET = "gold-nugget";

export interface EnhanceCost {
  gold: number;
  materials: { item: string; count: number }[];
}

/**
 * Cost of the next enhancement level, or null at +10. Gold grows with the square of the level
 * and with the gear's value: 100 x level^2 x (1 + value / 10).
 */
export function enhanceCost(content: ContentIndex, g: GearInstance): EnhanceCost | null {
  if (g.level >= MAX_ENHANCE) return null;
  const next = g.level + 1;
  const gold = Math.round(100 * next * next * (1 + gearValue(content, g.item) / 10));
  const materials = next <= 5 ? [{ item: ENHANCE_BOLT, count: next }] : [{ item: ENHANCE_BOLT, count: 5 }, { item: ENHANCE_NUGGET, count: next - 5 }];
  return { gold, materials };
}

/** Why a piece can't be enhanced right now, or null if it can. */
export function enhanceProblem(state: GameState, content: ContentIndex, gearId: string): string | null {
  if (!enhanceUnlocked(state)) return "Gear enhancement unlocks with the Gold Rush Open.";
  let g: GearInstance;
  try {
    g = findGear(state, gearId).gear;
  } catch (e) {
    return (e as Error).message;
  }
  const cost = enhanceCost(content, g);
  if (!cost) return "Already at +10.";
  for (const m of cost.materials) {
    if ((state.inventory[m.item] ?? 0) < m.count) return `Needs ${m.count} ${content.items.get(m.item)?.name ?? m.item}.`;
  }
  if (state.gold < cost.gold) return `Needs ${cost.gold} gold.`;
  return null;
}

/** Enhances a piece of gear (bag or equipped) by one level. */
export function enhanceGear(state: GameState, content: ContentIndex, gearId: string, now: number): GameState {
  const problem = enhanceProblem(state, content, gearId);
  if (problem) throw new Error(problem);
  const s = structuredClone(state);
  const { gear } = findGear(s, gearId);
  const cost = enhanceCost(content, gear)!;
  s.gold -= cost.gold;
  for (const m of cost.materials) addItem(s, m.item, -m.count);
  gear.level++;
  addFeed(s, now, `Polished a ${content.items.get(gear.item)?.name ?? gear.item} to +${gear.level}.`);
  return s;
}

/**
 * Puts a charm from the bag into a socket (or null to take it out). A charm already in that
 * socket goes back to the bag. Works on gear in the bag or on a monster.
 */
export function socketCharm(state: GameState, content: ContentIndex, gearId: string, slot: number, charmId: string | null): GameState {
  if (!enhanceUnlocked(state)) throw new Error("Charm sockets unlock with the Gold Rush Open.");
  const s = structuredClone(state);
  const { gear } = findGear(s, gearId);
  const sockets = gearSockets(content, gear);
  if (!Number.isInteger(slot) || slot < 0 || slot >= sockets) throw new Error(sockets ? `Pick socket 1-${sockets}.` : "That gear has no sockets.");
  if (charmId) {
    if (!content.items.get(charmId)?.charm) throw new Error("That isn't a charm.");
    if ((s.inventory[charmId] ?? 0) < 1) throw new Error("You don't have that charm.");
    addItem(s, charmId, -1);
  }
  while (gear.charms.length < sockets) gear.charms.push(null);
  const old = gear.charms[slot];
  if (old) addItem(s, old);
  gear.charms[slot] = charmId;
  return s;
}

/** Puts a monster's gear back in the bag (mutates `s`); used when it leaves the ranch or is fused. */
export function stowGear(s: GameState, m: MonsterInstance) {
  if (m.gear) s.gearBag.push(m.gear);
  m.gear = null;
}
