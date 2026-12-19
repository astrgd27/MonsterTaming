import { content } from "../content";
import { incubatorSlots } from "../engine/buildings";
import { eggsUnlocked, placeEgg } from "../engine/eggs";
import type { Game } from "./useGame";
import { useNow } from "./useNow";
import { Info } from "./Info";

function timeLeft(ms: number) {
  const m = Math.ceil(ms / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

/** Egg slots: place eggs from the bag; they hatch on their own, even while you're away. */
export function IncubatorPanel({ game }: { game: Game }) {
  const state = game.state!;
  const now = useNow(5_000);
  if (!eggsUnlocked(state)) return null;
  const slots = incubatorSlots(state);
  const eggs = Object.entries(state.inventory).filter(([id]) => content.items.get(id)?.egg);
  const free = slots - state.incubator.length;
  return (
    <div className="incubator">
      <h3>Incubator ({state.incubator.length}/{slots}) <Info id="eggs" /></h3>
      <ul className="bag">
        {state.incubator.map((e, i) => {
          const item = content.items.get(e.egg);
          const total = e.hatchAt - e.placedAt;
          const done = Math.min(1, (now - e.placedAt) / total);
          return (
            <li key={i}>
              🥚 {item?.name ?? e.egg} · {e.hatchAt <= now ? "ready — needs room in the barn" : `hatches in ${timeLeft(e.hatchAt - now)}`}
              <div className="bar xp"><div style={{ width: `${done * 100}%` }} /></div>
            </li>
          );
        })}
        {Array.from({ length: Math.max(0, free) }, (_, i) => <li key={`free-${i}`} className="hint">Empty slot</li>)}
      </ul>
      {eggs.length > 0 && (
        <div className="row small">
          {eggs.map(([id, n]) => (
            <button key={id} disabled={free <= 0} title={content.items.get(id)?.description} onClick={() => game.act((s, t) => placeEgg(s, content, id, t))}>
              Incubate {content.items.get(id)?.name} ({n})
            </button>
          ))}
        </div>
      )}
      {eggs.length === 0 && state.incubator.length === 0 && <p className="hint">Eggs turn up in area dens and as tourney prizes.</p>}
    </div>
  );
}
