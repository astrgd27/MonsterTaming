import type { ContentIndex } from "./data/load";
import { runBattle } from "./battle/sim";
import { grantXp, xpGapMultiplier, xpValue, type LevelUp } from "./leveling";
import { Rng } from "./rng";
import { activeEncounters } from "./schedule";
import { permitSlots, rosterLimit } from "./buildings";
import { CARE_TICK_MS, careTick, careUnlocked } from "./care";
import { eggsUnlocked, hatchSlot } from "./eggs";
import { tryEvolve, type Evolution } from "./evolution";
import { ownedMember } from "./member";
import { craftingUnlocked, runCraftQueue } from "./crafting";
import { autoClaim, questEvent, questsUnlocked, syncQuestDay } from "./quests";
import { dayNumber } from "./rotation";
import { awayUids, completeExpedition } from "./expeditions";
import { enhanceUnlocked, gainItem, stowGear } from "./gear";
import { activeEvents } from "./events";
import { areaConditions } from "./weather";
import { perkGoldMult, perkOfflineMs, perkRank, perkXpMult } from "./perks";
import { FEATURED_DROP_MULT, FEATURED_RARE_MULT, FEATURED_XP_MULT, RARE_WEIGHT_MAX, featuredArea, rotationUnlocked } from "./rotation";
import {
  addFeed,
  addItem,
  createMonster,
  displayName,
  findMonster,
  type ExpeditionReport,
  type GameState,
} from "./state";

/** One wild battle per party per minute. */
export const ENCOUNTER_MS = 60_000;
/** Offline progress is capped (raised by upgrades in later phases). */
export const OFFLINE_CAP_MS = 8 * 60 * 60 * 1000;
export const PARTY_SIZE = 3;
const BASE_RECRUIT_CHANCE = 0.035;
const NEW_SPECIES_BONUS = 1.5;
const BAIT_BONUS = 2;
const RELEASE_GOLD = 5;

export function partySlots(state: GameState): number {
  return 1 + (state.unlocks.includes("scout-party-2") ? 1 : 0) + permitSlots(state) + perkRank(state, "scout");
}

export function isAreaOpen(state: GameState, content: ContentIndex, areaId: string): boolean {
  const area = content.areas.get(areaId);
  return !!area && (!area.unlock || state.unlocks.includes(area.unlock));
}

/** Monsters busy in a party or away on an expedition can't be fused or released. */
export function busyUids(state: GameState): Set<string> {
  return new Set([...state.parties.flatMap((p) => p.members), ...awayUids(state)]);
}

export function assignParty(state: GameState, content: ContentIndex, areaId: string, uids: string[], now: number): GameState {
  if (!isAreaOpen(state, content, areaId)) throw new Error("That area isn't open yet.");
  if (uids.length < 1 || uids.length > PARTY_SIZE) throw new Error(`A party has 1 to ${PARTY_SIZE} monsters.`);
  const s = structuredClone(state);
  const existing = s.parties.find((p) => p.area === areaId);
  const busy = new Set(s.parties.filter((p) => p !== existing).flatMap((p) => p.members));
  const away = awayUids(s);
  for (const uid of uids) {
    findMonster(s, uid);
    if (busy.has(uid)) throw new Error("That monster is already in another party.");
    if (away.has(uid)) throw new Error("That monster is away on an expedition.");
  }
  if (existing) existing.members = [...uids];
  else {
    if (s.parties.length >= partySlots(s)) throw new Error("No free party slots. Recall a party first.");
    s.parties.push({ id: `p-${areaId}`, area: areaId, members: [...uids], nextAt: now + ENCOUNTER_MS, battles: 0, wins: 0 });
  }
  return s;
}

export function recallParty(state: GameState, areaId: string): GameState {
  const s = structuredClone(state);
  s.parties = s.parties.filter((p) => p.area !== areaId);
  return s;
}

export interface ProgressSummary {
  from: number;
  to: number;
  battles: number;
  wins: number;
  gold: number;
  items: Record<string, number>;
  recruits: { uid: string; species: string }[];
  released: string[];
  levelUps: LevelUp[];
  evolutions: Evolution[];
  hatched: { uid: string; species: string }[];
  autoFed: number;
  /** Gear made by the craft queue, by item id. */
  crafted: Record<string, number>;
  /** Side quests auto-claimed. */
  questsClaimed: number;
  /** Expeditions that came home. */
  expeditions: ExpeditionReport[];
}

function emptySummary(from: number, to: number): ProgressSummary {
  return { from, to, battles: 0, wins: 0, gold: 0, items: {}, recruits: [], released: [], levelUps: [], evolutions: [], hatched: [], autoFed: 0, crafted: {}, questsClaimed: 0, expeditions: [] };
}

/** The earliest time anything in the idle loop is due: an encounter, a care tick or a hatch. */
export function nextEventAt(state: GameState): number {
  let t = Infinity;
  for (const p of state.parties) t = Math.min(t, p.nextAt);
  if (careUnlocked(state)) t = Math.min(t, state.careTickAt);
  if (state.roster.length < rosterLimit(state)) for (const e of state.incubator) t = Math.min(t, e.hatchAt);
  for (const x of state.expeditions?.active ?? []) t = Math.min(t, x.returnAt);
  if (questsUnlocked(state)) {
    // The quest board goes up right away, then refreshes at local midnight. A board from a later
    // day (the clock moved back) never redraws, so it isn't due now: without this the UI would
    // advance and re-render every second.
    const d = new Date(state.lastSeenAt);
    t = Math.min(t, state.quests.day < dayNumber(d) ? state.lastSeenAt : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime());
  }
  return t;
}

/**
 * Runs everything that has come due since the last update, in time order, up to the offline
 * cap: party encounters (once a minute), hourly care ticks and egg hatches. The same function
 * powers the live tick and catch-up after time away, so results don't depend on step size.
 */
export function advance(state: GameState, content: ContentIndex, now: number): { state: GameState; summary: ProgressSummary } {
  const s = structuredClone(state);
  const summary = emptySummary(s.lastSeenAt, now);
  const rng = new Rng(s.rng);
  const earliest = now - offlineCap(s);

  for (const party of s.parties) {
    if (party.nextAt < earliest) party.nextAt = earliest;
    // A clock that jumped backward (or a save from a device that was ahead) must not stall parties.
    if (party.nextAt > now + ENCOUNTER_MS) party.nextAt = now + ENCOUNTER_MS;
  }
  const careOn = careUnlocked(s);
  if (careOn) {
    // Care decay is capped like the rest of offline progress.
    if (s.careTickAt < earliest) s.careTickAt = earliest + ((s.careTickAt - earliest) % CARE_TICK_MS + CARE_TICK_MS) % CARE_TICK_MS;
    if (s.careTickAt > now + CARE_TICK_MS) s.careTickAt = now + CARE_TICK_MS;
  } else {
    // Before raising unlocks, care is frozen.
    s.careTickAt = now + CARE_TICK_MS;
  }

  // Eggs that can't hatch yet (barn full) wait for the next update.
  const waiting = new Set<object>();
  for (;;) {
    let kind: "care" | "party" | "hatch" | "expedition" | null = null;
    let at = Infinity;
    let which = -1;
    if (careOn && s.careTickAt <= now && s.careTickAt < at) {
      kind = "care";
      at = s.careTickAt;
    }
    s.parties.forEach((p, i) => {
      if (p.nextAt <= now && p.nextAt < at) {
        kind = "party";
        at = p.nextAt;
        which = i;
      }
    });
    s.incubator.forEach((e, i) => {
      if (!waiting.has(e) && e.hatchAt <= now && Math.max(e.hatchAt, earliest) < at) {
        kind = "hatch";
        at = Math.max(e.hatchAt, earliest);
        which = i;
      }
    });
    s.expeditions.active.forEach((x, i) => {
      if (x.returnAt <= now && Math.max(x.returnAt, earliest) < at) {
        kind = "expedition";
        at = Math.max(x.returnAt, earliest);
        which = i;
      }
    });
    if (kind === null) break;
    if (kind === "care") {
      const r = careTick(s, content, at);
      summary.autoFed += r.autoFed;
      summary.evolutions.push(...r.evolutions);
      s.careTickAt += CARE_TICK_MS;
    } else if (kind === "party") {
      const party = s.parties[which]!;
      syncQuestDay(s, content, at);
      runEncounter(s, content, party.id, at, rng, summary);
      party.nextAt += ENCOUNTER_MS;
      const queued = s.crafting?.queue;
      const made = runCraftQueue(s, content, at);
      if (made && queued) {
        const out = content.crafting.get(queued)!.output;
        summary.crafted[out] = (summary.crafted[out] ?? 0) + made;
      }
      if (s.quests?.autoClaim) summary.questsClaimed += autoClaim(s, content, at);
    } else if (kind === "expedition") {
      const r = completeExpedition(s, content, which, at, rng);
      summary.expeditions.push(r.report);
      summary.gold += r.report.gold;
      summary.levelUps.push(...r.levelUps);
      summary.evolutions.push(...r.evolutions);
      for (const [id, n] of Object.entries(r.report.items)) summary.items[id] = (summary.items[id] ?? 0) + n;
    } else {
      syncQuestDay(s, content, at);
      const slot = s.incubator[which]!;
      const m = hatchSlot(s, content, which, at, rng);
      if (m) summary.hatched.push({ uid: m.uid, species: m.species });
      else waiting.add(slot);
    }
  }
  syncQuestDay(s, content, now);
  if (s.quests?.autoClaim) summary.questsClaimed += autoClaim(s, content, now);
  s.rng = rng.state();
  s.lastSeenAt = now;
  return { state: s, summary };
}

/** The offline cap, raised by the Late Show season perk. */
export function offlineCap(state: GameState): number {
  return OFFLINE_CAP_MS + perkOfflineMs(state);
}

export interface AreaBonuses {
  featured: boolean;
  xp: number;
  drops: number;
  rare: number;
}

/** Bonuses for battling in an area at a time: the featured area on the rotation board gets them all. */
export function areaBonuses(state: GameState, content: ContentIndex, areaId: string, at: number): AreaBonuses {
  const featured = featuredArea(state, content, new Date(at)) === areaId;
  return featured
    ? { featured, xp: FEATURED_XP_MULT, drops: FEATURED_DROP_MULT, rare: FEATURED_RARE_MULT }
    : { featured, xp: 1, drops: 1, rare: 1 };
}

/**
 * The wild monsters that can show up in an area at a time, with their effective weights:
 * scheduled spawns only in their window, species from locked families hidden, event spawns
 * only once the rotation board is unlocked, and rare spawns boosted in the featured area.
 */
export function encounterPool(state: GameState, content: ContentIndex, areaId: string, at: number) {
  const area = content.areas.get(areaId);
  if (!area) return [];
  const rotationOn = rotationUnlocked(state);
  const { rare } = areaBonuses(state, content, areaId, at);
  const pool = activeEncounters(area, new Date(at))
    .filter((e) => {
      if (e.event && !rotationOn) return false;
      const sp = content.species.get(e.species);
      if (sp?.unlock && !state.unlocks.includes(sp.unlock)) return false;
      const fam = content.families.get(sp?.family ?? "");
      return !fam?.unlock || state.unlocks.includes(fam.unlock);
    })
    .map((e) => ({ ...e, weight: e.weight <= RARE_WEIGHT_MAX ? e.weight * rare : e.weight }));
  // Seasonal events add their species to every open area, at that area's levels.
  const events = activeEvents(state, content, at);
  if (events.length) {
    const levels: [number, number] = [Math.min(...area.encounters.map((e) => e.levels[0])), Math.max(...area.encounters.map((e) => e.levels[1]))];
    for (const ev of events) for (const sp of ev.spawns) {
      pool.push({ species: sp.species, weight: sp.weight <= RARE_WEIGHT_MAX ? sp.weight * rare : sp.weight, levels, event: ev.name } as (typeof pool)[number]);
    }
  }
  return pool;
}

function runEncounter(s: GameState, content: ContentIndex, partyId: string, at: number, rng: Rng, summary: ProgressSummary) {
  const party = s.parties.find((p) => p.id === partyId)!;
  const area = content.areas.get(party.area);
  const members = party.members.map((uid) => s.roster.find((m) => m.uid === uid)).filter((m) => !!m);
  if (!area || members.length === 0) return;
  // Species from families that aren't unlocked yet stay hidden.
  const pool = encounterPool(s, content, area.id, at);
  if (pool.length === 0) return;
  const bonus = areaBonuses(s, content, area.id, at);
  const groupSize = Math.min(PARTY_SIZE, 1 + rng.int(0, members.length - 1));
  const wild = Array.from({ length: groupSize }, () => {
    const enc = rng.weighted(pool.map((e) => ({ value: e, weight: e.weight })));
    return { species: enc.species, level: rng.int(enc.levels[0], enc.levels[1]) };
  });

  // Training battles start at full health: only tourneys carry damage.
  const result = runBattle(content, {
    seed: rng.nextUint32(),
    log: false,
    ...areaConditions(s, content, area.id, at),
    teams: [
      { name: "Party", members: members.map((m) => ownedMember(s, content, m)) },
      { name: "Wild", members: wild },
    ],
  });
  party.battles++;
  summary.battles++;
  if (result.winner !== 0) return;
  party.wins++;
  summary.wins++;
  for (const m of members) m.battlesWon++;
  questEvent(s, content, { type: "win", area: area.id });

  // XP is shared among monsters still standing.
  const standing = result.teams[0].filter((r) => !r.fainted).map((r) => r.uid!);
  for (const uid of standing) {
    const m = findMonster(s, uid);
    const xp = wild.reduce((sum, w) => sum + xpValue(content, w.species, w.level) * xpGapMultiplier(m.level, w.level), 0) * bonus.xp * perkXpMult(s);
    const up = grantXp(content, m, xp / standing.length);
    if (up) {
      summary.levelUps.push(up);
      addFeed(s, at, `${displayName(content, m)} reached level ${up.level}.`);
      const evo = tryEvolve(s, content, m, at);
      if (evo) summary.evolutions.push(evo);
    }
  }

  const gold = Math.round(wild.reduce((sum, w) => sum + 2 + w.level, 0) * perkGoldMult(s));
  s.gold += gold;
  summary.gold += gold;

  const charmsOn = enhanceUnlocked(s);
  for (const drop of area.drops) {
    // Charms only turn up once gear enhancement (and its sockets) unlocks.
    if (!charmsOn && content.items.get(drop.item)?.kind === "charm") continue;
    if (rng.chance(Math.min(1, drop.chance * bonus.drops))) {
      gainItem(s, content, drop.item);
      summary.items[drop.item] = (summary.items[drop.item] ?? 0) + 1;
    }
  }
  // Crafting materials by family (gear crafting only): one roll per defeated wild monster.
  if (craftingUnlocked(s)) {
    for (const w of wild) {
      const fam = content.families.get(content.species.get(w.species)?.family ?? "");
      for (const drop of fam?.drops ?? []) {
        if (rng.chance(Math.min(1, drop.chance * bonus.drops))) {
          addItem(s, drop.item);
          summary.items[drop.item] = (summary.items[drop.item] ?? 0) + 1;
        }
      }
    }
  }
  if (eggsUnlocked(s)) {
    for (const find of area.den) {
      if (rng.chance(find.chance)) {
        gainItem(s, content, find.item);
        summary.items[find.item] = (summary.items[find.item] ?? 0) + 1;
        addFeed(s, at, `Your party found a ${content.items.get(find.item)?.name ?? find.item} in the ${area.name} den!`);
      }
    }
  }

  for (const w of wild) {
    const isNew = !s.discovered.includes(w.species);
    const name = content.species.get(w.species)?.name ?? w.species;
    const full = s.roster.length >= rosterLimit(s);
    // Bait is only offered (and used up) when there's room for a new monster.
    const bait = !full && (s.inventory["half-a-sandwich"] ?? 0) > 0;
    const chance = BASE_RECRUIT_CHANCE * (isNew ? NEW_SPECIES_BONUS : 1) * (bait ? BAIT_BONUS : 1);
    if (!rng.chance(chance)) continue;
    if (full) {
      s.gold += RELEASE_GOLD;
      summary.gold += RELEASE_GOLD;
      summary.released.push(w.species);
      addFeed(s, at, `A wild ${name} wanted to join, but the barn is full. It left a thank-you tip.`);
      continue;
    }
    if (bait) addItem(s, "half-a-sandwich", -1);
    const recruit = createMonster(s, content, w.species, w.level, rng, at);
    s.roster.push(recruit);
    if (isNew) s.discovered.push(w.species);
    summary.recruits.push({ uid: recruit.uid, species: w.species });
    addFeed(s, at, `A wild ${name} (Lv ${w.level}) joined your ranch${isNew ? " — new to your Field Guide!" : "."}`);
  }
}

/** Remove a monster from the ranch for a little gold. */
export function releaseMonster(state: GameState, content: ContentIndex, uid: string, now: number): GameState {
  const s = structuredClone(state);
  const m = findMonster(s, uid);
  if (m.locked) throw new Error("Unlock this monster before releasing it.");
  if (busyUids(s).has(uid)) throw new Error("Recall its party or expedition before releasing it.");
  stowGear(s, m);
  s.roster = s.roster.filter((r) => r.uid !== uid);
  s.gold += RELEASE_GOLD * m.level;
  addFeed(s, now, `${displayName(content, m)} was released back to the wild.`);
  return s;
}

export function toggleLock(state: GameState, uid: string): GameState {
  const s = structuredClone(state);
  const m = findMonster(s, uid);
  m.locked = !m.locked;
  return s;
}
