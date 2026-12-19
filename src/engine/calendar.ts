import type { ContentIndex } from "./data/load";
import { cupForWeek, cupWeekOf } from "./cups";
import { denOpensOn, densUnlocked } from "./dens";
import { activeEvents } from "./events";
import { postGameUnlocked } from "./liberty";
import { visibleEventsOn, featuredArea, rotationUnlocked, type EventSpawn } from "./rotation";
import type { GameState } from "./state";
import { areaWeather, weatherUnlocked } from "./weather";
import { isAreaOpen } from "./world";

/**
 * The rotation calendar: the next days at a glance, built only from the existing pure functions
 * (featured area, weekly event spawns, daily weather, den days, seasonal event windows and the
 * weekly cup), so it adds no randomness and always matches what the game will do. Each part shows
 * only once its own system is open; the calendar itself opens with the area rotation board.
 */
export const CALENDAR_UNLOCK = "area-rotation";
export const CALENDAR_DAYS = 7;

export function calendarUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(CALENDAR_UNLOCK);
}

export interface CalendarArea {
  area: string;
  open: boolean;
  /** The area's weather that day, once weather is open. */
  weather?: string;
  /** Weekly event spawns that run in this area that day. */
  events: EventSpawn[];
  /** Legendary dens that open in this area that day (open areas, once dens are open). */
  dens: string[];
}

export interface CalendarDay {
  /** Local midnight (ms since epoch). */
  date: number;
  weekday: number;
  featured: string | null;
  areas: CalendarArea[];
  /** Seasonal events running that day. */
  seasonal: string[];
  /** The weekly cup running that day (post-game), or null. */
  cup: string | null;
}

/** Today plus the following days (CALENDAR_DAYS in all). */
export function calendar(state: GameState, content: ContentIndex, now: number, days = CALENDAR_DAYS): CalendarDay[] {
  const start = new Date(now);
  const out: CalendarDay[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime();
    const spawns = visibleEventsOn(state, content, d);
    const areas = content.bundle.areas.map((a) => {
      const open = isAreaOpen(state, content, a.id);
      return {
        area: a.id,
        open,
        ...(weatherUnlocked(state) ? { weather: areaWeather(content, a.id, d) } : {}),
        events: rotationUnlocked(state) ? spawns.filter((e) => e.area === a.id) : [],
        dens: densUnlocked(state) && open ? content.bundle.dens.filter((den) => den.area === a.id && denOpensOn(content, den, d)).map((den) => den.id) : [],
      };
    });
    out.push({
      date: d.getTime(),
      weekday: d.getDay(),
      featured: featuredArea(state, content, d),
      areas,
      seasonal: activeEvents(state, content, noon).map((e) => e.id),
      cup: postGameUnlocked(state) ? cupForWeek(content, Math.max(cupWeekOf(d), state.postGame.cup.week)).id : null,
    });
  }
  return out;
}
