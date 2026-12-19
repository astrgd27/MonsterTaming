import type { ContentIndex } from "../src/engine/data/load";
import { simulatePlaythrough, type PlaythroughReport } from "../src/engine/sim/playthrough";

/**
 * League 5-9 pacing tests read the median of three fixed seeds (the first three seeds of
 * `npm run pacing`) instead of one seed, so a content addition that reshuffles one run's luck
 * doesn't need spawn-weight tuning. `npm run pacing:check` (11 seeds) stays the hard guard.
 */
export const PACING_SEEDS = ["pacing-0", "pacing-1", "pacing-2"] as const;

/** Runs every pacing seed until `stopAfter` is first cleared (or `maxMinutes` pass). */
export function pacingRuns(content: ContentIndex, stopAfter: string, maxMinutes = 18000): PlaythroughReport[] {
  return PACING_SEEDS.map((seed) => simulatePlaythrough(content, seed, maxMinutes, { stopAfter }));
}

/** The middle value (missing values count as never). */
export function median(values: (number | undefined)[]): number {
  const list = values.map((v) => v ?? Infinity).sort((a, b) => a - b);
  return list[Math.floor(list.length / 2)]!;
}

/** The run whose clear time for `id` is the median one. */
export function medianRun(runs: PlaythroughReport[], id: string): PlaythroughReport {
  const m = median(runs.map((r) => r.clearedAt[id]));
  return runs.find((r) => (r.clearedAt[id] ?? Infinity) === m)!;
}
