import { chartKey, type ContentIndex } from "./data/load";
import { RANKS, STAT_KEYS, type Species, type StatKey } from "./data/schema";
import { Rng } from "./rng";
import { addFeed, addItem, createMonster, displayName, findMonster, type GameState, type MonsterInstance } from "./state";
import { busyUids } from "./world";
import { gridTraits, placeTrait, traitGridUnlocked } from "./traitgrid";

export const FUSION_UNLOCK = "fusion-same-family";
export const FUSION_MIN_LEVEL = 10;
const INHERITED_SKILLS = 2;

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
  if (busy.has(a.uid) || busy.has(b.uid)) return "Recall monsters from their party first.";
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

const matchesParent = (pattern: string, sp: Species) =>
  pattern.startsWith("family:") ? sp.family === pattern.slice("family:".length) : pattern === sp.id;

/**
 * Possible children of two species, best match first:
 * 1. A named recipe for these exact two species wins outright.
 * 2. Same family: every species of that family one rank above the higher parent (or the top rank).
 * 3. Cross family: the fusion chart picks the family; the child is one rank above the higher
 *    parent, capped at the highest rank in that family (if that exact rank is missing, the
 *    nearest rank below it).
 * Recipes written with "family:" parents add their child as an extra choice on top of 2 or 3.
 */
export function candidatesForSpecies(content: ContentIndex, sa: Species, sb: Species): Species[] {
  const exact = content.bundle.recipes.find(
    (r) => r.parents.length === 2 && ((r.parents[0] === sa.id && r.parents[1] === sb.id) || (r.parents[0] === sb.id && r.parents[1] === sa.id)),
  );
  if (exact) return [content.species.get(exact.child)!];

  const out: Species[] = [];
  const family = childFamily(content, sa.family, sb.family);
  if (family) {
    const members = content.bundle.species.filter((s) => s.family === family);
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
    if (hit && !out.includes(child)) out.push(child);
  }
  return out;
}

/** Possible children of two owned monsters (see candidatesForSpecies). */
export function fusionCandidates(content: ContentIndex, a: MonsterInstance, b: MonsterInstance): Species[] {
  return candidatesForSpecies(content, content.species.get(a.species)!, content.species.get(b.species)!);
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
  if (!state.discovered.includes(target)) return [];
  const cache = new Map<string, boolean>();
  const makes = (x: string, y: string) => {
    const key = x < y ? `${x}|${y}` : `${y}|${x}`;
    let hit = cache.get(key);
    if (hit === undefined) {
      hit = candidatesForSpecies(content, content.species.get(x)!, content.species.get(y)!).some((c) => c.id === target);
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

/** Fuses two monsters into a chosen candidate. Parents are consumed; gear returns to the bag. */
export function fuse(state: GameState, content: ContentIndex, uidA: string, uidB: string, childSpecies: string, now: number): { state: GameState; child: MonsterInstance } {
  const s = structuredClone(state);
  const a = findMonster(s, uidA);
  const b = findMonster(s, uidB);
  const problem = fusionProblem(s, content, a, b);
  if (problem) throw new Error(problem);
  if (!fusionCandidates(content, a, b).some((c) => c.id === childSpecies)) throw new Error("That child isn't possible from these parents.");

  const rng = new Rng(s.rng);
  const child = createMonster(s, content, childSpecies, 1, rng, now);
  child.plus = Math.floor((a.plus + b.plus) / 2) + 1;
  // Potentials lean toward the better parent, with a small random boost.
  child.potentials = Object.fromEntries(
    STAT_KEYS.map((k) => [k, Math.min(31, Math.round((Math.max(a.potentials[k], b.potentials[k]) * 2 + Math.min(a.potentials[k], b.potentials[k])) / 3) + rng.int(0, 3))]),
  ) as Record<StatKey, number>;
  // Inherit a couple of parent skills the child wouldn't know yet.
  const inheritable = [...new Set([...a.skills, ...b.skills])].filter((sk) => !child.skills.includes(sk));
  for (let i = 0; i < INHERITED_SKILLS && inheritable.length; i++) {
    child.skills.push(inheritable.splice(rng.int(0, inheritable.length - 1), 1)[0]!);
  }
  // Traits: once the trait grid is unlocked, the child keeps its innate traits and picks up to
  // INHERITED_TRAITS of its parents' traits at random to fill empty grid slots.
  if (traitGridUnlocked(s)) {
    const traitPool = [...new Set(gridTraits([...a.traits, ...b.traits]))].filter((t) => !child.traits.includes(t));
    for (let i = 0; i < INHERITED_TRAITS && traitPool.length && child.traits.includes(null); i++) {
      placeTrait(child.traits, traitPool.splice(rng.int(0, traitPool.length - 1), 1)[0]!);
    }
  }
  for (const p of [a, b]) if (p.gear) addItem(s, p.gear);
  s.roster = s.roster.filter((m) => m.uid !== a.uid && m.uid !== b.uid);
  s.roster.push(child);
  if (!s.discovered.includes(childSpecies)) s.discovered.push(childSpecies);
  s.rng = rng.state();
  addFeed(s, now, `${displayName(content, a)} and ${displayName(content, b)} fused into ${displayName(content, child)} +${child.plus}!`);
  return { state: s, child };
}
