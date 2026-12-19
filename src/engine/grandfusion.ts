import type { ContentIndex } from "./data/load";
import { STAT_KEYS, type GrandCondition, type GrandRecipe, type Species, type StatKey } from "./data/schema";
import { activeEventIds } from "./events";
import { INHERITED_SKILLS, INHERITED_TRAITS, INHERITED_TRAITS_4X4, MAX_PLUS, autoPickSkills, plusLevelsUnlocked, skillInheritanceUnlocked, tripleInheritSlots, tripleInheritableSkills } from "./fusion";
import { stowGear } from "./gear";
import { questEvent } from "./quests";
import { Rng } from "./rng";
import { addFeed, createMonster, displayName, findMonster, type GameState, type MonsterInstance } from "./state";
import { grid4x4Unlocked, gridTraits, placeTrait, traitGridUnlocked } from "./traitgrid";
import { busyUids } from "./world";

/**
 * Grand Fusion (post-game, granted by the Liberty League Finals with post-game). Four particular
 * parents, in any order, fuse into a rank X Grand monster named by a grand recipe
 * (grand-recipes.json). One recipe slot may take any monster of a family. Legendaries and mythics
 * may be parents; Grand monsters, event species and locked monsters may not. A recipe can add
 * conditions checked at fusion time (plus level, mutation catalyst, held gear, stars, or a
 * seasonal event by the game clock). Recipes stay secret until made once; the Field Guide shows a
 * hint per recipe and, once two of the four parents are on the ranch, their names.
 *
 * The child starts at level 1 with:
 * - stars: floor(average parent stars / 2);
 * - plus: floor(average parent plus) + 2 (max 99);
 * - potentials leaning toward the best two parents;
 * - skills: the player's pick (or the bot's) from all four parents' skills, with as many slots as
 *   the two parents with the most plus would give a normal fusion;
 * - traits: all four parents' grid traits in one pool, picked up at random as far as a fusion child
 *   may (4, or 6 with the 4x4 grid) and as the grid has room.
 * All four parents are used up; their gear goes back to the bag.
 */
export const GRAND_FUSION_UNLOCK = "grand-fusion";
/** Every grand fusion parent must be at least this level. */
export const GRAND_MIN_LEVEL = 50;
/** Plus a grand child gets on top of the parents' average. */
export const GRAND_PLUS_GAIN = 2;
/** Parents of a recipe the player must own before the Field Guide names them. */
export const GRAND_REVEAL_AT = 2;

export function grandFusionUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(GRAND_FUSION_UNLOCK);
}

const matches = (pattern: string, sp: Species) => (pattern.startsWith("family:") ? sp.family === pattern.slice("family:".length) : pattern === sp.id);

/** Every ordering of four slots. */
const PERMS: number[][] = (() => {
  const out: number[][] = [];
  const go = (rest: number[], acc: number[]) => {
    if (!rest.length) out.push(acc);
    for (const x of rest) go(rest.filter((y) => y !== x), [...acc, x]);
  };
  go([0, 1, 2, 3], []);
  return out;
})();

/** The way four species fill a recipe's slots (slot i takes species order[i]), or null. */
function fillOrder(r: GrandRecipe, four: readonly Species[]): number[] | null {
  if (four.length !== 4) return null;
  return PERMS.find((p) => r.parents.every((pattern, i) => matches(pattern, four[p[i]!]!))) ?? null;
}

/** The grand recipe four species make, in any order: an all-species recipe beats one with a family slot. */
export function grandRecipeFor(content: ContentIndex, four: readonly Species[]): GrandRecipe | undefined {
  let familyHit: GrandRecipe | undefined;
  for (const r of content.bundle.grandRecipes) {
    if (!fillOrder(r, four)) continue;
    if (!r.parents.some((x) => x.startsWith("family:"))) return r;
    familyHit ??= r;
  }
  return familyHit;
}

/** Display name for a recipe slot: a species name or "any <Family> monster". */
export function grandSlotName(content: ContentIndex, pattern: string): string {
  if (pattern.startsWith("family:")) return `any ${content.families.get(pattern.slice(7))?.name ?? pattern} monster`;
  return content.species.get(pattern)?.name ?? pattern;
}

/** Plain words for a condition. */
export function describeGrandCondition(content: ContentIndex, c: GrandCondition): string {
  const who = "parent" in c && c.parent ? grandSlotName(content, c.parent) : "";
  switch (c.type) {
    case "plus":
      return `${who} at +${c.min} or higher`;
    case "mutation":
      return `${who} mutated with a ${content.items.get(c.catalyst)?.name ?? c.catalyst}`;
    case "holding":
      return `${who} holding ${content.items.get(c.item)?.name ?? c.item}`;
    case "stars":
      return who ? `${who} with ${c.min}+ stars` : `${c.min}+ stars across all four parents`;
    case "event":
      return `made during ${content.events.get(c.event)?.name ?? c.event}`;
  }
}

/**
 * Why one condition isn't met by these parents right now, or null if it is. A condition on a named
 * parent is met when any parent of that species meets it.
 */
export function grandConditionProblem(state: GameState, content: ContentIndex, c: GrandCondition, parents: readonly MonsterInstance[], now: number): string | null {
  const named = "parent" in c && c.parent ? parents.filter((m) => m.species === c.parent) : parents;
  const who = "parent" in c && c.parent ? grandSlotName(content, c.parent) : "";
  switch (c.type) {
    case "plus":
      return named.some((m) => m.plus >= c.min) ? null : `${who} must be +${c.min} or higher.`;
    case "mutation":
      return named.some((m) => m.mutation?.catalyst === c.catalyst) ? null : `${who} must be mutated with a ${content.items.get(c.catalyst)?.name ?? c.catalyst}.`;
    case "holding":
      return named.some((m) => m.gear.some((g) => g?.item === c.item)) ? null : `${who} must be holding ${content.items.get(c.item)?.name ?? c.item}.`;
    case "stars": {
      if (c.parent) return named.some((m) => shownStars(m) >= c.min) ? null : `${who} needs ${c.min} stars or more.`;
      const total = parents.reduce((n, m) => n + shownStars(m), 0);
      return total >= c.min ? null : `The four parents need ${c.min} stars between them (they have ${total}).`;
    }
    case "event": {
      const name = content.events.get(c.event)?.name ?? c.event;
      return activeEventIds(state, content, now).includes(c.event) ? null : `This recipe only works during ${name}.`;
    }
  }
}

/** Stars as the game shows them: plain stars plus ascended stars (up to 10). */
function shownStars(m: Pick<MonsterInstance, "stars" | "ascended">): number {
  return (m.stars ?? 0) + (m.ascended ?? 0);
}

function pickParents(state: GameState, uids: readonly string[]): MonsterInstance[] | null {
  const ms = uids.map((uid) => state.roster.find((m) => m.uid === uid));
  return ms.some((m) => !m) ? null : (ms as MonsterInstance[]);
}

/** Why four monsters can't grand-fuse right now, or null if they can. */
export function grandFusionProblem(state: GameState, content: ContentIndex, uids: readonly string[], now: number): string | null {
  if (!grandFusionUnlocked(state)) return "Grand Fusion unlocks when you win the Liberty League Finals.";
  if (uids.length !== 4) return "Pick four monsters.";
  if (new Set(uids).size !== 4) return "Pick four different monsters.";
  const four = pickParents(state, uids);
  if (!four) return "Unknown monster.";
  if (four.some((m) => m.locked)) return "Locked monsters can't be fused.";
  const busy = busyUids(state);
  if (four.some((m) => busy.has(m.uid))) return "Recall monsters from their party or expedition first.";
  const species = four.map((m) => content.species.get(m.species)!);
  if (species.some((sp) => sp.grand)) return "Grand monsters can't be fused again.";
  if (four.some((m) => m.level < GRAND_MIN_LEVEL)) return `All four parents must be level ${GRAND_MIN_LEVEL} or higher.`;
  const recipe = grandRecipeFor(content, species);
  if (!recipe) return "These four don't make anything together.";
  for (const c of recipe.conditions) {
    const problem = grandConditionProblem(state, content, c, four, now);
    if (problem) return problem;
  }
  return null;
}

export interface GrandPreview {
  recipe: GrandRecipe;
  found: boolean;
  /** Each condition, worded, and whether these parents meet it now. */
  conditions: { text: string; met: boolean; problem: string | null }[];
}

/** What the Fusion screen shows for four picks: the recipe they hit and its condition checklist (null when none). */
export function grandPreview(state: GameState, content: ContentIndex, uids: readonly string[], now: number): GrandPreview | null {
  if (uids.length !== 4 || new Set(uids).size !== 4) return null;
  const four = pickParents(state, uids);
  if (!four) return null;
  const recipe = grandRecipeFor(content, four.map((m) => content.species.get(m.species)!));
  if (!recipe) return null;
  return {
    recipe,
    found: state.recipesFound.includes(recipe.id),
    conditions: recipe.conditions.map((c) => {
      const problem = grandConditionProblem(state, content, c, four, now);
      return { text: describeGrandCondition(content, c), met: !problem, problem };
    }),
  };
}

export interface GrandProgress {
  recipe: GrandRecipe;
  found: boolean;
  /** Recipe slots the ranch can fill right now (each by a different monster). */
  owned: number;
  /** Names of the owned slots, once at least GRAND_REVEAL_AT are owned (all four once found). */
  revealed: string[];
}

/** The most recipe slots distinct roster monsters can fill at once, and which slots those are. */
function ownedSlots(content: ContentIndex, r: GrandRecipe, roster: readonly MonsterInstance[]): number[] {
  const species = roster.map((m) => content.species.get(m.species)!).filter((sp) => sp && !sp.grand);
  // Species slots first (exact match), then the family slot from what's left.
  const used = new Set<number>();
  const slots: number[] = [];
  r.parents.forEach((p, i) => {
    if (p.startsWith("family:")) return;
    const k = species.findIndex((sp, j) => !used.has(j) && sp.id === p);
    if (k >= 0) {
      used.add(k);
      slots.push(i);
    }
  });
  r.parents.forEach((p, i) => {
    if (!p.startsWith("family:")) return;
    const k = species.findIndex((sp, j) => !used.has(j) && matches(p, sp));
    if (k >= 0) {
      used.add(k);
      slots.push(i);
    }
  });
  return slots.sort((x, y) => x - y);
}

/** Progress toward every grand recipe: owned parents and the names the Field Guide may show. */
export function grandProgress(state: GameState, content: ContentIndex): GrandProgress[] {
  return content.bundle.grandRecipes.map((recipe) => {
    const found = state.recipesFound.includes(recipe.id);
    const slots = ownedSlots(content, recipe, state.roster);
    const revealed = found ? recipe.parents.map((p) => grandSlotName(content, p)) : slots.length >= GRAND_REVEAL_AT ? slots.map((i) => grandSlotName(content, recipe.parents[i]!)) : [];
    return { recipe, found, owned: slots.length, revealed };
  });
}

/** Stars a grand child keeps: floor(average parent stars / 2). */
export function grandChildStars(ms: readonly Pick<MonsterInstance, "stars">[]): number {
  return Math.floor(ms.reduce((n, m) => n + (m.stars ?? 0), 0) / ms.length / 2);
}

/** Plus a grand child gets: floor(average parent plus) + 2, max 99. */
export function grandChildPlus(ms: readonly Pick<MonsterInstance, "plus">[]): number {
  return Math.min(MAX_PLUS, Math.floor(ms.reduce((n, m) => n + m.plus, 0) / ms.length) + GRAND_PLUS_GAIN);
}

/** Fuses four monsters by a grand recipe. All four are consumed; their gear returns to the bag. */
export function grandFuse(
  state: GameState,
  content: ContentIndex,
  uids: readonly string[],
  now: number,
  opts: { pickedSkills?: string[] } = {},
): { state: GameState; child: MonsterInstance; recipe: string; firstTime: boolean } {
  const problem = grandFusionProblem(state, content, uids, now);
  if (problem) throw new Error(problem);
  const s = structuredClone(state);
  const parents = uids.map((uid) => findMonster(s, uid));
  const recipe = grandRecipeFor(content, parents.map((m) => content.species.get(m.species)!))!;
  const childSpecies = recipe.child;
  const picking = skillInheritanceUnlocked(s);
  if (opts.pickedSkills && !picking) throw new Error("Choosing inherited skills unlocks with the Bayou Bash.");
  const inheritable = tripleInheritableSkills(content, parents, childSpecies);
  const slots = tripleInheritSlots(parents, plusLevelsUnlocked(s));
  if (opts.pickedSkills) {
    if (new Set(opts.pickedSkills).size !== opts.pickedSkills.length) throw new Error("Pick each skill once.");
    if (opts.pickedSkills.length > slots) throw new Error(`These four can pass down ${slots} skills.`);
    if (opts.pickedSkills.some((sk) => !inheritable.includes(sk))) throw new Error("The child can only inherit its parents' skills.");
  }

  const rng = new Rng(s.rng);
  const child = createMonster(s, content, childSpecies, 1, rng, now);
  child.origin = "fused";
  child.plus = grandChildPlus(parents);
  child.stars = grandChildStars(parents);
  child.potentials = Object.fromEntries(
    STAT_KEYS.map((k) => {
      const [hi, mid] = parents.map((p) => p.potentials[k]).sort((x, y) => y - x);
      return [k, Math.min(31, Math.round((hi! * 2 + mid!) / 3) + rng.int(0, 3))];
    }),
  ) as Record<StatKey, number>;
  if (picking) {
    for (const sk of opts.pickedSkills ?? autoPickSkills(content, inheritable, slots)) if (!child.skills.includes(sk)) child.skills.push(sk);
  } else {
    const pool = inheritable.filter((sk) => !child.skills.includes(sk));
    for (let i = 0; i < INHERITED_SKILLS && pool.length; i++) child.skills.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]!);
  }
  if (traitGridUnlocked(s)) {
    const traitPool = [...new Set(gridTraits(parents.flatMap((p) => p.traits)))].filter((t) => !child.traits.includes(t));
    const room = grid4x4Unlocked(s) ? INHERITED_TRAITS_4X4 : INHERITED_TRAITS;
    for (let i = 0; i < room && traitPool.length && child.traits.includes(null); i++) {
      placeTrait(child.traits, traitPool.splice(rng.int(0, traitPool.length - 1), 1)[0]!);
    }
  }
  const firstTime = !s.recipesFound.includes(recipe.id);
  if (firstTime) s.recipesFound.push(recipe.id);
  for (const p of parents) stowGear(s, p);
  const gone = new Set(parents.map((p) => p.uid));
  s.roster = s.roster.filter((m) => !gone.has(m.uid));
  s.roster.push(child);
  if (!s.discovered.includes(childSpecies)) s.discovered.push(childSpecies);
  s.rng = rng.state();
  const sp = content.species.get(childSpecies)!;
  questEvent(s, content, { type: "fuse", family: sp.family, rank: sp.rank });
  addFeed(
    s,
    now,
    `${parents.map((p) => displayName(content, p)).join(", ")} fused into ${displayName(content, child)} +${child.plus}!${firstTime ? ` New grand recipe: ${recipe.name}!` : ""}`,
  );
  return { state: s, child, recipe: recipe.id, firstTime };
}
