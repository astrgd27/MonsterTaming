import { content } from "../content";
import { computeStats } from "../engine/stats";
import type { GameState } from "../engine/state";
import { MonsterCard } from "./MonsterCard";

export function RanchView({ state }: { state: GameState }) {
  return (
    <section>
      <h2>Your ranch ({state.roster.length})</h2>
      <div className="grid">
        {state.roster.map((m) => {
          const sp = content.species.get(m.species);
          if (!sp) return <p key={m.uid} className="error">Unknown species {m.species}</p>;
          return (
            <MonsterCard key={m.uid} species={sp} title={m.nickname} subtitle={`Lv ${m.level}${m.plus ? ` +${m.plus}` : ""} · ${m.temperament}`} stats={computeStats(sp, m)}>
              <p className="meta">Skills: {m.skills.map((s) => content.skills.get(s)?.name ?? s).join(", ")}</p>
            </MonsterCard>
          );
        })}
      </div>
      <p className="hint">Scouting, battles and tourneys arrive in the next phases.</p>
    </section>
  );
}
