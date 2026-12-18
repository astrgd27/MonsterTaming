import type { ContentIndex } from "./data/load";
import type { Destination } from "./data/schema";
import { grantXp, type LevelUp } from "./leveling";
import type { Rng } from "./rng";
import { computeStats } from "./stats";
import { tryEvolve, type Evolution } from "./evolution";
import { gainItem, wornGearStats } from "./gear";
import { addFeed, displayName, findMonster, type ExpeditionReport, type GameState } from "./state";

/**
 * Expeditions (Gold Rush Open tier 3). Send 1-3 monsters that aren't in a scouting party to a
 * far-off destination for 2, 8 or 24 hours. They come home with gold, XP, rare materials, charms
 * and eggs, scaled by team power against the destination's power and by the trip length. The
 * return is an event in the idle loop (advance), so trips finish offline too, whatever the
 * offline cap. One expedition at a time; the Pop-up Camper adds a second slot.
 */
export const EXPEDITIONS_UNLOCK = "expeditions";
export const EXPEDITION_HOURS = [2, 8, 24] as const;
export const EXPEDITION_PARTY_MAX = 3;
/** Team power above the destination's still helps, up to this ratio. */
export const POWER_RATIO_CAP = 1.25;
/** Below this ratio the party comes home empty-handed. */
export const POWER_RATIO_MIN = 0.25;
const LOG_LIMIT = 8;
const HOUR = 60 * 60 * 1000;

export function expeditionsUnlocked(state: GameState) {
  return state.unlocks.includes(EXPEDITIONS_UNLOCK);
}

export function expeditionSlots(state: GameState): number {
  return 1 + (state.buildings?.camper ?? 0);
}

export function destinationOpen(state: GameState, d: Destination): boolean {
  return !d.unlock || state.unlocks.includes(d.unlock);
}

/** Monsters away on an expedition. */
export function awayUids(state: GameState): Set<string> {
  return new Set((state.expeditions?.active ?? []).flatMap((e) => e.members));
}

/** A monster's stat total with its gear (both slots), the unit of expedition power. */
export function monsterPower(state: GameState, content: ContentIndex, uid: string): number {
  const m = findMonster(state, uid);
  const st = computeStats(content.species.get(m.species)!, m);
  const gear = wornGearStats(content, m);
  return Object.entries(st).reduce((sum, [k, v]) => sum + v + (gear[k as keyof typeof gear] ?? 0), 0);
}

export function teamPower(state: GameState, content: ContentIndex, uids: string[]): number {
  return uids.reduce((sum, uid) => sum + monsterPower(state, content, uid), 0);
}

/** Reward multiplier from team power vs destination power: (ratio)^1.5, capped, zero when hopeless. */
export function powerScale(power: number, destinationPower: number): number {
  const ratio = Math.min(POWER_RATIO_CAP, power / destinationPower);
  return ratio < POWER_RATIO_MIN ? 0 : Math.pow(ratio, 1.5);
}

/** Longer trips pay a little more per hour: hours x (1 + 0.1 x log2(hours / 2)). */
export function durationScale(hours: number): number {
  return hours * (1 + 0.1 * Math.log2(hours / 2));
}

/** Expected rewards for a party at a destination (the UI preview; the real return rolls finds). */
export function expeditionPreview(state: GameState, content: ContentIndex, destinationId: string, uids: string[], hours: number) {
  const d = content.expeditions.get(destinationId);
  if (!d) throw new Error("Unknown destination.");
  const power = uids.length ? teamPower(state, content, uids) : 0;
  const scale = powerScale(power, d.power) * durationScale(hours);
  return { power, ratio: power / d.power, gold: Math.round(d.gold * scale), xp: Math.round(d.xp * scale), finds: d.finds * scale };
}

/** Why a party can't set out, or null if it can. */
export function expeditionProblem(state: GameState, content: ContentIndex, destinationId: string, uids: string[], hours: number): string | null {
  if (!expeditionsUnlocked(state)) return "Expeditions unlock with the Gold Rush Open final.";
  const d = content.expeditions.get(destinationId);
  if (!d) return "Unknown destination.";
  if (!destinationOpen(state, d)) return `${d.name} opens with ${content.unlocks.get(d.unlock!)?.name ?? d.unlock}.`;
  if (!(EXPEDITION_HOURS as readonly number[]).includes(hours)) return `Trips last ${EXPEDITION_HOURS.join(", ")} hours.`;
  if (uids.length < 1 || uids.length > EXPEDITION_PARTY_MAX) return `An expedition takes 1 to ${EXPEDITION_PARTY_MAX} monsters.`;
  if (new Set(uids).size !== uids.length) return "Each monster can only go once.";
  if (state.expeditions.active.length >= expeditionSlots(state)) return "Every expedition slot is busy.";
  const inParty = new Set(state.parties.flatMap((p) => p.members));
  const away = awayUids(state);
  for (const uid of uids) {
    if (!state.roster.some((m) => m.uid === uid)) return "Unknown monster.";
    if (inParty.has(uid)) return "That monster is in a scouting party. Recall it first.";
    if (away.has(uid)) return "That monster is already on an expedition.";
  }
  return null;
}

export function startExpedition(state: GameState, content: ContentIndex, destinationId: string, uids: string[], hours: number, now: number): GameState {
  const problem = expeditionProblem(state, content, destinationId, uids, hours);
  if (problem) throw new Error(problem);
  const s = structuredClone(state);
  const d = content.expeditions.get(destinationId)!;
  s.expeditions.active.push({ id: `x${now}-${s.expeditions.active.length + s.expeditions.log.length}-${destinationId}`, destination: destinationId, members: [...uids], hours, startedAt: now, returnAt: now + hours * HOUR, power: teamPower(s, content, uids) });
  addFeed(s, now, `${uids.map((u) => displayName(content, findMonster(s, u))).join(", ")} set out for ${d.name} (${hours} h).`);
  return s;
}

/** Calls a party home early. They bring nothing back. */
export function recallExpedition(state: GameState, content: ContentIndex, expeditionId: string, now: number): GameState {
  const s = structuredClone(state);
  const run = s.expeditions.active.find((e) => e.id === expeditionId);
  if (!run) throw new Error("No such expedition.");
  s.expeditions.active = s.expeditions.active.filter((e) => e !== run);
  addFeed(s, now, `Called the ${content.expeditions.get(run.destination)?.name ?? run.destination} party home early. They brought back nothing but stories.`);
  return s;
}

export interface ExpeditionReturn {
  report: ExpeditionReport;
  levelUps: LevelUp[];
  evolutions: Evolution[];
}

/**
 * Brings expedition `index` home and pays out (mutates `s`). Called from advance at the return
 * time; uses the shared idle-loop RNG.
 */
export function completeExpedition(s: GameState, content: ContentIndex, index: number, at: number, rng: Rng): ExpeditionReturn {
  const run = s.expeditions.active[index]!;
  s.expeditions.active.splice(index, 1);
  const d = content.expeditions.get(run.destination);
  const members = run.members.filter((uid) => s.roster.some((m) => m.uid === uid));
  const report: ExpeditionReport = { destination: run.destination, at, members, gold: 0, xp: 0, items: {} };
  const levelUps: LevelUp[] = [];
  const evolutions: Evolution[] = [];
  if (!d || members.length === 0) return { report, levelUps, evolutions };

  const scale = powerScale(run.power ?? teamPower(s, content, members), d.power) * durationScale(run.hours);
  report.gold = Math.round(d.gold * scale);
  s.gold += report.gold;
  report.xp = Math.round(d.xp * scale);
  for (const uid of members) {
    const m = findMonster(s, uid);
    const up = grantXp(content, m, report.xp / members.length);
    if (up) {
      levelUps.push(up);
      const evo = tryEvolve(s, content, m, at);
      if (evo) evolutions.push(evo);
    }
  }
  const expected = d.finds * scale;
  const finds = Math.floor(expected) + (rng.chance(expected - Math.floor(expected)) ? 1 : 0);
  for (let i = 0; i < finds; i++) {
    const item = rng.weighted(d.loot.map((l) => ({ value: l.item, weight: l.weight })));
    gainItem(s, content, item);
    report.items[item] = (report.items[item] ?? 0) + 1;
  }
  s.expeditions.log.unshift(report);
  if (s.expeditions.log.length > LOG_LIMIT) s.expeditions.log.length = LOG_LIMIT;
  const loot = Object.entries(report.items).map(([id, n]) => `${content.items.get(id)?.name ?? id}${n > 1 ? ` × ${n}` : ""}`);
  addFeed(s, at, `The ${d.name} expedition came home with ${report.gold} gold${loot.length ? `, ${loot.join(", ")}` : ""}.`);
  return { report, levelUps, evolutions };
}
