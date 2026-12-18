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

/**
 * One owned piece of gear. Gear has identity (save v6) so it can carry an enhancement level and
 * charms in its sockets. Unequipped gear sits in GameState.gearBag; equipped gear sits on its monster.
 */
export interface GearInstance {
  id: string;
  /** The gear item in content. */
  item: string;
  /** Enhancement level 0..10 (gear enhancement, Gold Rush Open tier 2). */
  level: number;
  /** Charm item ids by socket index (null = empty). Only as long as the item has sockets. */
  charms: (string | null)[];
}

/** A monster's two gear slots. */
export type GearSlots = [GearInstance | null, GearInstance | null];

/** How many gear slots a monster has in the save (slot 2 only takes gear once gear-slot-2 is owned). */
export const GEAR_SLOT_COUNT = 2;

/** The pieces a monster is wearing, slot order, empty slots left out. */
export function equippedGear(m: Pick<MonsterInstance, "gear">): GearInstance[] {
  return m.gear.filter((g): g is GearInstance => !!g);
}

/**
 * How a monster came to the ranch (save v9). "unknown" marks monsters from older saves that can't
 * be told apart; the no-fusions side cup lets them in (see tourney.ts).
 */
export const ORIGINS = ["starter", "tamed", "hatched", "fused", "summoned", "legendary", "unknown"] as const;
export type MonsterOrigin = (typeof ORIGINS)[number];

/**
 * A mutation (save v10; mutation fusion, Space Coast Grand Prix tier 1): made by fusing with a
 * catalyst. The monster fights with these elements, +10% to every stat and this trait (applied
 * on top of its grid, never inherited). See mutation.ts.
 */
export interface Mutation {
  /** The catalyst item used. */
  catalyst: string;
  /** Battle elements after the catalyst's element rule. */
  elements: string[];
  /** One trait from the catalyst's pool. */
  trait: string;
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
  /** Star tier 0-5 (save v9; star ranks, Hollywood Showdown tier 1): +5% to every stat per star. */
  stars: number;
  /**
   * Ascended stars 0-5 past the fifth star (save v11; Ascension, post-game): stars 6-10, +4% to every
   * stat each. See ascension.ts.
   */
  ascended: number;
  /** How it joined the ranch (save v9). */
  origin: MonsterOrigin;
  /** Hidden 0..31 per stat. */
  potentials: Record<StatKey, number>;
  temperament: Temperament;
  care: CareStats;
  skills: string[];
  /**
   * The trait grid, row by row (null = empty): 3x3 (9 slots), or 4x4 (16 slots) once
   * trait-grid-4x4 is owned. See traitgrid.ts.
   */
  traits: (string | null)[];
  /**
   * Gear slots (save v7): slot 1 (index 0) opens with the Backyard Brawl, slot 2 (index 1) with the
   * Big Apple Invitational final. Always two entries; null = empty.
   */
  gear: GearSlots;
  /** The mythic gear slot (save v10; opens with the Space Coast Grand Prix final): one mythic piece or null. */
  mythicGear: GearInstance | null;
  /** Mutation from a catalyst fusion (save v10), or null. */
  mutation: Mutation | null;
  locked: boolean;
  bornAt: number;
  /** Battles won (idle and tourney), for "wins" evolution conditions. */
  battlesWon: number;
  /** Like an everstone: when set, this monster never evolves. */
  holdEvolution: boolean;
  /** When Play and Train are next available (ms since epoch). */
  cooldowns: { play: number; train: number };
}

export interface Buildings {
  barn: number;
  incubator: number;
  kitchen: number;
  /** Expansion permit: 1 adds a third party slot. */
  permit: number;
  /** Workshop (gear crafting): cheaper recipes and higher recipe tiers. */
  workshop: number;
  /** Pop-up Camper: a second expedition slot. */
  camper: number;
}

/** A party away on an expedition (see expeditions.ts). */
export interface ExpeditionRun {
  id: string;
  destination: string;
  members: string[];
  hours: number;
  startedAt: number;
  returnAt: number;
  /** Team power when the party set out; rewards use this, so gear swaps mid-trip don't count. */
  power: number;
}

/** What an expedition brought home. */
export interface ExpeditionReport {
  destination: string;
  at: number;
  members: string[];
  gold: number;
  xp: number;
  items: Record<string, number>;
}

export interface ExpeditionState {
  active: ExpeditionRun[];
  /** Most recent returns, newest first, capped. */
  log: ExpeditionReport[];
}

/** Legendary den progress (save v9, see dens.ts). */
export interface DenState {
  /** Wins per den, all time (the tame on the 4th win counts these). */
  wins: Record<string, number>;
  /** Local day number of each den's last win: one win per den per day, and it never rolls back. */
  lastWin: Record<string, number>;
  /** Dens whose legendary has ever been tamed (a new tame roll needs none owned right now). */
  tamed: string[];
}

/** Seasons (save v9, see seasons.ts). */
export interface SeasonState {
  /** The current Season, from 1. */
  number: number;
  /** Season Tokens on hand. */
  tokens: number;
  /** Perk ranks bought, by perk id. */
  perks: Record<string, number>;
  /** Dens won this Season (distinct ids), for the token formula. */
  densBeaten: string[];
  /** Every tourney cleared in an earlier Season: re-clears skip their first-clear items. */
  pastClears: string[];
}

/** Liberty League Finals (save v11, see liberty.ts). League 10 is never reset by Seasons. */
export interface LibertyState {
  /** The team that won each no-repeats tier on its first clear, by tourney id (uids, kept for good). */
  teams: Record<string, string[]>;
  /** When the National Championship was first won (the champion title), or null. */
  championAt: number | null;
}

/** Post-game (save v11): the weekly cup and Marathon mode. Week and day numbers never roll backward. */
export interface PostGameState {
  cup: {
    /** Highest cup week entered (see cups.ts); a clock set backward still counts as this week. */
    week: number;
    /** The last cup week whose rewards were paid (-1 before the first). */
    wonWeek: number;
  };
  marathon: {
    /** Local day number of the last scored run (0 before the first); never rolls back. */
    day: number;
    /** Fights won in that day's scored run. */
    best: number;
    /** Most fights won in any scored run. */
    personalBest: number;
  };
}

/** Gear crafting state (see crafting.ts). */
export interface CraftingState {
  /** Recipe the craft queue keeps making whenever materials and gold allow, or null when off. */
  queue: string | null;
  /** Hidden recipes revealed by side quests. */
  known: string[];
}

/** One request on the side quest board (see quests.ts). */
export interface QuestInstance {
  /** Quest template id. */
  template: string;
  /** For area-wins quests: the area to win in. */
  area?: string;
  progress: number;
  claimed: boolean;
}

export interface QuestBoard {
  /** Local calendar day number the board was drawn for (0 before the first draw). */
  day: number;
  board: QuestInstance[];
  autoClaim: boolean;
}

/** An egg warming in the incubator. */
export interface IncubatorSlot {
  egg: string;
  placedAt: number;
  hatchAt: number;
}

/** A team stationed in an area. It battles wild monsters on a timer, online or offline. */
export interface Party {
  id: string;
  area: string;
  members: string[];
  /** Time of the next encounter (ms since epoch). */
  nextAt: number;
  battles: number;
  wins: number;
}

export interface FeedEntry {
  at: number;
  text: string;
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
  parties: Party[];
  /** Species ever owned (Field Guide). */
  discovered: string[];
  /** Recent happenings shown on the ranch. Newest first, capped. */
  feed: FeedEntry[];
  settings: { battleSpeed: number; autoFeed: boolean };
  /** Next hourly care tick (decay, auto-feed, evolution checks). */
  careTickAt: number;
  buildings: Buildings;
  incubator: IncubatorSlot[];
  /** Fixed per save; seeds the daily quest board together with the date. */
  questSeed: number;
  crafting: CraftingState;
  quests: QuestBoard;
  /** Unequipped gear, one entry per piece. */
  gearBag: GearInstance[];
  nextGearId: number;
  expeditions: ExpeditionState;
  /** Special fusion recipes found so far (ids from special-recipes.json), in discovery order. */
  recipesFound: string[];
  /** Relics owned (relic item ids, save v8), in the order found. Usable once `relics` is owned. */
  relics: string[];
  /** Field Guide family rewards claimed (save v8), as "<family>:50" and "<family>:100". */
  guideRewards: string[];
  /** Legendary den progress (save v9). */
  dens: DenState;
  /** Seasons (save v9). */
  season: SeasonState;
  /** Liberty League Finals (save v11). */
  liberty: LibertyState;
  /** Weekly cups and Marathon mode (save v11). */
  postGame: PostGameState;
}

/** Trait grid layer 2 (Tornado Alley Classic tier 2): grids grow from 3x3 to 4x4. */
export const TRAIT_GRID_4X4_UNLOCK = "trait-grid-4x4";

/** Slots in a new monster's trait grid: 9, or 16 once the 4x4 grid is owned. */
export function gridSlotsFor(unlocks: readonly string[]): number {
  return unlocks.includes(TRAIT_GRID_4X4_UNLOCK) ? 16 : 9;
}

export const STARTER_SPECIES = "fizzlet";
export const STARTER_LEVEL = 3;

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
    stars: 0,
    ascended: 0,
    origin: "tamed",
    potentials,
    temperament: rng.pick(TEMPERAMENTS),
    care: { food: 50, mood: 50, discipline: 50, fitness: 50 },
    skills,
    traits: Array.from({ length: gridSlotsFor(state.unlocks) }, (_, i) => sp.innateTraits[i] ?? null),
    gear: [null, null],
    mythicGear: null,
    mutation: null,
    locked: false,
    bornAt: now,
    battlesWon: 0,
    holdEvolution: false,
    cooldowns: { play: 0, train: 0 },
  };
}

export function createNewGame(content: ContentIndex, seed: string | number, now: number): GameState {
  const rng = Rng.fromSeed(seed);
  const state: GameState = {
    version: 11,
    createdAt: now,
    lastSeenAt: now,
    rng: rng.state(),
    nextUid: 1,
    gold: 100,
    unlocks: [],
    clearedTourneys: [],
    roster: [],
    inventory: { kibble: 5, "half-a-sandwich": 2 },
    parties: [],
    discovered: [],
    feed: [],
    settings: { battleSpeed: 1, autoFeed: true },
    careTickAt: now + 60 * 60 * 1000,
    buildings: { barn: 0, incubator: 0, kitchen: 0, permit: 0, workshop: 0, camper: 0 },
    incubator: [],
    // A separate stream so the main RNG (and every earlier roll) is unchanged.
    questSeed: Rng.fromSeed(`${seed}:quests`).nextUint32(),
    crafting: { queue: null, known: [] },
    quests: { day: 0, board: [], autoClaim: false },
    gearBag: [],
    nextGearId: 1,
    expeditions: { active: [], log: [] },
    recipesFound: [],
    relics: [],
    guideRewards: [],
    dens: { wins: {}, lastWin: {}, tamed: [] },
    season: { number: 1, tokens: 0, perks: {}, densBeaten: [], pastClears: [] },
    liberty: { teams: {}, championAt: null },
    postGame: { cup: { week: 0, wonWeek: -1 }, marathon: { day: 0, best: 0, personalBest: 0 } },
  };
  const starter = createMonster(state, content, STARTER_SPECIES, STARTER_LEVEL, rng, now);
  starter.locked = true;
  starter.origin = "starter";
  state.roster.push(starter);
  state.discovered.push(starter.species);
  state.rng = rng.state();
  return state;
}

export const FEED_LIMIT = 60;

export function addFeed(state: GameState, at: number, text: string) {
  state.feed.unshift({ at, text });
  if (state.feed.length > FEED_LIMIT) state.feed.length = FEED_LIMIT;
}

export function addItem(state: GameState, item: string, n = 1) {
  state.inventory[item] = (state.inventory[item] ?? 0) + n;
  if (state.inventory[item]! <= 0) delete state.inventory[item];
}

export function findMonster(state: GameState, uid: string): MonsterInstance {
  const m = state.roster.find((r) => r.uid === uid);
  if (!m) throw new Error(`No monster ${uid}`);
  return m;
}

export function displayName(content: ContentIndex, m: MonsterInstance): string {
  return m.nickname ?? content.species.get(m.species)?.name ?? m.species;
}

/** Average of the four care stats. */
export function careAverage(c: CareStats): number {
  return (c.food + c.mood + c.discipline + c.fitness) / 4;
}

export const WELL_CARED_AVG = 70;
export const HUNGRY_FOOD = 20;

/** Battle stat multiplier from care: +5% when well cared for, -10% when hungry (hunger wins). */
export function careMultiplier(c: CareStats): number {
  if (c.food < HUNGRY_FOOD) return 0.9;
  if (careAverage(c) >= WELL_CARED_AVG) return 1.05;
  return 1;
}

/** Skills an owned monster brings into battle (its most recent ones); plus levels raise it. */
export const BATTLE_SKILLS = 6;

/**
 * The battle line-up entry for an owned monster. Pass careOn once raising is unlocked so
 * care affects battle stats, and statBonus for trait grid bingos (see member.ts).
 */
export function toMember(m: MonsterInstance, careOn = false, statBonus?: Partial<Record<StatKey, number>>, maxSkills = BATTLE_SKILLS) {
  const mult = careOn ? careMultiplier(m.care) : 1;
  const [g1, g2] = m.gear;
  return {
    statMult: mult === 1 ? undefined : mult,
    statBonus: statBonus && Object.keys(statBonus).length ? statBonus : undefined,
    species: m.species,
    level: m.level,
    uid: m.uid,
    name: m.nickname,
    plus: m.plus,
    stars: m.stars ? m.stars : undefined,
    ascended: m.ascended ? m.ascended : undefined,
    potentials: m.potentials,
    temperament: m.temperament,
    skills: m.skills.slice(-maxSkills),
    traits: m.traits.filter((t): t is string => !!t),
    gear: g1?.item ?? null,
    gearLevel: g1?.level ? g1.level : undefined,
    charms: g1?.charms.some((c) => c) ? g1.charms.filter((c): c is string => !!c) : undefined,
    gear2: g2 ? { item: g2.item, level: g2.level || undefined, charms: g2.charms.some((c) => c) ? g2.charms.filter((c): c is string => !!c) : undefined } : undefined,
    mythicGear: m.mythicGear?.item,
    mutation: m.mutation ? { elements: m.mutation.elements, trait: m.mutation.trait } : undefined,
  };
}
