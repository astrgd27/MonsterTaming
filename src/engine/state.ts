import { Rng, type RngState } from "./rng";
import type { ContentIndex } from "./data/load";
import { STAT_KEYS, type StatKey } from "./data/schema";

export const TEMPERAMENTS = ["steady", "brave", "sturdy", "clever", "speedy", "hardy", "jittery", "lazy"] as const;
export type Temperament = (typeof TEMPERAMENTS)[number];

export interface CareStats {
  food: number;
  mood: number;
  discipline: number;
  fitness: number;
}

/** One monster the player owns. Species data is looked up from content by id. */
export interface MonsterInstance {
  uid: string;
  species: string;
  nickname?: string;
  level: number;
  xp: number;
  /** Plus level from fusion (DQM-style). */
  plus: number;
  /** Hidden 0..31 per stat. */
  potentials: Record<StatKey, number>;
  temperament: Temperament;
  care: CareStats;
  skills: string[];
  traits: string[];
  gear: string | null;
  locked: boolean;
  bornAt: number;
}

export interface GameState {
  version: number;
  createdAt: number;
  /** Last time the game was open; offline progress is measured from here. */
  lastSeenAt: number;
  rng: RngState;
  nextUid: number;
  gold: number;
  unlocks: string[];
  clearedTourneys: string[];
  roster: MonsterInstance[];
  inventory: Record<string, number>;
  settings: { battleSpeed: number };
}

export const STARTER_SPECIES = "fizzlet";

export function createMonster(state: GameState, content: ContentIndex, speciesId: string, level: number, rng: Rng, now: number): MonsterInstance {
  const sp = content.species.get(speciesId);
  if (!sp) throw new Error(`createMonster: unknown species ${speciesId}`);
  const potentials = Object.fromEntries(STAT_KEYS.map((k) => [k, rng.int(0, 31)])) as Record<StatKey, number>;
  const skills = sp.learnset.filter((l) => l.level <= level).map((l) => l.skill);
  const uid = `m${state.nextUid++}`;
  return {
    uid,
    species: sp.id,
    level,
    xp: 0,
    plus: 0,
    potentials,
    temperament: rng.pick(TEMPERAMENTS),
    care: { food: 50, mood: 50, discipline: 50, fitness: 50 },
    skills,
    traits: [...sp.innateTraits],
    gear: null,
    locked: false,
    bornAt: now,
  };
}

export function createNewGame(content: ContentIndex, seed: string | number, now: number): GameState {
  const rng = Rng.fromSeed(seed);
  const state: GameState = {
    version: 1,
    createdAt: now,
    lastSeenAt: now,
    rng: rng.state(),
    nextUid: 1,
    gold: 100,
    unlocks: [],
    clearedTourneys: [],
    roster: [],
    inventory: { kibble: 5, "half-a-sandwich": 2 },
    settings: { battleSpeed: 1 },
  };
  const starter = createMonster(state, content, STARTER_SPECIES, 1, rng, now);
  starter.locked = true;
  state.roster.push(starter);
  state.rng = rng.state();
  return state;
}
