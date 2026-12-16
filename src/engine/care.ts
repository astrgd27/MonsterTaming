import type { ContentIndex } from "./data/load";
import { CARE_KEYS, type CareKey } from "./data/schema";
import { kitchenBoost } from "./buildings";
import { tryEvolve, type Evolution } from "./evolution";
import { addItem, displayName, findMonster, type CareStats, type GameState, type MonsterInstance } from "./state";

export const CARE_UNLOCK = "raising-care";
export const CARE_TICK_MS = 60 * 60 * 1000;
export const PLAY_COOLDOWN_MS = 10 * 60 * 1000;
export const TRAIN_COOLDOWN_MS = 10 * 60 * 1000;
/** Monsters at or below this food eat a Ranch Kibble on their own (when auto-feed is on). */
export const AUTO_FEED_AT = 30;
export const AUTO_FEED_ITEM = "kibble";

/** Change per hour at the ranch. Discipline holds steady. */
export const RANCH_DECAY: CareStats = { food: -4, mood: -2, discipline: 0, fitness: -1 };
/** Change per hour while out in a party: hungrier, but fitter. */
export const PARTY_DECAY: CareStats = { food: -6, mood: -2, discipline: 0, fitness: 1 };

export const PLAY_EFFECT: Partial<CareStats> = { mood: 15, fitness: 2, food: -3 };
export const TRAIN_EFFECT: Partial<CareStats> = { fitness: 10, discipline: 6, food: -8 };

export function careUnlocked(state: GameState) {
  return state.unlocks.includes(CARE_UNLOCK);
}

const clamp = (v: number) => Math.max(0, Math.min(100, v));

/** Adds care changes and clamps to 0..100. Positive changes are multiplied by `boost`. */
export function applyCare(m: MonsterInstance, delta: Partial<CareStats>, boost = 1) {
  for (const k of CARE_KEYS) {
    const d = delta[k as CareKey] ?? 0;
    m.care[k] = clamp(Math.round(m.care[k] + (d > 0 ? d * boost : d)));
  }
}

function eatFood(s: GameState, content: ContentIndex, m: MonsterInstance, itemId: string) {
  const item = content.items.get(itemId);
  if (!item?.food) throw new Error("That isn't food.");
  if ((s.inventory[itemId] ?? 0) < 1) throw new Error(`You don't have any ${item.name}.`);
  addItem(s, itemId, -1);
  applyCare(m, item.food, kitchenBoost(s.buildings.kitchen));
}

export interface CareTickResult {
  autoFed: number;
  evolutions: Evolution[];
}

/**
 * One hour of care: decay (faster hunger and slow fitness gain in parties), auto-feed hungry
 * monsters from the bag, then check evolutions. Mutates `s`.
 */
export function careTick(s: GameState, content: ContentIndex, at: number): CareTickResult {
  const out: CareTickResult = { autoFed: 0, evolutions: [] };
  const busy = new Set(s.parties.flatMap((p) => p.members));
  for (const m of s.roster) {
    applyCare(m, busy.has(m.uid) ? PARTY_DECAY : RANCH_DECAY);
    if (s.settings.autoFeed && m.care.food <= AUTO_FEED_AT && (s.inventory[AUTO_FEED_ITEM] ?? 0) > 0) {
      eatFood(s, content, m, AUTO_FEED_ITEM);
      out.autoFed++;
    }
    const e = tryEvolve(s, content, m, at);
    if (e) out.evolutions.push(e);
  }
  return out;
}

function careAction(state: GameState, uid: string, fn: (s: GameState, m: MonsterInstance) => void): GameState {
  if (!careUnlocked(state)) throw new Error("Raising unlocks with the County Fair Cup.");
  const s = structuredClone(state);
  fn(s, findMonster(s, uid));
  return s;
}

/** Feed a monster one food item from the bag. */
export function feedMonster(state: GameState, content: ContentIndex, uid: string, itemId: string, now: number): GameState {
  return careAction(state, uid, (s, m) => {
    eatFood(s, content, m, itemId);
    tryEvolve(s, content, m, now);
  });
}

function minutesLeft(readyAt: number, now: number) {
  return Math.ceil((readyAt - now) / 60_000);
}

/** Play: a big mood boost. 10-minute cooldown per monster. */
export function playWith(state: GameState, content: ContentIndex, uid: string, now: number): GameState {
  return careAction(state, uid, (s, m) => {
    if (m.cooldowns.play > now) throw new Error(`${displayName(content, m)} is catching its breath (${minutesLeft(m.cooldowns.play, now)} min).`);
    applyCare(m, PLAY_EFFECT);
    m.cooldowns.play = now + PLAY_COOLDOWN_MS;
    tryEvolve(s, content, m, now);
  });
}

/** Train: fitness and discipline up, food down. 10-minute cooldown per monster. */
export function trainMonster(state: GameState, content: ContentIndex, uid: string, now: number): GameState {
  return careAction(state, uid, (s, m) => {
    if (m.cooldowns.train > now) throw new Error(`${displayName(content, m)} is still sore from training (${minutesLeft(m.cooldowns.train, now)} min).`);
    applyCare(m, TRAIN_EFFECT);
    m.cooldowns.train = now + TRAIN_COOLDOWN_MS;
    tryEvolve(s, content, m, now);
  });
}

export function toggleAutoFeed(state: GameState): GameState {
  const s = structuredClone(state);
  s.settings.autoFeed = !s.settings.autoFeed;
  return s;
}
