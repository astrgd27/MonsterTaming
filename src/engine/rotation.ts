import type { ContentIndex } from "./data/load";
import type { Area } from "./data/schema";
import type { GameState } from "./state";
import { areaWeather } from "./weather";

/**
 * Area rotation board. Each calendar day (player's local time) one open area is "featured":
 * rare spawns show up more, wins give more XP and drops are twice as likely. Areas can also
 * have named event spawns on a weekly schedule. The rotation is a pure function of the date
 * and the player's open areas, so it is the same online, offline and in tests.
 */
export const ROTATION_UNLOCK = "area-rotation";
export const FEATURED_XP_MULT = 1.25;
export const FEATURED_DROP_MULT = 2;
/** Encounters with weight at or below this count as rare. */
export const RARE_WEIGHT_MAX = 5;
export const FEATURED_RARE_MULT = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export function rotationUnlocked(state: GameState) {
  return state.unlocks.includes(ROTATION_UNLOCK);
}

/** Days since 1970-01-01 for the local calendar date (immune to DST and time of day). */
export function dayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

function openAreas(state: GameState, content: ContentIndex): Area[] {
  return content.bundle.areas.filter((a) => !a.unlock || state.unlocks.includes(a.unlock));
}

/** The featured area for a date, or null before the board unlocks. */
export function featuredArea(state: GameState, content: ContentIndex, date: Date): string | null {
  if (!rotationUnlocked(state)) return null;
  const areas = openAreas(state, content);
  if (!areas.length) return null;
  return areas[dayNumber(date) % areas.length]!.id;
}

export interface EventSpawn {
  area: string;
  event: string;
  species: string;
  hours?: [number, number];
}

/** Named event spawns that run on this date's weekday. */
export function eventsOn(content: ContentIndex, date: Date): EventSpawn[] {
  const day = date.getDay();
  const out: EventSpawn[] = [];
  for (const a of content.bundle.areas) {
    for (const e of a.encounters) {
      if (!e.event) continue;
      if (e.schedule?.days && !e.schedule.days.includes(day)) continue;
      out.push({ area: a.id, event: e.event, species: e.species, hours: e.schedule?.hours });
    }
  }
  return out;
}

/** True once the player can actually meet this species in the wild (its own and its family's unlocks). */
export function speciesReachable(state: GameState, content: ContentIndex, species: string): boolean {
  const sp = content.species.get(species);
  if (!sp) return false;
  if (sp.unlock && !state.unlocks.includes(sp.unlock)) return false;
  const fam = content.families.get(sp.family);
  return !fam?.unlock || state.unlocks.includes(fam.unlock);
}

/** The day's event spawns this player can actually meet (locked families and species are left off). */
export function visibleEventsOn(state: GameState, content: ContentIndex, date: Date): EventSpawn[] {
  return eventsOn(content, date).filter((e) => speciesReachable(state, content, e.species));
}

export interface BoardDay {
  /** Local midnight of the day (ms since epoch). */
  date: number;
  featured: string | null;
  events: EventSpawn[];
  /** Each open area's weather that day (once weather-affinities is owned; empty before). */
  weather: Record<string, string>;
}

/** Today plus the next days (7 in all by default). */
export function rotationBoard(state: GameState, content: ContentIndex, now: number, days = 7): BoardDay[] {
  const start = new Date(now);
  const out: BoardDay[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const weather: Record<string, string> = {};
    if (state.unlocks.includes("weather-affinities")) for (const a of openAreas(state, content)) weather[a.id] = areaWeather(content, a.id, d);
    out.push({ date: d.getTime(), featured: featuredArea(state, content, d), events: visibleEventsOn(state, content, d), weather });
  }
  return out;
}
