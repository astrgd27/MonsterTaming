import type { ContentIndex } from "./data/load";
import type { Condition } from "./data/schema";
import { mutatedElements } from "./mutation";
import { placeTrait } from "./traitgrid";
import { addFeed, displayName, findMonster, type GameState, type MonsterInstance } from "./state";

/** Evolution is part of raising and unlocks with it. */
export const EVOLUTION_UNLOCK = "raising-care";

export function evolutionUnlocked(state: GameState) {
  return state.unlocks.includes(EVOLUTION_UNLOCK);
}

function inHours(from: number, to: number, hour: number) {
  // Inclusive start, exclusive end, wrapping past midnight (same as area schedules).
  return from <= to ? hour >= from && hour < to : hour >= from || hour < to;
}

export function conditionMet(state: GameState, m: MonsterInstance, c: Condition, at: number): boolean {
  switch (c.type) {
    case "level":
      return m.level >= c.min;
    case "care": {
      const v = m.care[c.stat];
      return v >= c.min && (c.max === undefined || v <= c.max);
    }
    case "wins":
      return m.battlesWon >= c.min;
    case "holding":
      return m.gear.some((g) => g?.item === c.item);
    case "time-of-day":
      return inHours(c.fromHour, c.toHour, new Date(at).getHours());
    case "unlocked":
      return state.unlocks.includes(c.key);
  }
}

function hourLabel(h: number) {
  const suffix = h < 12 ? "am" : "pm";
  const n = h % 12 === 0 ? 12 : h % 12;
  return `${n}${suffix}`;
}

/** A short hint for one condition, written for players. */
export function describeCondition(content: ContentIndex, c: Condition): string {
  switch (c.type) {
    case "level":
      return `Level ${c.min}+`;
    case "care": {
      const stat = c.stat[0]!.toUpperCase() + c.stat.slice(1);
      if (c.max !== undefined && c.min <= 0) return `${stat} ${c.max} or lower`;
      if (c.max !== undefined) return `${stat} between ${c.min} and ${c.max}`;
      return `${stat} ${c.min}+`;
    }
    case "wins":
      return `${c.min} battles won`;
    case "holding":
      return `Holding ${content.items.get(c.item)?.name ?? c.item}`;
    case "time-of-day":
      return `Between ${hourLabel(c.fromHour)} and ${hourLabel(c.toHour)}`;
    case "unlocked":
      return `Unlock ${content.unlocks.get(c.key)?.name ?? c.key}`;
  }
}

export interface BranchStatus {
  to: string;
  conditions: { text: string; met: boolean }[];
  ready: boolean;
}

/** Every evolution branch for a monster, with which conditions are met right now. */
export function evolutionBranches(state: GameState, content: ContentIndex, m: MonsterInstance, at: number): BranchStatus[] {
  const sp = content.species.get(m.species);
  return (sp?.evolutions ?? []).map((evo) => {
    const conditions = evo.conditions.map((c) => ({ text: describeCondition(content, c), met: conditionMet(state, m, c, at) }));
    return { to: evo.to, conditions, ready: conditions.every((c) => c.met) };
  });
}

export interface Evolution {
  uid: string;
  from: string;
  to: string;
}

/**
 * Evolves a monster in place if a branch's conditions are all met (the first listed branch wins).
 * Keeps level, plus, potentials and learned skills; gains the new form's innate traits and any
 * of its skills up to the current level. Mutates `s` and `m`.
 */
export function tryEvolve(s: GameState, content: ContentIndex, m: MonsterInstance, at: number): Evolution | null {
  if (!evolutionUnlocked(s) || m.holdEvolution) return null;
  const branch = evolutionBranches(s, content, m, at).find((b) => b.ready);
  if (!branch) return null;
  const to = content.species.get(branch.to);
  if (!to) return null;
  const before = displayName(content, m);
  const from = m.species;
  m.species = to.id;
  // A mutation's elements follow the new form: the catalyst's element on top of its own.
  if (m.mutation) {
    const cat = content.items.get(m.mutation.catalyst)?.catalyst;
    if (cat) m.mutation.elements = mutatedElements(to.elements, cat.element);
  }
  // New innate traits take the first empty grid slots; a full grid keeps what it has.
  for (const t of to.innateTraits) placeTrait(m.traits, t);
  for (const l of to.learnset) if (l.level <= m.level && !m.skills.includes(l.skill)) m.skills.push(l.skill);
  const isNew = !s.discovered.includes(to.id);
  if (isNew) s.discovered.push(to.id);
  addFeed(s, at, `${before} evolved into ${to.name}!${isNew ? " New to your Field Guide!" : ""}`);
  return { uid: m.uid, from, to: to.id };
}

/** Runs tryEvolve on every monster in the roster. */
export function evolveAll(s: GameState, content: ContentIndex, at: number): Evolution[] {
  const out: Evolution[] = [];
  for (const m of s.roster) {
    const e = tryEvolve(s, content, m, at);
    if (e) out.push(e);
  }
  return out;
}

/** Toggle the "hold evolution" flag (like an everstone). */
export function toggleHoldEvolution(state: GameState, uid: string): GameState {
  const s = structuredClone(state);
  const m = findMonster(s, uid);
  m.holdEvolution = !m.holdEvolution;
  return s;
}
