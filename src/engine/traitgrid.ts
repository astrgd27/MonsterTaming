import type { ContentIndex } from "./data/load";
import type { StatKey } from "./data/schema";
import { findMonster, type GameState } from "./state";

/**
 * Trait grid: every monster holds its traits on a 3x3 grid (slots 0-8, row by row).
 * Empty slots are null. The same trait can't sit in two slots. Three traits that share a tag
 * in a row, column or diagonal score a "bingo" for that tag's bonus (see src/content/bingo.json).
 * Traits always work in battle; the grid view and bingo bonuses need the trait-grid unlock.
 */
export const TRAIT_GRID_UNLOCK = "trait-grid";
export const GRID_SIZE = 9;
export type TraitGrid = (string | null)[];

/** Every line that can score: 3 rows, 3 columns, 2 diagonals. */
export const GRID_LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function traitGridUnlocked(state: GameState) {
  return state.unlocks.includes(TRAIT_GRID_UNLOCK);
}

export function emptyGrid(): TraitGrid {
  return Array.from({ length: GRID_SIZE }, () => null);
}

/** Builds a grid from a trait list: first slots first, duplicates dropped, extras past 9 dropped. */
export function gridFromTraits(traits: readonly (string | null)[]): TraitGrid {
  const grid = emptyGrid();
  for (const t of traits) if (t) placeTrait(grid, t);
  return grid;
}

/** The traits on a grid, in slot order. */
export function gridTraits(grid: readonly (string | null)[]): string[] {
  return grid.filter((t): t is string => !!t);
}

/** Puts a trait in the first empty slot. Returns false if it's already there or the grid is full. Mutates `grid`. */
export function placeTrait(grid: TraitGrid, trait: string): boolean {
  if (grid.includes(trait)) return false;
  const free = grid.indexOf(null);
  if (free < 0) return false;
  grid[free] = trait;
  return true;
}

export interface Bingo {
  line: readonly [number, number, number];
  tag: string;
  name: string;
  stat: StatKey;
  bonus: number;
}

/** Every completed line on a grid. A line whose three traits share two tags scores twice. */
export function findBingos(content: ContentIndex, grid: readonly (string | null)[]): Bingo[] {
  const out: Bingo[] = [];
  for (const line of GRID_LINES) {
    const traits = line.map((i) => (grid[i] ? content.traits.get(grid[i]!) : undefined));
    if (traits.some((t) => !t)) continue;
    for (const tag of traits[0]!.tags) {
      if (!traits.every((t) => t!.tags.includes(tag))) continue;
      const b = content.bingo.get(tag);
      if (b) out.push({ line, tag, name: b.name, stat: b.stat, bonus: b.bonus });
    }
  }
  return out;
}

/** Stat multipliers from bingos (additive per line: two +8% lines on one stat give x1.16). */
export function bingoMultipliers(content: ContentIndex, grid: readonly (string | null)[]): Partial<Record<StatKey, number>> {
  const out: Partial<Record<StatKey, number>> = {};
  for (const b of findBingos(content, grid)) out[b.stat] = (out[b.stat] ?? 1) + b.bonus;
  return out;
}

/** Swaps two grid slots (either may be empty). */
export function swapTraitSlots(state: GameState, uid: string, a: number, b: number): GameState {
  if (!traitGridUnlocked(state)) throw new Error("The trait grid unlocks with the Route 66 Rally.");
  if (![a, b].every((i) => Number.isInteger(i) && i >= 0 && i < GRID_SIZE)) throw new Error("No such grid slot.");
  if (a === b) return state;
  const s = structuredClone(state);
  const m = findMonster(s, uid);
  const grid = m.traits;
  [grid[a], grid[b]] = [grid[b] ?? null, grid[a] ?? null];
  return s;
}

/** Total bingo lines on a grid. */
export function bingoCount(content: ContentIndex, grid: readonly (string | null)[]): number {
  return findBingos(content, grid).length;
}

/**
 * Rearranges a grid to score more bingos: keeps swapping any two slots while that adds a line
 * (a quick local search; deterministic). Returns a new grid with the same traits.
 */
export function autoArrange(content: ContentIndex, grid: readonly (string | null)[]): TraitGrid {
  // Start from the best of: the grid as it is, or any tag's first three holders laid on any line.
  const traits = gridTraits(grid);
  let g = [...grid];
  let best = bingoCount(content, g);
  const tags = [...new Set(traits.flatMap((t) => content.traits.get(t)?.tags ?? []))];
  for (const tag of tags) {
    const holders = traits.filter((t) => content.traits.get(t)?.tags.includes(tag)).slice(0, 3);
    if (holders.length < 3) continue;
    for (const line of GRID_LINES) {
      const trial: TraitGrid = emptyGrid();
      line.forEach((slot, i) => (trial[slot] = holders[i]!));
      const rest = traits.filter((t) => !holders.includes(t));
      for (let i = 0; i < GRID_SIZE && rest.length; i++) if (trial[i] === null) trial[i] = rest.shift()!;
      const score = bingoCount(content, trial);
      if (score > best) {
        best = score;
        g = trial;
      }
    }
  }
  for (let improved = true; improved; ) {
    improved = false;
    for (let a = 0; a < GRID_SIZE; a++) {
      for (let b = a + 1; b < GRID_SIZE; b++) {
        if (g[a] === g[b]) continue;
        [g[a], g[b]] = [g[b] ?? null, g[a] ?? null];
        const score = bingoCount(content, g);
        if (score > best) {
          best = score;
          improved = true;
        } else [g[a], g[b]] = [g[b] ?? null, g[a] ?? null];
      }
    }
  }
  return g;
}

/** Player action: let the ranch hand arrange a monster's grid for the most bingos. */
export function autoArrangeGrid(state: GameState, content: ContentIndex, uid: string): GameState {
  if (!traitGridUnlocked(state)) throw new Error("The trait grid unlocks with the Route 66 Rally.");
  const s = structuredClone(state);
  const m = findMonster(s, uid);
  m.traits = autoArrange(content, m.traits);
  return s;
}
