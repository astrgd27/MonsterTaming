import type { ContentIndex } from "./data/load";
import type { StatKey } from "./data/schema";
import { TRAIT_GRID_4X4_UNLOCK, findMonster, type GameState } from "./state";

export { TRAIT_GRID_4X4_UNLOCK } from "./state";

/**
 * Trait grid: every monster holds its traits on a 3x3 grid (slots 0-8, row by row).
 * Empty slots are null. The same trait can't sit in two slots. Three traits that share a tag
 * in a row, column or diagonal score a "bingo" for that tag's bonus (see src/content/bingo.json).
 * Traits always work in battle; the grid view and bingo bonuses need the trait-grid unlock.
 *
 * Trait grid 4x4 (Tornado Alley Classic tier 2): grids grow to 16 slots. Existing traits keep
 * their row and column in the top-left 3x3. Lines become the 4 rows, 4 columns and 2 diagonals
 * of 4, each scoring FOUR_LINE_MULT times the tag's bonus; runs of three still score the normal
 * bonus, so no bingo is lost on expansion. A grid's size is its length, so 3x3 grids behave
 * exactly as before.
 */
export const TRAIT_GRID_UNLOCK = "trait-grid";
export const GRID_SIZE = 9;
export const GRID_SIZE_4X4 = 16;
/** A line of four scores this many times the tag's bonus (+8% becomes +10%). */
export const FOUR_LINE_MULT = 1.25;
export type TraitGrid = (string | null)[];

/** Every line that can score on a 4x4 grid: 4 rows, 4 columns, 2 diagonals. */
export const GRID_LINES_4X4: readonly (readonly number[])[] = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [8, 9, 10, 11],
  [12, 13, 14, 15],
  [0, 4, 8, 12],
  [1, 5, 9, 13],
  [2, 6, 10, 14],
  [3, 7, 11, 15],
  [0, 5, 10, 15],
  [3, 6, 9, 12],
];

/**
 * Every run of three on a 4x4 grid (rows, columns and both diagonal directions). These keep
 * scoring the normal bonus so the bingos a monster had on its 3x3 grid survive the expansion.
 */
export const GRID_RUNS_3_IN_4X4: readonly (readonly number[])[] = (() => {
  const out: number[][] = [];
  const at = (r: number, c: number) => (r >= 0 && r < 4 && c >= 0 && c < 4 ? r * 4 + c : -1);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++)
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]] as const) {
        const run = [at(r, c), at(r + dr, c + dc), at(r + 2 * dr, c + 2 * dc)];
        if (run.every((i) => i >= 0)) out.push(run);
      }
  return out;
})();

/** Lines for a grid of this many slots. */
export function linesFor(size: number): readonly (readonly number[])[] {
  return size === GRID_SIZE_4X4 ? GRID_LINES_4X4 : GRID_LINES;
}

export function grid4x4Unlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(TRAIT_GRID_4X4_UNLOCK);
}

/** Grows a 3x3 grid to 4x4: slot (row r, column c) moves from r*3+c to r*4+c. Other sizes are returned as a copy. */
export function expandGrid(grid: readonly (string | null)[]): TraitGrid {
  if (grid.length !== GRID_SIZE) return [...grid];
  const out: TraitGrid = Array.from({ length: GRID_SIZE_4X4 }, () => null);
  grid.forEach((t, i) => (out[Math.floor(i / 3) * 4 + (i % 3)] = t ?? null));
  return out;
}

/** Expands every monster's grid once the 4x4 grid is owned (mutates `s`). Does nothing before. */
export function syncGridSize(s: GameState) {
  if (!grid4x4Unlocked(s)) return;
  for (const m of s.roster) if (m.traits.length === GRID_SIZE) m.traits = expandGrid(m.traits);
}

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

export function emptyGrid(size = GRID_SIZE): TraitGrid {
  return Array.from({ length: size }, () => null);
}

/** Builds a grid from a trait list: first slots first, duplicates dropped, extras past the grid's size dropped. */
export function gridFromTraits(traits: readonly (string | null)[], size = GRID_SIZE): TraitGrid {
  const grid = emptyGrid(size);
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
  line: readonly number[];
  tag: string;
  name: string;
  stat: StatKey;
  bonus: number;
}

/**
 * Every completed line on a grid. A line whose traits share two tags scores twice.
 * On a 4x4 grid a line of four scores FOUR_LINE_MULT times the bonus, and any run of three
 * scores the normal bonus unless a scoring line of four for the same tag already covers it.
 */
export function findBingos(content: ContentIndex, grid: readonly (string | null)[]): Bingo[] {
  const out: Bingo[] = [];
  const scan = (lines: readonly (readonly number[])[], mult: number, skip?: (line: readonly number[], tag: string) => boolean) => {
    for (const line of lines) {
      const traits = line.map((i) => (grid[i] ? content.traits.get(grid[i]!) : undefined));
      if (traits.some((t) => !t)) continue;
      for (const tag of traits[0]!.tags) {
        if (!traits.every((t) => t!.tags.includes(tag))) continue;
        if (skip?.(line, tag)) continue;
        const b = content.bingo.get(tag);
        if (b) out.push({ line, tag, name: b.name, stat: b.stat, bonus: mult === 1 ? b.bonus : Math.round(b.bonus * mult * 1000) / 1000 });
      }
    }
  };
  if (grid.length !== GRID_SIZE_4X4) {
    scan(linesFor(grid.length), 1);
    return out;
  }
  scan(GRID_LINES_4X4, FOUR_LINE_MULT);
  const fours = [...out];
  scan(GRID_RUNS_3_IN_4X4, 1, (line, tag) => fours.some((f) => f.tag === tag && line.every((i) => f.line.includes(i))));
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
  const size = findMonster(state, uid).traits.length;
  if (![a, b].every((i) => Number.isInteger(i) && i >= 0 && i < size)) throw new Error("No such grid slot.");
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
 * Rearranges a grid to score a bigger total bingo bonus: keeps swapping any two slots while that helps
 * (a quick local search; deterministic). Returns a new grid with the same traits.
 */
export function autoArrange(content: ContentIndex, grid: readonly (string | null)[]): TraitGrid {
  // Start from the best of: the grid as it is, or any tag's first three holders laid on any line.
  const traits = gridTraits(grid);
  const size = grid.length;
  const layouts: [number, readonly (readonly number[])[]][] =
    size === GRID_SIZE_4X4 ? [[4, GRID_LINES_4X4], [3, GRID_RUNS_3_IN_4X4]] : [[3, GRID_LINES]];
  const score = (x: readonly (string | null)[]) => findBingos(content, x).reduce((n, bg) => n + bg.bonus, 0);
  let g = [...grid];
  let best = score(g);
  const tags = [...new Set(traits.flatMap((t) => content.traits.get(t)?.tags ?? []))];
  for (const [lineLen, lines] of layouts)
  for (const tag of tags) {
    const holders = traits.filter((t) => content.traits.get(t)?.tags.includes(tag)).slice(0, lineLen);
    if (holders.length < lineLen) continue;
    for (const line of lines) {
      const trial: TraitGrid = emptyGrid(size);
      line.forEach((slot, i) => (trial[slot] = holders[i]!));
      const rest = traits.filter((t) => !holders.includes(t));
      for (let i = 0; i < size && rest.length; i++) if (trial[i] === null) trial[i] = rest.shift()!;
      const sc = score(trial);
      if (sc > best + 1e-9) {
        best = sc;
        g = trial;
      }
    }
  }
  for (let improved = true; improved; ) {
    improved = false;
    for (let a = 0; a < size; a++) {
      for (let b = a + 1; b < size; b++) {
        if (g[a] === g[b]) continue;
        [g[a], g[b]] = [g[b] ?? null, g[a] ?? null];
        const sc = score(g);
        if (sc > best + 1e-9) {
          best = sc;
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
