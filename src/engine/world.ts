import type { ContentIndex } from "./data/load";
import { runBattle } from "./battle/sim";
import { grantXp, xpValue, type LevelUp } from "./leveling";
import { Rng } from "./rng";
import { activeEncounters } from "./schedule";
import {
  ROSTER_LIMIT,
  addFeed,
  addItem,
  createMonster,
  displayName,
  findMonster,
  toMember,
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
  return 1 + (state.unlocks.includes("scout-party-2") ? 1 : 0);
}

export function isAreaOpen(state: GameState, content: ContentIndex, areaId: string): boolean {
  const area = content.areas.get(areaId);
  return !!area && (!area.unlock || state.unlocks.includes(area.unlock));
}

/** Monsters busy in a party can't be fused or released. */
export function busyUids(state: GameState): Set<string> {
  return new Set(state.parties.flatMap((p) => p.members));
}

export function assignParty(state: GameState, content: ContentIndex, areaId: string, uids: string[], now: number): GameState {
  if (!isAreaOpen(state, content, areaId)) throw new Error("That area isn't open yet.");
  if (uids.length < 1 || uids.length > PARTY_SIZE) throw new Error(`A party has 1 to ${PARTY_SIZE} monsters.`);
  const s = structuredClone(state);
  const existing = s.parties.find((p) => p.area === areaId);
  const busy = new Set(s.parties.filter((p) => p !== existing).flatMap((p) => p.members));
  for (const uid of uids) {
    findMonster(s, uid);
    if (busy.has(uid)) throw new Error("That monster is already in another party.");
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
}

function emptySummary(from: number, to: number): ProgressSummary {
  return { from, to, battles: 0, wins: 0, gold: 0, items: {}, recruits: [], released: [], levelUps: [] };
}

/**
 * Runs every encounter that has come due since the parties' last encounters, up to the
 * offline cap. The same function powers the live tick and catch-up after time away.
 */
export function advance(state: GameState, content: ContentIndex, now: number): { state: GameState; summary: ProgressSummary } {
  const s = structuredClone(state);
  const summary = emptySummary(s.lastSeenAt, now);
  const rng = new Rng(s.rng);
  const earliest = now - OFFLINE_CAP_MS;

  for (const party of s.parties) {
    if (party.nextAt < earliest) party.nextAt = earliest;
    // A clock that jumped backward (or a save from a device that was ahead) must not stall parties.
    if (party.nextAt > now + ENCOUNTER_MS) party.nextAt = now + ENCOUNTER_MS;
    while (party.nextAt <= now) {
      runEncounter(s, content, party.id, party.nextAt, rng, summary);
      party.nextAt += ENCOUNTER_MS;
    }
  }
  s.rng = rng.state();
  s.lastSeenAt = now;
  return { state: s, summary };
}

function runEncounter(s: GameState, content: ContentIndex, partyId: string, at: number, rng: Rng, summary: ProgressSummary) {
  const party = s.parties.find((p) => p.id === partyId)!;
  const area = content.areas.get(party.area);
  const members = party.members.map((uid) => s.roster.find((m) => m.uid === uid)).filter((m) => !!m);
  if (!area || members.length === 0) return;
  const pool = activeEncounters(area, new Date(at));
  if (pool.length === 0) return;

  const groupSize = Math.min(PARTY_SIZE, 1 + rng.int(0, members.length - 1));
  const wild = Array.from({ length: groupSize }, () => {
    const enc = rng.weighted(pool.map((e) => ({ value: e, weight: e.weight })));
    return { species: enc.species, level: rng.int(enc.levels[0], enc.levels[1]) };
  });

  // Training battles start at full health: only tourneys carry damage.
  const result = runBattle(content, {
    seed: rng.nextUint32(),
    log: false,
    teams: [
      { name: "Party", members: members.map(toMember) },
      { name: "Wild", members: wild },
    ],
  });
  party.battles++;
  summary.battles++;
  if (result.winner !== 0) return;
  party.wins++;
  summary.wins++;

  // XP is shared among monsters still standing.
  const standing = result.teams[0].filter((r) => !r.fainted).map((r) => r.uid!);
  const xp = wild.reduce((sum, w) => sum + xpValue(content, w.species, w.level), 0);
  for (const uid of standing) {
    const m = findMonster(s, uid);
    const up = grantXp(content, m, xp / standing.length);
    if (up) {
      summary.levelUps.push(up);
      addFeed(s, at, `${displayName(content, m)} reached level ${up.level}.`);
    }
  }

  const gold = wild.reduce((sum, w) => sum + 2 + w.level, 0);
  s.gold += gold;
  summary.gold += gold;

  for (const drop of area.drops) {
    if (rng.chance(drop.chance)) {
      addItem(s, drop.item);
      summary.items[drop.item] = (summary.items[drop.item] ?? 0) + 1;
    }
  }

  for (const w of wild) {
    const isNew = !s.discovered.includes(w.species);
    const name = content.species.get(w.species)?.name ?? w.species;
    const full = s.roster.length >= ROSTER_LIMIT;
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
  if (busyUids(s).has(uid)) throw new Error("Recall its party before releasing it.");
  if (m.gear) addItem(s, m.gear);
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
