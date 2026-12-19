import { chartKey, type ContentIndex } from "./data/load";
import { RANKS, STAT_KEYS, type SpecialRecipe, type Species, type StatKey, type TripleRecipe } from "./data/schema";
import { Rng } from "./rng";
import { stowGear } from "./gear";
import { addFeed, addItem, createMonster, displayName, findMonster, type GameState, type MonsterInstance } from "./state";
import { busyUids } from "./world";
import { questEvent } from "./quests";
import { grid4x4Unlocked, gridTraits, placeTrait, traitGridUnlocked } from "./traitgrid";
import { catalystProblem, rollMutation } from "./mutation";

export const FUSION_UNLOCK = "fusion-same-family";
export const FUSION_MIN_LEVEL = 10;
/** Parent skills a child inherits at random before skill inheritance unlocks. */
export const INHERITED_SKILLS = 2;
export const SKILL_INHERITANCE_UNLOCK = "skill-inheritance";
export const MAX_PICKED_SKILLS = 6;
/** Fusion layer 4 (Gold Rush Open tier 1): duplicate fusion and more inherited skills. */
export const PLUS_UNLOCK = "plus-levels";
export const MAX_PLUS = 99;
/** With plus levels, the inherited skill cap rises to this. */
export const MAX_PICKED_SKILLS_PLUS = 8;
/** With plus levels, one more inherited skill slot per this many plus (the higher parent's). */
export const PLUS_PER_SLOT = 4;
/** Plus gained by a duplicate fusion (two of the same species, plus levels unlocked). */
export const DUPLICATE_PLUS_GAIN = 2;

/** Fusion layer 5 (Big Apple Invitational tier 1): special recipes override the chart (family-parent ones add a choice). */
export const SPECIAL_RECIPES_UNLOCK = "special-recipes";

export function specialRecipesUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(SPECIAL_RECIPES_UNLOCK);
}

export function skillInheritanceUnlocked(state: GameState) {
  return state.unlocks.includes(SKILL_INHERITANCE_UNLOCK);
}

export function plusLevelsUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(PLUS_UNLOCK);
}

/**
 * With skill inheritance: how many parent skills the player may carry over.
 * 2 + floor(average parent plus / 2), max 6. With plus levels: +1 per 4 plus on the higher
 * parent, max 8.
 */
export function inheritSlots(a: Pick<MonsterInstance, "plus">, b: Pick<MonsterInstance, "plus">, plusLevels = false): number {
  const base = INHERITED_SKILLS + Math.floor((a.plus + b.plus) / 2 / 2);
  if (!plusLevels) return Math.min(MAX_PICKED_SKILLS, base);
  return Math.min(MAX_PICKED_SKILLS_PLUS, base + Math.floor(Math.max(a.plus, b.plus) / PLUS_PER_SLOT));
}

/** True when two monsters are the same species and plus levels are unlocked: a duplicate fusion. */
export function isDuplicateFusion(unlocks: readonly string[], a: Pick<MonsterInstance, "species">, b: Pick<MonsterInstance, "species">): boolean {
  return a.species === b.species && unlocks.includes(PLUS_UNLOCK);
}

/**
 * The child's plus level. A duplicate fusion that keeps the species: max(parent plus) + 2.
 * Any other fusion: floor(average parent plus) + 1. Capped at 99.
 */
export function childPlus(unlocks: readonly string[], a: Pick<MonsterInstance, "species" | "plus">, b: Pick<MonsterInstance, "species" | "plus">, childSpecies: string): number {
  const dup = isDuplicateFusion(unlocks, a, b) && childSpecies === a.species;
  return Math.min(MAX_PLUS, dup ? Math.max(a.plus, b.plus) + DUPLICATE_PLUS_GAIN : Math.floor((a.plus + b.plus) / 2) + 1);
}

/** Stars a fused child keeps: floor(average parent stars / 2). */
export function childStars(a: Pick<MonsterInstance, "stars">, b: Pick<MonsterInstance, "stars">): number {
  return Math.floor(((a.stars ?? 0) + (b.stars ?? 0)) / 2 / 2);
}

/** Parent skills a child of this species would not already know at level 1, in parent order. */
export function inheritableSkills(content: ContentIndex, a: MonsterInstance, b: MonsterInstance, childSpecies: string): string[] {
  const sp = content.species.get(childSpecies);
  const own = new Set(sp ? sp.learnset.filter((l) => l.level <= 1).map((l) => l.skill) : []);
  return [...new Set([...a.skills, ...b.skills])].filter((sk) => !own.has(sk));
}

/**
 * The pick the pacing bot (and the UI's "suggest" button) makes: the strongest damaging skills,
 * plus one heal or buff if there is one, up to `slots`.
 */
export function autoPickSkills(content: ContentIndex, skills: string[], slots: number): string[] {
  const defs = skills.map((id) => content.skills.get(id)!).filter((x) => x);
  const damaging = defs
    .filter((d) => d.kind === "attack" || d.kind === "magic")
    .sort((x, y) => y.power * (y.target === "all-enemies" ? 1.5 : 1) - x.power * (x.target === "all-enemies" ? 1.5 : 1) || x.id.localeCompare(y.id));
  const support = defs.filter((d) => d.kind === "heal" || d.kind === "buff").sort((x, y) => y.power - x.power || x.id.localeCompare(y.id))[0];
  const out: string[] = [];
  const room = support && slots > 1 ? slots - 1 : slots;
  for (const d of damaging.slice(0, room)) out.push(d.id);
  if (support) out.push(support.id);
  // Fill any space left with whatever remains.
  for (const d of defs) if (out.length < slots && !out.includes(d.id)) out.push(d.id);
  return out.slice(0, slots);
}

export function fusionUnlocked(state: GameState) {
  return state.unlocks.includes(FUSION_UNLOCK);
}

export const CROSS_FUSION_UNLOCK = "fusion-cross-family";

export function crossFusionUnlocked(state: GameState) {
  return state.unlocks.includes(CROSS_FUSION_UNLOCK);
}

/** Why two monsters can't be fused, or null if they can. */
export function fusionProblem(state: GameState, content: ContentIndex, a: MonsterInstance, b: MonsterInstance): string | null {
  if (!fusionUnlocked(state)) return "Fusion unlocks after the Backyard Brawl.";
  if (a.uid === b.uid) return "Pick two different monsters.";
  if (a.locked || b.locked) return "Locked monsters can't be fused.";
  const busy = busyUids(state);
  if (busy.has(a.uid) || busy.has(b.uid)) return "Recall monsters from their party or expedition first.";
  if (content.species.get(a.species)?.legendary || content.species.get(b.species)?.legendary) return "Legendaries can't be fused.";
  if (content.species.get(a.species)?.mythic || content.species.get(b.species)?.mythic) return "Mythics can't be fused.";
  if (a.level < FUSION_MIN_LEVEL || b.level < FUSION_MIN_LEVEL) return `Both parents must be level ${FUSION_MIN_LEVEL} or higher.`;
  const fa = content.species.get(a.species)!.family;
  const fb = content.species.get(b.species)!.family;
  if (fa !== fb && !crossFusionUnlocked(state)) return "Cross-family fusion unlocks with the Route 66 Rally. Pick two monsters from the same family.";
  return null;
}

/** The family a pair's child comes from: the shared family, or the fusion chart's answer. */
export function childFamily(content: ContentIndex, familyA: string, familyB: string): string | undefined {
  return familyA === familyB ? familyA : content.fusionChart.get(chartKey(familyA, familyB));
}

/**
 * A species with its own unlock key (like the League 4 swamp critters joining an older family)
 * can't be a fusion child until that key is owned. Family locks need no check here: a locked
 * family's monsters can't be owned, so they can't be parents.
 */
export function speciesAvailable(sp: Species, unlocks: readonly string[]): boolean {
  // Seasonal event species only come from their event (spawns, eggs, re-summon), never from fusion.
  if (sp.event) return false;
  // Legendaries only come from their dens (or a triple fusion); mythics only from a triple fusion.
  if (sp.legendary || sp.mythic) return false;
  // Cup prizes only come from winning their weekly cup.
  if (sp.cupPrize) return false;
  // Recipe-only species only come from the special recipe that names them (see recipeChildAvailable).
  if (sp.recipeOnly) return false;
  return !sp.unlock || unlocks.includes(sp.unlock);
}

/** Like speciesAvailable, but for a special recipe's child: recipe-only species are allowed. */
export function recipeChildAvailable(sp: Species, unlocks: readonly string[]): boolean {
  if (!sp.recipeOnly) return speciesAvailable(sp, unlocks);
  return !sp.unlock || unlocks.includes(sp.unlock);
}

/**
 * A recipe chain step only hits once both parents' own unlocks are owned: their family's unlock
 * key and any per-species unlock. (A save can't normally own a locked monster; this keeps the
 * chains from firing early for one carried over by a content change.)
 */
function chainParentsUnlocked(content: ContentIndex, r: SpecialRecipe, unlocks: readonly string[]): boolean {
  if (!r.chain) return true;
  return r.parents.every((p) => {
    if (p.startsWith("family:")) return true;
    const sp = content.species.get(p);
    const famUnlock = sp && content.families.get(sp.family)?.unlock;
    return !!sp && (!famUnlock || unlocks.includes(famUnlock)) && (!sp.unlock || unlocks.includes(sp.unlock));
  });
}

const matchesParent = (pattern: string, sp: Species) =>
  pattern.startsWith("family:") ? sp.family === pattern.slice("family:".length) : pattern === sp.id;

/**
 * The special recipe two species hit, if special recipes are unlocked: order doesn't matter, and
 * a recipe naming both species beats one with a family parent. Never for two of the same species
 * (that's a duplicate fusion), and never for a child that isn't available yet.
 */
function isFamilyRecipe(r: SpecialRecipe) {
  return r.parents.some((x) => x.startsWith("family:"));
}

export function specialRecipeFor(content: ContentIndex, sa: Species, sb: Species, unlocks: readonly string[] = []): SpecialRecipe | undefined {
  if (!unlocks.includes(SPECIAL_RECIPES_UNLOCK) || sa.id === sb.id) return undefined;
  let familyHit: SpecialRecipe | undefined;
  for (const r of content.bundle.specialRecipes) {
    const [p, q] = r.parents;
    const hit = (matchesParent(p, sa) && matchesParent(q, sb)) || (matchesParent(p, sb) && matchesParent(q, sa));
    if (!hit || !recipeChildAvailable(content.species.get(r.child)!, unlocks) || !chainParentsUnlocked(content, r, unlocks)) continue;
    if (!r.parents.some((x) => x.startsWith("family:"))) return r;
    familyHit ??= r;
  }
  return familyHit;
}

/** What the Fusion screen shows for a pair that hits a special recipe: the recipe and whether it's been found. */
export function specialRecipePreview(state: GameState, content: ContentIndex, a: MonsterInstance, b: MonsterInstance): { recipe: SpecialRecipe; found: boolean } | null {
  const recipe = specialRecipeFor(content, content.species.get(a.species)!, content.species.get(b.species)!, state.unlocks);
  return recipe ? { recipe, found: state.recipesFound.includes(recipe.id) } : null;
}

/**
 * Possible children of two species, best match first:
 * 0. With special recipes unlocked, a special recipe naming both species overrides everything;
 *    one with a family parent puts its child first but keeps the normal choices.
 * 1. A named recipe for these exact two species wins outright.
 * 2. Same family: every species of that family one rank above the higher parent (or the top rank).
 * 3. Cross family: the fusion chart picks the family; the child is one rank above the higher
 *    parent, capped at the highest rank in that family (if that exact rank is missing, the
 *    nearest rank below it).
 * Recipes written with "family:" parents add their child as an extra choice on top of 2 or 3.
 */
export function candidatesForSpecies(content: ContentIndex, sa: Species, sb: Species, unlocks: readonly string[] = []): Species[] {
  const special = specialRecipeFor(content, sa, sb, unlocks);
  // A recipe naming both species overrides the chart, unless its child would rank below a parent:
  // then it's offered first but the normal results stay, so a recipe never forces a downgrade.
  const childRank = special ? RANKS.indexOf(content.species.get(special.child)!.rank) : -1;
  const downgrade = childRank < Math.max(RANKS.indexOf(sa.rank), RANKS.indexOf(sb.rank));
  if (special && !isFamilyRecipe(special) && !downgrade) return [content.species.get(special.child)!];
  let list = baseCandidates(content, sa, sb, unlocks);
  if (special) list = [content.species.get(special.child)!, ...list.filter((c) => c.id !== special.child)];
  // Duplicate fusion (plus levels): the same species is offered first; rank-up children stay possible.
  if (sa.id === sb.id && unlocks.includes(PLUS_UNLOCK)) return [sa, ...list.filter((c) => c.id !== sa.id)];
  return list;
}

function baseCandidates(content: ContentIndex, sa: Species, sb: Species, unlocks: readonly string[]): Species[] {
  const exact = content.bundle.recipes.find(
    (r) =>
      r.parents.length === 2 &&
      ((r.parents[0] === sa.id && r.parents[1] === sb.id) || (r.parents[0] === sb.id && r.parents[1] === sa.id)) &&
      speciesAvailable(content.species.get(r.child)!, unlocks),
  );
  if (exact) return [content.species.get(exact.child)!];

  const out: Species[] = [];
  const family = childFamily(content, sa.family, sb.family);
  if (family) {
    const members = content.bundle.species.filter((s) => s.family === family && speciesAvailable(s, unlocks));
    const parentRank = Math.max(RANKS.indexOf(sa.rank), RANKS.indexOf(sb.rank));
    const familyRanks = [...new Set(members.map((s) => RANKS.indexOf(s.rank)))].sort((x, y) => x - y);
    let target: number;
    if (sa.family === sb.family) {
      target = familyRanks.find((r) => r > parentRank) ?? familyRanks[familyRanks.length - 1]!;
    } else {
      const wanted = Math.min(parentRank + 1, familyRanks[familyRanks.length - 1]!);
      target = [...familyRanks].reverse().find((r) => r <= wanted) ?? familyRanks[0]!;
    }
    out.push(...members.filter((s) => RANKS.indexOf(s.rank) === target));
  }
  for (const r of content.bundle.recipes) {
    if (r.parents.length !== 2 || !r.parents.some((p) => p.startsWith("family:"))) continue;
    const [p, q] = r.parents as [string, string];
    const hit = (matchesParent(p, sa) && matchesParent(q, sb)) || (matchesParent(p, sb) && matchesParent(q, sa));
    const child = content.species.get(r.child)!;
    if (hit && !out.includes(child) && speciesAvailable(child, unlocks)) out.push(child);
  }
  return out;
}

/** Possible children of two owned monsters (see candidatesForSpecies). */
export function fusionCandidates(content: ContentIndex, a: MonsterInstance, b: MonsterInstance, unlocks: readonly string[] = []): Species[] {
  return candidatesForSpecies(content, content.species.get(a.species)!, content.species.get(b.species)!, unlocks);
}

export interface FinderPair {
  a: string;
  b: string;
  /** Why this pair can't fuse right now (level, party, lock...), or null if it can. */
  problem: string | null;
}

/**
 * Fusion finder: every pair of owned monsters that can make `target`. Only works for species
 * already in the Field Guide. Pairs that could fuse right now come first, then by total level.
 */
export function fusionFinder(state: GameState, content: ContentIndex, target: string, limit = 40): FinderPair[] {
  if (!state.discovered.includes(target) || content.species.get(target)?.legendary || content.species.get(target)?.mythic) return [];
  const cache = new Map<string, boolean>();
  const makes = (x: string, y: string) => {
    const key = x < y ? `${x}|${y}` : `${y}|${x}`;
    let hit = cache.get(key);
    if (hit === undefined) {
      const sx = content.species.get(x)!;
      const sy = content.species.get(y)!;
      // A special recipe stays secret until it's been fused once.
      const special = specialRecipeFor(content, sx, sy, state.unlocks);
      const secret = special && !state.recipesFound.includes(special.id);
      if (secret && (special.child === target || !isFamilyRecipe(special))) hit = false;
      else hit = candidatesForSpecies(content, sx, sy, state.unlocks).some((c) => c.id === target);
      cache.set(key, hit);
    }
    return hit;
  };
  const out: (FinderPair & { levels: number })[] = [];
  const roster = state.roster;
  for (let i = 0; i < roster.length; i++) {
    for (let j = i + 1; j < roster.length; j++) {
      const a = roster[i]!;
      const b = roster[j]!;
      if (!makes(a.species, b.species)) continue;
      out.push({ a: a.uid, b: b.uid, problem: fusionProblem(state, content, a, b), levels: a.level + b.level });
    }
  }
  out.sort((x, y) => Number(x.problem !== null) - Number(y.problem !== null) || y.levels - x.levels);
  return out.slice(0, limit).map(({ a, b, problem }) => ({ a, b, problem }));
}

/** Traits a fused child picks up from its parents, on top of its own innate traits. */
export const INHERITED_TRAITS = 4;
/** With the 4x4 trait grid, a fused child picks up this many instead. */
export const INHERITED_TRAITS_4X4 = 6;

/**
 * Fuses two monsters into a chosen candidate. Parents are consumed; gear returns to the bag.
 * With skill inheritance unlocked, `pickedSkills` chooses which parent skills carry over (up to
 * inheritSlots); left out, the bot's pick is used. Before the unlock, two are chosen at random
 * and passing a pick is an error. With mutation fusion unlocked, `catalyst` adds one catalyst item
 * (used up) and the child is mutated (see mutation.ts).
 */
export function fuse(
  state: GameState,
  content: ContentIndex,
  uidA: string,
  uidB: string,
  childSpecies: string,
  now: number,
  pickedSkills?: string[],
  catalyst?: string | null,
): { state: GameState; child: MonsterInstance; recipe?: string } {
  const s = structuredClone(state);
  const a = findMonster(s, uidA);
  const b = findMonster(s, uidB);
  const problem = fusionProblem(s, content, a, b);
  if (problem) throw new Error(problem);
  const catalystIssue = catalyst ? catalystProblem(s, content, catalyst) : null;
  if (catalystIssue) throw new Error(catalystIssue);
  if (!fusionCandidates(content, a, b, s.unlocks).some((c) => c.id === childSpecies)) throw new Error("That child isn't possible from these parents.");
  const picking = skillInheritanceUnlocked(s);
  if (pickedSkills && !picking) throw new Error("Choosing inherited skills unlocks with the Bayou Bash.");
  const inheritable = inheritableSkills(content, a, b, childSpecies);
  const slots = inheritSlots(a, b, plusLevelsUnlocked(s));
  if (pickedSkills) {
    if (new Set(pickedSkills).size !== pickedSkills.length) throw new Error("Pick each skill once.");
    if (pickedSkills.length > slots) throw new Error(`This pair can pass down ${slots} skills.`);
    if (pickedSkills.some((sk) => !inheritable.includes(sk))) throw new Error("The child can only inherit its parents' skills.");
  }

  const rng = new Rng(s.rng);
  const child = createMonster(s, content, childSpecies, 1, rng, now);
  child.origin = "fused";
  child.plus = childPlus(s.unlocks, a, b, childSpecies);
  child.stars = childStars(a, b);
  // Potentials lean toward the better parent, with a small random boost.
  child.potentials = Object.fromEntries(
    STAT_KEYS.map((k) => [k, Math.min(31, Math.round((Math.max(a.potentials[k], b.potentials[k]) * 2 + Math.min(a.potentials[k], b.potentials[k])) / 3) + rng.int(0, 3))]),
  ) as Record<StatKey, number>;
  if (picking) {
    // Skill inheritance: the player's pick (or the bot's) carries over.
    for (const sk of pickedSkills ?? autoPickSkills(content, inheritable, slots)) if (!child.skills.includes(sk)) child.skills.push(sk);
  } else {
    // Inherit a couple of parent skills the child wouldn't know yet, at random.
    const pool = inheritable.filter((sk) => !child.skills.includes(sk));
    for (let i = 0; i < INHERITED_SKILLS && pool.length; i++) {
      child.skills.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]!);
    }
  }
  // Traits: once the trait grid is unlocked, the child keeps its innate traits and picks up to
  // INHERITED_TRAITS of its parents' traits at random to fill empty grid slots.
  if (traitGridUnlocked(s)) {
    const traitPool = [...new Set(gridTraits([...a.traits, ...b.traits]))].filter((t) => !child.traits.includes(t));
    const room = grid4x4Unlocked(s) ? INHERITED_TRAITS_4X4 : INHERITED_TRAITS;
    for (let i = 0; i < room && traitPool.length && child.traits.includes(null); i++) {
      placeTrait(child.traits, traitPool.splice(rng.int(0, traitPool.length - 1), 1)[0]!);
    }
  }
  // A catalyst mutates the child (rolled after everything else, so fusions without one roll as before).
  if (catalyst) {
    addItem(s, catalyst, -1);
    child.mutation = rollMutation(content, catalyst, childSpecies, rng);
  }
  // A special recipe is found the first time it's fused.
  const special = specialRecipeFor(content, content.species.get(a.species)!, content.species.get(b.species)!, s.unlocks);
  const found = special && special.child === childSpecies && !s.recipesFound.includes(special.id) ? special.id : undefined;
  if (found) s.recipesFound.push(found);
  for (const p of [a, b]) stowGear(s, p);
  s.roster = s.roster.filter((m) => m.uid !== a.uid && m.uid !== b.uid);
  s.roster.push(child);
  if (!s.discovered.includes(childSpecies)) s.discovered.push(childSpecies);
  s.rng = rng.state();
  questEvent(s, content, { type: "fuse", family: content.species.get(childSpecies)!.family, rank: content.species.get(childSpecies)!.rank });
  addFeed(
    s,
    now,
    `${displayName(content, a)} and ${displayName(content, b)} fused into ${displayName(content, child)} +${child.plus}!${child.mutation ? " It came out mutated!" : ""}${found ? " New special recipe for the Field Guide!" : ""}`,
  );
  return { state: s, child, recipe: found };
}

/**
 * Triple fusion (fusion layer 7, Space Coast Grand Prix tier 2). Three particular parents, in any
 * order, fuse into a rank S legendary or a rank X mythic named by a triple recipe
 * (triple-recipes.json); one recipe slot may take any monster of a family. Legendaries may be
 * parents; mythics may not. A recipe stays secret (the Fusion screen shows ??? and the Field
 * Guide a hint) until it has been made once.
 *
 * The child starts at level 1 like any fusion child, with:
 * - plus: floor(average parent plus) + 1 (max 99);
 * - stars: floor(average parent stars / 2);
 * - potentials leaning toward the best of the three;
 * - skills: the player's pick (or the bot's) from all three parents' skills, with as many slots
 *   as the two parents with the most plus would give a normal fusion;
 * - traits: the three parents' grid traits are merged into one pool, and the child picks up as
 *   many as a normal fusion child would (4, or 6 with the 4x4 grid), at random.
 * A catalyst may go in too (mutation fusion), exactly as with a normal fusion.
 */
export const TRIPLE_FUSION_UNLOCK = "triple-fusion";
/** Every triple fusion parent must be at least this level. */
export const TRIPLE_MIN_LEVEL = 50;

export function tripleFusionUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(TRIPLE_FUSION_UNLOCK);
}

const PERMUTATIONS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] as const;

/** True when three species fill a recipe's three slots in some order. */
function fillsTriple(r: TripleRecipe, trio: readonly Species[]): boolean {
  return PERMUTATIONS.some((p) => r.parents.every((pattern, i) => matchesParent(pattern, trio[p[i]!]!)));
}

/** The triple recipe three species make, in any order: an all-species recipe beats one with a family slot. */
export function tripleRecipeFor(content: ContentIndex, trio: readonly Species[]): TripleRecipe | undefined {
  if (trio.length !== 3) return undefined;
  let familyHit: TripleRecipe | undefined;
  for (const r of content.bundle.tripleRecipes) {
    if (!fillsTriple(r, trio)) continue;
    if (!r.parents.some((x) => x.startsWith("family:"))) return r;
    familyHit ??= r;
  }
  return familyHit;
}

/** Why three monsters can't triple-fuse, or null if they can. */
export function tripleFusionProblem(state: GameState, content: ContentIndex, uids: readonly string[]): string | null {
  if (!tripleFusionUnlocked(state)) return "Triple fusion unlocks with the Space Coast Grand Prix: Rocket Motel Semifinal.";
  if (uids.length !== 3) return "Pick three monsters.";
  if (new Set(uids).size !== 3) return "Pick three different monsters.";
  const ms = uids.map((uid) => state.roster.find((m) => m.uid === uid));
  if (ms.some((m) => !m)) return "Unknown monster.";
  const trio = ms as MonsterInstance[];
  if (trio.some((m) => m.locked)) return "Locked monsters can't be fused.";
  const busy = busyUids(state);
  if (trio.some((m) => busy.has(m.uid))) return "Recall monsters from their party or expedition first.";
  if (trio.some((m) => content.species.get(m.species)?.mythic)) return "Mythics can't be fused.";
  if (trio.some((m) => m.level < TRIPLE_MIN_LEVEL)) return `All three parents must be level ${TRIPLE_MIN_LEVEL} or higher.`;
  if (!tripleRecipeFor(content, trio.map((m) => content.species.get(m.species)!))) return "These three don't make anything together.";
  return null;
}

/** What the Fusion screen shows for a trio: the recipe it hits and whether it's been found (null when none). */
export function triplePreview(state: GameState, content: ContentIndex, uids: readonly string[]): { recipe: TripleRecipe; found: boolean } | null {
  const ms = uids.map((uid) => state.roster.find((m) => m.uid === uid));
  if (ms.length !== 3 || ms.some((m) => !m) || new Set(uids).size !== 3) return null;
  const recipe = tripleRecipeFor(content, (ms as MonsterInstance[]).map((m) => content.species.get(m.species)!));
  return recipe ? { recipe, found: state.recipesFound.includes(recipe.id) } : null;
}

/** Stars a triple fusion child keeps: floor(average parent stars / 2). */
export function tripleChildStars(ms: readonly Pick<MonsterInstance, "stars">[]): number {
  return Math.floor(ms.reduce((n, m) => n + (m.stars ?? 0), 0) / ms.length / 2);
}

/** Plus a triple fusion child gets: floor(average parent plus) + 1, max 99. */
export function tripleChildPlus(ms: readonly Pick<MonsterInstance, "plus">[]): number {
  return Math.min(MAX_PLUS, Math.floor(ms.reduce((n, m) => n + m.plus, 0) / ms.length) + 1);
}

/** Skill slots for a triple fusion: what the two parents with the most plus would carry. */
export function tripleInheritSlots(ms: readonly Pick<MonsterInstance, "plus">[], plusLevels = false): number {
  const [x, y] = [...ms].sort((p, q) => q.plus - p.plus);
  return inheritSlots(x!, y!, plusLevels);
}

/** Parent skills a triple child wouldn't already know at level 1, in parent order. */
export function tripleInheritableSkills(content: ContentIndex, ms: readonly MonsterInstance[], childSpecies: string): string[] {
  const sp = content.species.get(childSpecies);
  const own = new Set(sp ? sp.learnset.filter((l) => l.level <= 1).map((l) => l.skill) : []);
  return [...new Set(ms.flatMap((m) => m.skills))].filter((sk) => !own.has(sk));
}

/** Fuses three monsters by a triple recipe. Parents are consumed; their gear returns to the bag. */
export function tripleFuse(
  state: GameState,
  content: ContentIndex,
  uids: readonly string[],
  now: number,
  opts: { pickedSkills?: string[]; catalyst?: string | null } = {},
): { state: GameState; child: MonsterInstance; recipe: string; firstTime: boolean } {
  const problem = tripleFusionProblem(state, content, uids);
  if (problem) throw new Error(problem);
  const s = structuredClone(state);
  const catalyst = opts.catalyst ?? null;
  const catalystIssue = catalyst ? catalystProblem(s, content, catalyst) : null;
  if (catalystIssue) throw new Error(catalystIssue);
  const parents = uids.map((uid) => findMonster(s, uid));
  const recipe = tripleRecipeFor(content, parents.map((m) => content.species.get(m.species)!))!;
  const childSpecies = recipe.child;
  const picking = skillInheritanceUnlocked(s);
  if (opts.pickedSkills && !picking) throw new Error("Choosing inherited skills unlocks with the Bayou Bash.");
  const inheritable = tripleInheritableSkills(content, parents, childSpecies);
  const slots = tripleInheritSlots(parents, plusLevelsUnlocked(s));
  if (opts.pickedSkills) {
    if (new Set(opts.pickedSkills).size !== opts.pickedSkills.length) throw new Error("Pick each skill once.");
    if (opts.pickedSkills.length > slots) throw new Error(`These three can pass down ${slots} skills.`);
    if (opts.pickedSkills.some((sk) => !inheritable.includes(sk))) throw new Error("The child can only inherit its parents' skills.");
  }

  const rng = new Rng(s.rng);
  const child = createMonster(s, content, childSpecies, 1, rng, now);
  child.origin = "fused";
  child.plus = tripleChildPlus(parents);
  child.stars = tripleChildStars(parents);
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
  if (catalyst) {
    addItem(s, catalyst, -1);
    child.mutation = rollMutation(content, catalyst, childSpecies, rng);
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
    `${parents.map((p) => displayName(content, p)).join(", ")} fused into ${displayName(content, child)} +${child.plus}!${child.mutation ? " It came out mutated!" : ""}${firstTime ? ` New triple recipe: ${recipe.name}!` : ""}`,
  );
  return { state: s, child, recipe: recipe.id, firstTime };
}
