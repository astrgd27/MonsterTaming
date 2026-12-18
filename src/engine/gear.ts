import type { ContentIndex } from "./data/load";
import { STAT_KEYS, type GearSet, type StatKey, type TraitEffect } from "./data/schema";
import { gainRelic } from "./relics";
import { questEvent } from "./quests";
import { MAX_ENHANCE, enhancedStat } from "./gearMath";
import { GEAR_SLOT_COUNT, addFeed, addItem, equippedGear, findMonster, type GameState, type GearInstance, type MonsterInstance } from "./state";

export { MAX_ENHANCE, ENHANCE_STEP, enhancedStat } from "./gearMath";

export const GEAR_UNLOCK = "gear-slot-1";
/** Gear layer 3 (Gold Rush Open tier 2): enhancement +1..+10 and charm sockets. */
export const ENHANCE_UNLOCK = "gear-enhancement";

/** Gear layer 4 (Big Apple Invitational tier 3): a second gear slot on every monster. */
export const GEAR_SLOT_2_UNLOCK = "gear-slot-2";

export function gearUnlocked(state: GameState) {
  return state.unlocks.includes(GEAR_UNLOCK);
}

export function gearSlot2Unlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(GEAR_SLOT_2_UNLOCK);
}

/** Gear slots open right now: 0 before the Backyard Brawl, 1, then 2 after the Big Apple final. */
export function openGearSlots(state: GameState): number {
  if (!gearUnlocked(state)) return 0;
  return gearSlot2Unlocked(state) ? GEAR_SLOT_COUNT : 1;
}

export function enhanceUnlocked(state: GameState) {
  return state.unlocks.includes(ENHANCE_UNLOCK);
}

/**
 * Gear layer 6 (Space Coast Grand Prix final): a third, mythic gear slot (MonsterInstance.mythicGear)
 * that takes only mythic gear, one piece per monster. Mythic pieces are crafted at the Workshop;
 * they have no stats, sockets or enhancement, only an effect the battle sim resolves. A tourney
 * team may bring each mythic piece once (see mythicTeamProblem).
 */
export const MYTHIC_GEAR_UNLOCK = "mythic-gear";

export function mythicGearUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(MYTHIC_GEAR_UNLOCK);
}

export function isMythicGear(content: ContentIndex, item: string): boolean {
  return !!content.items.get(item)?.gear?.mythic;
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
  if (content.items.get(item)?.relic) {
    for (let i = 0; i < n; i++) gainRelic(s, item);
  } else if (content.items.get(item)?.gear) {
    for (let i = 0; i < n; i++) s.gearBag.push(newGear(s, item));
  } else addItem(s, item, n);
}

/** How many of an item the player has: gear pieces in the bag (not equipped), or inventory count. */
export function ownedCount(s: GameState, content: ContentIndex, item: string): number {
  if (content.items.get(item)?.relic) return (s.relics ?? []).includes(item) ? 1 : 0;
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
  for (const owner of s.roster) {
    const worn = owner.gear.find((g) => g?.id === gearId) ?? (owner.mythicGear?.id === gearId ? owner.mythicGear : undefined);
    if (worn) return { gear: worn, owner };
  }
  throw new Error("You don't have that gear.");
}

/**
 * Equip a piece of gear from the bag into a slot (or null to empty the slot). The old piece goes
 * back to the bag. Slot 1 is index 0; slot 2 (index 1) needs gear-slot-2. A piece can only be in
 * one place, so it must come from the bag: the same piece can't fill both slots.
 */
export function equipGear(state: GameState, content: ContentIndex, uid: string, gearId: string | null, slot = 0): GameState {
  if (!gearUnlocked(state)) throw new Error("Gear unlocks after the Backyard Brawl.");
  if (!Number.isInteger(slot) || slot < 0 || slot >= GEAR_SLOT_COUNT) throw new Error("Pick gear slot 1 or 2.");
  if (slot >= openGearSlots(state)) throw new Error("The second gear slot opens with the Big Apple Invitational final.");
  // Expedition power is fixed at departure, so gear can't move on or off an away monster.
  if ((state.expeditions?.active ?? []).some((e) => e.members.includes(uid))) throw new Error("That monster is away on an expedition.");
  const s = structuredClone(state);
  const m = findMonster(s, uid);
  if (gearId && m.gear[slot]?.id === gearId) return s;
  if (gearId && m.gear.some((g) => g?.id === gearId)) throw new Error("That piece is already in the other slot.");
  let next: GearInstance | null = null;
  if (gearId) {
    const i = s.gearBag.findIndex((g) => g.id === gearId);
    if (i < 0) throw new Error("That gear isn't in the bag.");
    if (!content.items.get(s.gearBag[i]!.item)?.gear) throw new Error("That isn't gear.");
    if (isMythicGear(content, s.gearBag[i]!.item)) throw new Error("Mythic gear goes in the mythic slot.");
    next = s.gearBag.splice(i, 1)[0]!;
  }
  const old = m.gear[slot];
  if (old) s.gearBag.push(old);
  m.gear[slot] = next;
  return s;
}

/** Puts a piece of mythic gear from the bag in a monster's mythic slot (or null to empty it). The old piece goes back to the bag. */
export function equipMythicGear(state: GameState, content: ContentIndex, uid: string, gearId: string | null): GameState {
  if (!mythicGearUnlocked(state)) throw new Error("The mythic gear slot opens with the Space Coast Grand Prix: Liftoff Final.");
  if ((state.expeditions?.active ?? []).some((e) => e.members.includes(uid))) throw new Error("That monster is away on an expedition.");
  const s = structuredClone(state);
  const m = findMonster(s, uid);
  if (gearId && m.mythicGear?.id === gearId) return s;
  let next: GearInstance | null = null;
  if (gearId) {
    const i = s.gearBag.findIndex((g) => g.id === gearId);
    if (i < 0) throw new Error("That gear isn't in the bag.");
    if (!isMythicGear(content, s.gearBag[i]!.item)) throw new Error("Only mythic gear fits the mythic slot.");
    next = s.gearBag.splice(i, 1)[0]!;
  }
  if (m.mythicGear) s.gearBag.push(m.mythicGear);
  m.mythicGear = next;
  return s;
}

/** Why a team can't bring its mythic gear into a tourney or den: each mythic piece once per team. */
export function mythicTeamProblem(state: GameState, content: ContentIndex, uids: readonly string[]): string | null {
  if (!mythicGearUnlocked(state)) return null;
  const seen = new Set<string>();
  for (const uid of uids) {
    const item = state.roster.find((m) => m.uid === uid)?.mythicGear?.item;
    if (!item) continue;
    if (seen.has(item)) return `Only one ${content.items.get(item)?.name ?? item} per team.`;
    seen.add(item);
  }
  return null;
}

/** Equip any plain piece of an item from the bag (convenience for tests, the bot and old call sites). */
export function equipGearItem(state: GameState, content: ContentIndex, uid: string, itemId: string | null, slot = 0): GameState {
  if (!itemId) return equipGear(state, content, uid, null, slot);
  const g = state.gearBag.find((x) => x.item === itemId && isPlainGear(x)) ?? state.gearBag.find((x) => x.item === itemId);
  if (!g) throw new Error("You don't have that item.");
  return equipGear(state, content, uid, g.id, slot);
}

/** Total stat bonus from everything a monster wears (enhancement and charm flat stats included). */
export function wornGearStats(content: ContentIndex, m: Pick<MonsterInstance, "gear">): Partial<Record<StatKey, number>> {
  const out: Partial<Record<StatKey, number>> = {};
  for (const g of equippedGear(m)) {
    for (const [k, v] of Object.entries(gearStats(content, g))) out[k as StatKey] = (out[k as StatKey] ?? 0) + (v ?? 0);
  }
  return out;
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
  if (isMythicGear(content, g.item)) return "Mythic gear can't be polished.";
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
  questEvent(s, content, { type: "enhance" });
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
  for (const g of equippedGear(m)) s.gearBag.push(g);
  m.gear = [null, null];
  if (m.mythicGear) s.gearBag.push(m.mythicGear);
  m.mythicGear = null;
}

/** Gear layer 5 (Tornado Alley Classic tier 1): two different pieces of one set worn together give its bonus. */
export const GEAR_SETS_UNLOCK = "gear-sets";

export function gearSetsUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(GEAR_SETS_UNLOCK);
}

/**
 * The set whose 2-piece bonus a monster's gear makes: both slots hold different items of the same
 * set. Ignores the unlock (callers check it); null when the pieces don't match.
 */
export function wornSet(content: ContentIndex, m: Pick<MonsterInstance, "gear">): GearSet | null {
  const [a, b] = m.gear;
  if (!a || !b || a.item === b.item) return null;
  const sa = content.items.get(a.item)?.gear?.set;
  const sb = content.items.get(b.item)?.gear?.set;
  return sa && sa === sb ? (content.gearSets.get(sa) ?? null) : null;
}

/** The active set bonus for a monster as trait-shaped effects (flat stats become their own list), or null. */
export function setBonus(state: GameState, content: ContentIndex, m: Pick<MonsterInstance, "gear">): { set: GearSet; stats: Partial<Record<StatKey, number>>; effects: TraitEffect[] } | null {
  if (!gearSetsUnlocked(state)) return null;
  const set = wornSet(content, m);
  return set ? { set, stats: set.bonus.stats, effects: set.bonus.effects } : null;
}
