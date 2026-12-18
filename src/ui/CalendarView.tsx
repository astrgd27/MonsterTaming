import { content } from "../content";
import { calendar, calendarUnlocked } from "../engine/calendar";
import type { Game } from "./useGame";
import { useNow } from "./useNow";

const hours = (h?: [number, number]) => (h ? `${h[0]}:00–${h[1] % 24}:00` : "all day");

/**
 * The rotation calendar: the next seven days for every area (weather, weekly events, legendary
 * dens), the featured area, seasonal events and the weekly cup, all from the same pure functions
 * the game runs on.
 */
export function CalendarView({ game }: { game: Game }) {
  const state = game.state!;
  const now = useNow(60_000);
  if (!calendarUnlocked(state)) {
    return (
      <section>
        <h2>Calendar</h2>
        <p className="hint">🔒 The calendar opens with the area rotation board (Route 66 Rally final).</p>
      </section>
    );
  }
  const days = calendar(state, content, now);
  return (
    <section>
      <h2>Calendar</h2>
      <p className="hint">The week ahead. Weather, event spawns, dens and cups are fixed by the date, so this is exactly what will happen. Locked areas are left out.</p>
      <div className="calendar">
        {days.map((d, i) => {
          const date = new Date(d.date);
          const cup = d.cup ? content.cups.get(d.cup) : undefined;
          return (
            <div key={d.date} className={`panel calendar-day ${i === 0 ? "today" : ""}`}>
              <h3>{i === 0 ? "Today" : date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</h3>
              {d.seasonal.map((id) => {
                const ev = content.events.get(id)!;
                return <p key={id} className="event-banner">{ev.emoji} {ev.name}</p>;
              })}
              {d.featured && <p className="meta">⭐ Featured: {content.areas.get(d.featured)?.name}</p>}
              {cup && <p className="meta">{cup.emoji} Weekly cup: {cup.name} ({cup.rules.join(", ")})</p>}
              <ul className="calendar-areas">
                {d.areas.filter((a) => a.open).map((a) => {
                  const wx = a.weather ? content.weather.get(a.weather) : undefined;
                  return (
                    <li key={a.area}>
                      <strong>{content.areas.get(a.area)?.name}</strong>
                      {wx && <span title={wx.description}> · {wx.emoji} {wx.name}</span>}
                      {a.events.map((e) => {
                        const sp = content.species.get(e.species)!;
                        return (
                          <span key={`${e.event}-${e.species}`} className="hint">
                            {" "}· 📅 {e.event} ({hours(e.hours)}, {state.discovered.includes(sp.id) ? `${sp.art.emoji} ${sp.name}` : "❔ ???"})
                          </span>
                        );
                      })}
                      {a.dens.map((id) => (
                        <span key={id} className="stars"> · 👑 {content.dens.get(id)?.name}</span>
                      ))}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
