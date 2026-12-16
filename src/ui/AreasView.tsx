import { useEffect, useState } from "react";
import { content } from "../content";
import { activeEncounters } from "../engine/schedule";
import { PARTY_SIZE, assignParty, busyUids, isAreaOpen, partySlots, recallParty } from "../engine/world";
import { MonsterPicker } from "./MonsterPicker";
import type { Game } from "./useGame";

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function AreasView({ game }: { game: Game }) {
  const state = game.state!;
  const now = useNow();
  const [picking, setPicking] = useState<Record<string, string[]>>({});
  const busy = busyUids(state);

  return (
    <section>
      <h2>Areas</h2>
      <p className="hint">
        Station a party in an area and it battles wild monsters once a minute, even while the game is closed (up to 8 hours).
        Wins earn XP, gold and items, and wild monsters sometimes ask to join. Parties: {state.parties.length}/{partySlots(state)}.
      </p>
      <div className="grid wide">
        {content.bundle.areas.map((area) => {
          const open = isAreaOpen(state, content, area.id);
          const party = state.parties.find((p) => p.area === area.id);
          const spawns = activeEncounters(area, new Date(now));
          const free = state.roster.filter((m) => !busy.has(m.uid) || party?.members.includes(m.uid));
          const selected = picking[area.id] ?? party?.members ?? [];
          return (
            <article key={area.id} className={`card area ${open ? "" : "locked"}`}>
              <div className="card-body">
                <h3>{area.name} <span className="hint">· {area.region}</span></h3>
                <p className="flavor">{area.description}</p>
                {!open ? (
                  <p className="hint">🔒 Unlocks with {content.unlocks.get(area.unlock!)?.name ?? "progress"}.</p>
                ) : (
                  <>
                    <p className="meta">
                      Around right now:{" "}
                      {spawns.map((e) => {
                        const sp = content.species.get(e.species)!;
                        const seen = state.discovered.includes(sp.id);
                        return <span key={e.species} className="spawn" title={seen ? sp.name : "Not in your Field Guide yet"}>{seen ? sp.art.emoji : "❔"}</span>;
                      })}
                    </p>
                    {party && (
                      <p className="meta">
                        Party record {party.wins}/{party.battles} · next battle in {Math.max(0, Math.ceil((party.nextAt - now) / 1000))}s
                      </p>
                    )}
                    <MonsterPicker monsters={free} selected={selected} max={PARTY_SIZE} onChange={(uids) => setPicking({ ...picking, [area.id]: uids })} />
                    <div className="row small">
                      <button
                        className="active"
                        disabled={selected.length === 0}
                        onClick={() => {
                          game.act((s, t) => assignParty(s, content, area.id, selected, t));
                          setPicking({ ...picking, [area.id]: undefined as unknown as string[] });
                        }}
                      >
                        {party ? "Update party" : "Send party"}
                      </button>
                      {party && <button onClick={() => game.act((s) => recallParty(s, area.id))}>Recall</button>}
                    </div>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
