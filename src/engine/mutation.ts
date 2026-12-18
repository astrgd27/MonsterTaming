import type { ContentIndex } from "./data/load";
import type { Item } from "./data/schema";
import type { Rng } from "./rng";
import type { GameState, Mutation } from "./state";

/**
 * Mutation fusion (Space Coast Grand Prix tier 1). A fusion may add one catalyst item, which is
 * used up. The child is mutated:
 * - Element rule: the catalyst's element joins as a second element when the child has one
 *   element; when it already has two, the catalyst's element replaces the second one. A child
 *   that already has the catalyst's element keeps its elements.
 * - +10% to every stat (MUTATION_STAT_BONUS in stats.ts).
 * - One trait drawn at random from the catalyst's pool. It sits on top of the trait grid (it
 *   doesn't take a slot and is never passed down).
 * Mutations never stack: a mutated parent passes nothing mutated, so a child is mutated only when
 * a catalyst goes into its own fusion, and then it has exactly that one mutation.
 */
export const MUTATION_UNLOCK = "mutation-fusion";

export function mutationUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(MUTATION_UNLOCK);
}

/** The battle elements a mutated monster gets from a catalyst element (the rule above). */
export function mutatedElements(elements: readonly string[], catalystElement: string): string[] {
  if (elements.includes(catalystElement)) return [...elements];
  return [elements[0]!, catalystElement];
}

/** Catalyst items the player holds, in content order. */
export function heldCatalysts(state: GameState, content: ContentIndex): Item[] {
  return content.bundle.items.filter((i) => i.catalyst && (state.inventory[i.id] ?? 0) > 0);
}

/** Why a catalyst can't go into a fusion, or null if it can. */
export function catalystProblem(state: GameState, content: ContentIndex, catalyst: string): string | null {
  if (!mutationUnlocked(state)) return "Mutation fusion unlocks with the Space Coast Grand Prix: Beach Lot Qualifier.";
  if (!content.items.get(catalyst)?.catalyst) return "That isn't a catalyst.";
  if ((state.inventory[catalyst] ?? 0) < 1) return `You don't have a ${content.items.get(catalyst)!.name}.`;
  return null;
}

/** Rolls the mutation a catalyst gives a child of this species (uses the fusion's RNG). */
export function rollMutation(content: ContentIndex, catalyst: string, childSpecies: string, rng: Rng): Mutation {
  const cat = content.items.get(catalyst)!.catalyst!;
  const sp = content.species.get(childSpecies)!;
  return { catalyst, elements: mutatedElements(sp.elements, cat.element), trait: rng.pick(cat.traits) };
}

/** A tourney opponent's declared mutation as battle input. */
export function opponentMutation(content: ContentIndex, species: string, mutation: { catalyst: string; trait: string }): { elements: string[]; trait: string } {
  const cat = content.items.get(mutation.catalyst)!.catalyst!;
  return { elements: mutatedElements(content.species.get(species)!.elements, cat.element), trait: mutation.trait };
}
