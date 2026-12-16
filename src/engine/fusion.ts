import type { ContentIndex } from "./data/load";
import { RANKS, STAT_KEYS, type Species, type StatKey } from "./data/schema";
import { Rng } from "./rng";
import { addFeed, addItem, createMonster, displayName, findMonster, type GameState, type MonsterInstance } from "./state";
import { busyUids } from "./world";

export const FUSION_UNLOCK = "fusion-same-family";
export const FUSION_MIN_LEVEL = 10;
const INHERITED_SKILLS = 2;

export function fusionUnlocked(state: GameState) {
  return state.unlocks.includes(FUSION_UNLOCK);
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
  if (fa !== fb) return "Cross-family fusion unlocks later. Pick two monsters from the same family.";
  return null;
}

/**
 * Possible children of a same-family fusion: a named recipe if one matches, otherwise every
 * species of that family one rank above the higher parent (or the top rank available).
 */
export function fusionCandidates(content: ContentIndex, a: MonsterInstance, b: MonsterInstance): Species[] {
  const sa = content.species.get(a.species)!;
  const sb = content.species.get(b.species)!;
  const recipe = content.bundle.recipes.find(
    (r) => r.parents.length === 2 && ((r.parents[0] === sa.id && r.parents[1] === sb.id) || (r.parents[0] === sb.id && r.parents[1] === sa.id)),
  );
  if (recipe) return [content.species.get(recipe.child)!];

  const family = content.bundle.species.filter((s) => s.family === sa.family);
  const parentRank = Math.max(RANKS.indexOf(sa.rank), RANKS.indexOf(sb.rank));
  const familyRanks = [...new Set(family.map((s) => RANKS.indexOf(s.rank)))].sort((x, y) => x - y);
  const target = familyRanks.find((r) => r > parentRank) ?? familyRanks[familyRanks.length - 1]!;
  return family.filter((s) => RANKS.indexOf(s.rank) === target);
}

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
  for (const p of [a, b]) if (p.gear) addItem(s, p.gear);
  s.roster = s.roster.filter((m) => m.uid !== a.uid && m.uid !== b.uid);
  s.roster.push(child);
  if (!s.discovered.includes(childSpecies)) s.discovered.push(childSpecies);
  s.rng = rng.state();
  addFeed(s, now, `${displayName(content, a)} and ${displayName(content, b)} fused into ${displayName(content, child)} +${child.plus}!`);
  return { state: s, child };
}
