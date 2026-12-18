import type { ContentIndex } from "./data/load";
import type { CraftRecipe } from "./data/schema";
import { workshopDiscount } from "./buildings";
import { questEvent } from "./quests";
import { addFeed, addItem, type GameState } from "./state";
import { gainItem, ownedCount } from "./gear";

/**
 * Gear crafting (gear layer 2, Bayou Bash tier 2). Recipes in src/content/crafting.json turn
 * materials plus gold into one piece of gear, instantly. The Workshop building opens recipe
 * tiers (tier t needs Workshop level t - 1) and takes 15% off the gold per level. Hidden
 * recipes stay off the list until a side quest reveals them.
 *
 * The craft queue keeps making one chosen recipe whenever materials and gold allow, from the
 * idle loop (advance), so it runs offline too. It pauses once the bag holds QUEUE_KEEP of that
 * gear, so it never burns all your gold on one piece.
 */
export const CRAFTING_UNLOCK = "gear-crafting";
export const QUEUE_KEEP = 5;

export function craftingUnlocked(state: GameState) {
  return state.unlocks.includes(CRAFTING_UNLOCK);
}

/** Recipes the player can see: every normal recipe, plus hidden ones once revealed; recipes with an unlock key only once it's owned. */
export function recipeVisible(state: GameState, r: CraftRecipe): boolean {
  if (r.unlock && !state.unlocks.includes(r.unlock)) return false;
  return !r.hidden || state.crafting.known.includes(r.id);
}

export function recipeTierOpen(state: GameState, r: CraftRecipe): boolean {
  return state.buildings.workshop >= r.tier - 1;
}

export function craftCost(state: GameState, r: CraftRecipe): number {
  return Math.round(r.gold * (1 - workshopDiscount(state.buildings.workshop)));
}

export function visibleRecipes(state: GameState, content: ContentIndex): CraftRecipe[] {
  return content.bundle.crafting.filter((r) => recipeVisible(state, r));
}

/** Why a recipe can't be crafted right now, or null if it can. */
export function craftProblem(state: GameState, content: ContentIndex, recipeId: string): string | null {
  if (!craftingUnlocked(state)) return "Gear crafting unlocks with the Bayou Bash.";
  const r = content.crafting.get(recipeId);
  if (!r || !recipeVisible(state, r)) return "Unknown recipe.";
  if (!recipeTierOpen(state, r)) return `Tier ${r.tier} recipes need a level ${r.tier - 1} Workshop.`;
  if (content.items.get(r.output)?.relic && (state.relics ?? []).includes(r.output)) return "You already have that relic.";
  for (const m of r.materials) {
    if ((state.inventory[m.item] ?? 0) < m.count) return `Needs ${m.count} ${content.items.get(m.item)?.name ?? m.item}.`;
  }
  const cost = craftCost(state, r);
  if (state.gold < cost) return `Needs ${cost} gold.`;
  return null;
}

/** Crafts in place (mutates `s`). Callers check craftProblem first. */
function craftInto(s: GameState, content: ContentIndex, r: CraftRecipe, at: number, quiet: boolean) {
  for (const m of r.materials) addItem(s, m.item, -m.count);
  s.gold -= craftCost(s, r);
  gainItem(s, content, r.output);
  questEvent(s, content, { type: "craft" });
  if (!quiet) addFeed(s, at, `Crafted a ${content.items.get(r.output)?.name ?? r.output} at the Workshop.`);
}

export function craftGear(state: GameState, content: ContentIndex, recipeId: string, now: number): GameState {
  const problem = craftProblem(state, content, recipeId);
  if (problem) throw new Error(problem);
  const s = structuredClone(state);
  craftInto(s, content, content.crafting.get(recipeId)!, now, false);
  return s;
}

/** Turns the craft queue on for a recipe, or off with null. */
export function setCraftQueue(state: GameState, content: ContentIndex, recipeId: string | null): GameState {
  if (!craftingUnlocked(state)) throw new Error("Gear crafting unlocks with the Bayou Bash.");
  if (recipeId) {
    const r = content.crafting.get(recipeId);
    if (!r || !recipeVisible(state, r)) throw new Error("Unknown recipe.");
    // Mythic gear costs too much to make unattended.
    if (content.items.get(r.output)?.gear?.mythic) throw new Error("Mythic gear can't go on the craft queue.");
  }
  const s = structuredClone(state);
  s.crafting.queue = recipeId;
  return s;
}

/**
 * Runs the craft queue (mutates `s`): crafts the queued recipe as many times as materials and
 * gold allow, until the bag holds QUEUE_KEEP of it. Returns how many were made. Does nothing
 * before gear crafting unlocks.
 */
export function runCraftQueue(s: GameState, content: ContentIndex, at: number): number {
  const id = s.crafting?.queue;
  if (!id || !craftingUnlocked(s)) return 0;
  const r = content.crafting.get(id);
  if (!r || content.items.get(r.output)?.gear?.mythic) return 0;
  let made = 0;
  while (ownedCount(s, content, r.output) < QUEUE_KEEP && craftProblem(s, content, id) === null) {
    craftInto(s, content, r, at, true);
    made++;
  }
  if (made) addFeed(s, at, `The craft queue made ${made === 1 ? "a" : made} ${content.items.get(r.output)?.name ?? r.output}${made === 1 ? "" : "s"}.`);
  return made;
}
