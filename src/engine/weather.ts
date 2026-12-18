import type { ContentIndex } from "./data/load";
import type { Tourney } from "./data/schema";
import { Rng } from "./rng";
import { dayNumber } from "./rotation";
import type { GameState } from "./state";

/**
 * Weather and terrain (world layer, Tornado Alley Classic tier 1). Each area rolls one weather a
 * local calendar day from its `weather` table (a pure function of the area and the date, so it is
 * the same online, offline and in tests) and has a fixed terrain. Once weather-affinities is
 * owned, idle battles in an area use that day's weather and the area's terrain. Tourney fights
 * that declare a weather always fight in it (so League 7 plays the same for everyone); their
 * declared terrain applies once the unlock is owned. Battle math lives in battle/sim.ts.
 */
export const WEATHER_UNLOCK = "weather-affinities";
export const CLEAR = "clear";

export function weatherUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(WEATHER_UNLOCK);
}

/** The weather an area has on a local calendar day: a weighted pick seeded by area and day. */
export function areaWeather(content: ContentIndex, areaId: string, date: Date): string {
  const table = content.areas.get(areaId)?.weather;
  if (!table?.length) return CLEAR;
  const rng = Rng.fromSeed(`weather-${areaId}-${dayNumber(date)}`);
  return rng.weighted(table.map((w) => ({ value: w.weather, weight: w.weight })));
}

export interface BattleConditions {
  weather?: string;
  terrain?: string;
}

/** Conditions for an idle battle in an area at a time: none before the unlock. */
export function areaConditions(state: GameState, content: ContentIndex, areaId: string, at: number): BattleConditions {
  if (!weatherUnlocked(state)) return {};
  const weather = areaWeather(content, areaId, new Date(at));
  const terrain = content.areas.get(areaId)?.terrain;
  return { ...(weather !== CLEAR ? { weather } : {}), ...(terrain ? { terrain } : {}) };
}

/** Conditions for a tourney fight: declared weather always, declared terrain once unlocked. */
export function fightConditions(state: GameState | { unlocks: readonly string[] }, fight: Tourney["fights"][number]): BattleConditions {
  const out: BattleConditions = {};
  if (fight.weather && fight.weather !== CLEAR) out.weather = fight.weather;
  if (fight.terrain && weatherUnlocked(state)) out.terrain = fight.terrain;
  return out;
}

/** Player-facing label like "🌧️ Rain · 🌾 Field". */
export function conditionsLabel(content: ContentIndex, c: { weather?: string; terrain?: string }): string {
  const parts: string[] = [];
  const w = content.weather.get(c.weather ?? CLEAR);
  if (w) parts.push(`${w.emoji} ${w.name}`);
  const t = c.terrain ? content.terrains.get(c.terrain) : undefined;
  if (t) parts.push(`${t.emoji} ${t.name}`);
  return parts.join(" · ");
}
