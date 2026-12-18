import { addFeed, type Buildings, type GameState } from "./state";

export const BUILDINGS_UNLOCK = "ranch-buildings";
export const BASE_ROSTER_LIMIT = 30;
export const BASE_INCUBATOR_SLOTS = 1;
/** The Expansion Permit is for sale once League 3 opens. */
export const PERMIT_UNLOCK = "league-3";
/** The Workshop is built once gear crafting unlocks (Bayou Bash tier 2). */
export const WORKSHOP_UNLOCK = "gear-crafting";
/** The Pop-up Camper (second expedition slot) is for sale once expeditions unlock. */
export const CAMPER_UNLOCK = "expeditions";

export type BuildingId = keyof Buildings;

export interface BuildingDef {
  id: BuildingId;
  name: string;
  /** Gold cost of each next level: costs[0] buys level 1. */
  costs: number[];
  /** Extra unlock needed before this can be bought (beyond ranch upgrades). */
  requires?: string;
  describe: (level: number) => string;
}

export const BUILDINGS: BuildingDef[] = [
  {
    id: "barn",
    name: "Barn",
    // Levels 4-5 (Phase 4a) are League 3 gold sinks.
    costs: [1500, 4000, 9000, 18000, 32000],
    describe: (lv) => `Room for ${BASE_ROSTER_LIMIT + 10 * lv} monsters.`,
  },
  {
    id: "incubator",
    name: "Incubator",
    costs: [2500, 7000, 16000],
    describe: (lv) => `${BASE_INCUBATOR_SLOTS + lv} egg slot${BASE_INCUBATOR_SLOTS + lv === 1 ? "" : "s"}.`,
  },
  {
    id: "kitchen",
    name: "Kitchen",
    costs: [1200, 3500, 9000],
    describe: (lv) => (lv === 0 ? "Shop prices and food as-is." : `Shop food ${Math.round(kitchenDiscount(lv) * 100)}% off; food is ${Math.round((kitchenBoost(lv) - 1) * 100)}% more nourishing.`),
  },
  {
    id: "permit",
    name: "Expansion Permit",
    costs: [25000],
    requires: PERMIT_UNLOCK,
    describe: (lv) => (lv === 0 ? "Two scouting parties." : "A third scouting party slot."),
  },
  {
    id: "workshop",
    name: "Workshop",
    costs: [6000, 15000, 30000],
    requires: WORKSHOP_UNLOCK,
    describe: (lv) =>
      lv === 0
        ? "Tier 1 crafting recipes at full gold cost."
        : `Tier ${Math.min(3, lv + 1)} recipes open; crafting costs ${Math.round(workshopDiscount(lv) * 100)}% less gold.`,
  },
  {
    id: "camper",
    name: "Pop-up Camper",
    costs: [60000],
    requires: CAMPER_UNLOCK,
    describe: (lv) => (lv === 0 ? "One expedition at a time." : "Two expeditions at once."),
  },
];

/** Fraction taken off crafting gold costs. */
export function workshopDiscount(level: number): number {
  return 0.15 * level;
}

export function buildingsUnlocked(state: GameState) {
  return state.unlocks.includes(BUILDINGS_UNLOCK);
}

export function buildingDef(id: BuildingId): BuildingDef {
  const def = BUILDINGS.find((b) => b.id === id);
  if (!def) throw new Error(`Unknown building ${id}`);
  return def;
}

/** True when the building can be bought at all (its extra unlock, if any, is in). */
export function buildingAvailable(state: GameState, id: BuildingId): boolean {
  const req = buildingDef(id).requires;
  return buildingsUnlocked(state) && (!req || state.unlocks.includes(req));
}

/** Cost of the next level, or null when maxed. */
export function buildingCost(state: GameState, id: BuildingId): number | null {
  return buildingDef(id).costs[state.buildings[id]] ?? null;
}

export function upgradeBuilding(state: GameState, id: BuildingId, now: number): GameState {
  if (!buildingsUnlocked(state)) throw new Error("Ranch upgrades unlock with the County Fair Cup final.");
  const cost = buildingCost(state, id);
  if (cost === null) throw new Error("That building is fully upgraded.");
  const req = buildingDef(id).requires;
  if (req && !state.unlocks.includes(req)) throw new Error(`${buildingDef(id).name} isn't for sale yet.`);
  if (state.gold < cost) throw new Error(`You need ${cost} gold.`);
  const s = structuredClone(state);
  s.gold -= cost;
  s.buildings[id]++;
  const def = buildingDef(id);
  addFeed(s, now, `${def.name} upgraded to level ${s.buildings[id]}. ${def.describe(s.buildings[id])}`);
  return s;
}

export function rosterLimit(state: GameState): number {
  return BASE_ROSTER_LIMIT + 10 * (state.buildings?.barn ?? 0);
}

export function incubatorSlots(state: GameState): number {
  return BASE_INCUBATOR_SLOTS + (state.buildings?.incubator ?? 0);
}

/** Party slots added by buildings (the Expansion Permit). */
export function permitSlots(state: GameState): number {
  return state.buildings?.permit ?? 0;
}

/** Positive care from food is multiplied by this. */
export function kitchenBoost(level: number): number {
  return 1 + 0.25 * level;
}

/** Fraction taken off Shop food prices. */
export function kitchenDiscount(level: number): number {
  return 0.15 * level;
}
