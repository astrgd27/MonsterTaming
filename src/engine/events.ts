import type { ContentIndex } from "./data/load";
import type { EventWindow, GameEvent } from "./data/schema";
import { addItem, type GameState } from "./state";

/**
 * Seasonal events (events.json). Each event runs on a yearly window in the player's local time:
 * fixed dates (which may wrap past New Year) or the nth weekday of a month plus days around it.
 * While an event runs, a banner shows, its species join every open area's spawns (at that area's
 * levels), its shop sells event items, and its quests go up on the side quest board. Everything
 * reads the time passed in (never the wall clock), so tests can set the date. Events appear once
 * League 2 is cleared (EVENTS_UNLOCK, granted by the County Fair Cup final).
 */
export const EVENTS_UNLOCK = "league-3";
/** Weight multiplier on an event's spawn weights in every open area. */
export const EVENT_SPAWN_WEIGHT = 1;

export function eventsUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(EVENTS_UNLOCK);
}

/** Local midnight of a date. */
function midnight(y: number, m: number, d: number): number {
  return new Date(y, m - 1, d).getTime();
}

/** The day of month of the nth `weekday` (0 = Sunday) in month `m` (1-12) of year `y`. */
export function nthWeekday(y: number, m: number, weekday: number, n: number): number {
  const first = new Date(y, m - 1, 1).getDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}

/** The [start, end] local days (ms at midnight, inclusive) of a window's run that begins in year `y`. */
export function windowFor(w: EventWindow, y: number): [number, number] {
  if (w.type === "dates") {
    const [fm, fd] = w.from;
    const [tm, td] = w.to;
    const wraps = tm < fm || (tm === fm && td < fd);
    return [midnight(y, fm, fd), midnight(wraps ? y + 1 : y, tm, td)];
  }
  const day = nthWeekday(y, w.month, w.weekday, w.n);
  return [midnight(y, w.month, day - w.daysBefore), midnight(y, w.month, day + w.daysAfter)];
}

/** True when an event's window covers the local calendar day of `at`. */
export function eventActiveAt(ev: GameEvent, at: number): boolean {
  const d = new Date(at);
  const today = midnight(d.getFullYear(), d.getMonth() + 1, d.getDate());
  // A window that wraps New Year may have started last year.
  for (const y of [d.getFullYear() - 1, d.getFullYear()]) {
    const [start, end] = windowFor(ev.window, y);
    if (today >= start && today <= end) return true;
  }
  return false;
}

/** Events running at `at` that this save can see (none before the gate). */
export function activeEvents(state: GameState | { unlocks: readonly string[] }, content: ContentIndex, at: number): GameEvent[] {
  if (!eventsUnlocked(state)) return [];
  return content.bundle.events.filter((ev) => eventActiveAt(ev, at));
}

/** Ids of events running at `at` for this save. */
export function activeEventIds(state: GameState | { unlocks: readonly string[] }, content: ContentIndex, at: number): string[] {
  return activeEvents(state, content, at).map((e) => e.id);
}

/** Start (local midnight) of the event's current or next run as of `at`, for "coming up" lists. */
export function nextEventStart(ev: GameEvent, at: number): number {
  const d = new Date(at);
  const today = midnight(d.getFullYear(), d.getMonth() + 1, d.getDate());
  for (const y of [d.getFullYear() - 1, d.getFullYear(), d.getFullYear() + 1]) {
    const [start, end] = windowFor(ev.window, y);
    if (end >= today) return start;
  }
  return windowFor(ev.window, d.getFullYear() + 2)[0];
}

/** Buys an item from a running event's shop. */
export function buyEventItem(state: GameState, content: ContentIndex, eventId: string, itemId: string, now: number, count = 1): GameState {
  const ev = activeEvents(state, content, now).find((e) => e.id === eventId);
  if (!ev) throw new Error("That event isn't running.");
  const entry = ev.shop.find((x) => x.item === itemId);
  if (!entry) throw new Error("The event shop doesn't sell that.");
  if (!Number.isInteger(count) || count < 1) throw new Error("Buy at least one.");
  const total = entry.price * count;
  if (state.gold < total) throw new Error(`You need ${total} gold.`);
  const s = structuredClone(state);
  s.gold -= total;
  addItem(s, itemId, count);
  return s;
}
