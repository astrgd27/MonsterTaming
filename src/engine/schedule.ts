import type { Area } from "./data/schema";

type Schedule = NonNullable<Area["encounters"][number]["schedule"]>;

/** True when a schedule is active at the given local time. Hours may wrap midnight ([20, 6]). */
export function isScheduleActive(schedule: Schedule | undefined, date: Date): boolean {
  if (!schedule) return true;
  if (schedule.days && !schedule.days.includes(date.getDay())) return false;
  if (schedule.hours) {
    const [from, to] = schedule.hours;
    const h = date.getHours();
    if (from <= to ? h < from || h >= to : h < from && h >= to) return false;
  }
  return true;
}

export function activeEncounters(area: Area, date: Date) {
  return area.encounters.filter((e) => isScheduleActive(e.schedule, date));
}
