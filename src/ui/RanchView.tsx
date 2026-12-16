import { content } from "../content";
import { gearUnlocked, equipGear } from "../engine/gear";
import { xpToNext } from "../engine/leveling";
import { rosterLimit } from "../engine/buildings";
import { computeStats } from "../engine/stats";
import { busyUids, releaseMonster, toggleLock } from "../engine/world";
import { MonsterCard } from "./MonsterCard";
import type { Game } from "./useGame";

export function RanchView({ game }: { game: Game }) {
  const state = game.state!;
  const busy = busyUids(state);
  const gearOn = gearUnlocked(state);
  const gearItems = Object.entries(state.inventory).filter(([id]) => content.items.get(id)?.gear);
  const partyOf = (uid: string) => state.parties.find((p) => p.members.includes(uid));

  return (
    <section>
      <div className="split">
        <div>
          <h2>Your ranch ({state.roster.length}/{rosterLimit(state)})</h2>
          <div className="grid">
            {state.roster.map((m) => {
              const sp = content.species.get(m.species);
              if (!sp) return <p key={m.uid} className="error">Unknown species {m.species}</p>;
              const party = partyOf(m.uid);
              return (
                <MonsterCard key={m.uid} species={sp} title={m.nickname} subtitle={`Lv ${m.level}${m.plus ? ` +${m.plus}` : ""} · ${m.temperament}`} stats={computeStats(sp, m)}>
                  <div className="bar xp" title={`${m.xp}/${xpToNext(m.level)} XP`}><div style={{ width: `${(m.xp / xpToNext(m.level)) * 100}%` }} /></div>
                  <p className="meta">Skills: {m.skills.map((s) => content.skills.get(s)?.name ?? s).join(", ")}</p>
                  {party && <p className="meta">📍 Out at {content.areas.get(party.area)?.name}</p>}
                  <div className="row small">
                    <button onClick={() => game.act((s) => toggleLock(s, m.uid))}>{m.locked ? "🔒 Locked" : "🔓 Lock"}</button>
                    {gearOn && (
                      <select value={m.gear ?? ""} onChange={(e) => game.act((s) => equipGear(s, content, m.uid, e.target.value || null))}>
                        <option value="">No gear</option>
                        {m.gear && <option value={m.gear}>{content.items.get(m.gear)?.name}</option>}
                        {gearItems.filter(([id]) => id !== m.gear).map(([id, n]) => <option key={id} value={id}>{content.items.get(id)?.name} ({n})</option>)}
                      </select>
                    )}
                    {!m.locked && !busy.has(m.uid) && (
                      <button className="danger" onClick={() => game.act((s, now) => releaseMonster(s, content, m.uid, now))}>Release</button>
                    )}
                  </div>
                </MonsterCard>
              );
            })}
          </div>
        </div>
        <aside>
          <h3>Bag</h3>
          {Object.keys(state.inventory).length === 0 && <p className="hint">Empty.</p>}
          <ul className="bag">
            {Object.entries(state.inventory).map(([id, n]) => (
              <li key={id} title={content.items.get(id)?.description}>{content.items.get(id)?.name ?? id} × {n}</li>
            ))}
          </ul>
          <h3>Ranch news</h3>
          <ul className="feed-list">
            {state.feed.slice(0, 20).map((f, i) => (
              <li key={i}><span className="hint">{new Date(f.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span> {f.text}</li>
            ))}
            {state.feed.length === 0 && <li className="hint">Send a party out from the Areas tab to get started.</li>}
          </ul>
        </aside>
      </div>
    </section>
  );
}
