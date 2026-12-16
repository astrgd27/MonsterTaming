import { addFeed, type Buildings, type GameState } from "./state";

export const BUILDINGS_UNLOCK = "ranch-buildings";
export const BASE_ROSTER_LIMIT = 30;
export const BASE_INCUBATOR_SLOTS = 1;

export type BuildingId = keyof Buildings;

export interface BuildingDef {
  id: BuildingId;
  name: string;
  /** Gold cost of each next level: costs[0] buys level 1. */
  costs: number[];
  describe: (level: number) => string;
}

export const BUILDINGS: BuildingDef[] = [
  {
    id: "barn",
    name: "Barn",
    costs: [1500, 4000, 9000],
    describe: (lv) => `Room for ${BASE_ROSTER_LIMIT + 10 * lv} monsters.`,
  },
  {
    id: "incubator",
    name: "Incubator",
    costs: [2500, 7000],
    describe: (lv) => `${BASE_INCUBATOR_SLOTS + lv} egg slot${BASE_INCUBATOR_SLOTS + lv === 1 ? "" : "s"}.`,
  },
  {
    id: "kitchen",
    name: "Kitchen",
    costs: [1200, 3500],
    describe: (lv) => (lv === 0 ? "Shop prices and food as-is." : `Shop food ${Math.round(kitchenDiscount(lv) * 100)}% off; food is ${Math.round((kitchenBoost(lv) - 1) * 100)}% more nourishing.`),
  },
];

export function buildingsUnlocked(state: GameState) {
  return state.unlocks.includes(BUILDINGS_UNLOCK);
}

export function buildingDef(id: BuildingId): BuildingDef {
  const def = BUILDINGS.find((b) => b.id === id);
  if (!def) throw new Error(`Unknown building ${id}`);
  return def;
}

/** Cost of the next level, or null when maxed. */
export function buildingCost(state: GameState, id: BuildingId): number | null {
  return buildingDef(id).costs[state.buildings[id]] ?? null;
}

export function upgradeBuilding(state: GameState, id: BuildingId, now: number): GameState {
  if (!buildingsUnlocked(state)) throw new Error("Ranch upgrades unlock with the County Fair Cup final.");
  const cost = buildingCost(state, id);
  if (cost === null) throw new Error("That building is fully upgraded.");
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

/** Positive care from food is multiplied by this. */
export function kitchenBoost(level: number): number {
  return 1 + 0.25 * level;
}

/** Fraction taken off Shop food prices. */
export function kitchenDiscount(level: number): number {
  return 0.15 * level;
}
