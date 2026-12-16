import { content } from "../content";
import { rotationBoard } from "../engine/rotation";
import type { GameState } from "../engine/state";
import { isAreaOpen } from "../engine/world";

const hours = (h?: [number, number]) => (h ? `${h[0]}:00–${h[1] % 24}:00` : "all day");

/** The weekly area rotation: today plus the next six days, with featured areas and event spawns. */
export function RotationBoard({ state, now }: { state: GameState; now: number }) {
  const board = rotationBoard(state, content, now);
  return (
    <div className="panel rotation">
      <h3>Rotation board</h3>
      <p className="hint">Each day one area is featured: rarer spawns show up more, wins give +25% XP and drops are twice as likely. Event spawns run on their days and hours.</p>
      <table>
        <thead>
          <tr><th>Day</th><th>Featured</th><th>Events</th></tr>
        </thead>
        <tbody>
          {board.map((d, i) => {
            const date = new Date(d.date);
            const events = d.events.filter((e) => isAreaOpen(state, content, e.area));
            return (
              <tr key={d.date} className={i === 0 ? "today" : ""}>
                <td>{i === 0 ? "Today" : date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</td>
                <td>{d.featured ? content.areas.get(d.featured)?.name : "—"}</td>
                <td>
                  {events.length === 0 && <span className="hint">none</span>}
                  {events.map((e) => {
                    const sp = content.species.get(e.species)!;
                    const seen = state.discovered.includes(sp.id);
                    return (
                      <div key={`${e.area}-${e.event}`}>
                        <strong>{e.event}</strong> · {content.areas.get(e.area)?.name} · {hours(e.hours)} · {seen ? `${sp.art.emoji} ${sp.name}` : "❔ ???"}
                      </div>
                    );
                  })}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
