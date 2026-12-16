import { useState } from "react";
import { content } from "../content";
import { FUSION_MIN_LEVEL, fuse, fusionCandidates, fusionProblem, fusionUnlocked } from "../engine/fusion";
import { displayName } from "../engine/state";
import type { Game } from "./useGame";

export function FusionView({ game }: { game: Game }) {
  const state = game.state!;
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [last, setLast] = useState<string | null>(null);

  if (!fusionUnlocked(state)) {
    return (
      <section>
        <h2>Fusion</h2>
        <p className="hint">🔒 Fusion opens after you win the Backyard Brawl: Block Party Final.</p>
      </section>
    );
  }
  const options = state.roster.filter((m) => m.level >= FUSION_MIN_LEVEL);
  const ma = state.roster.find((m) => m.uid === a);
  const mb = state.roster.find((m) => m.uid === b);
  const problem = ma && mb ? fusionProblem(state, content, ma, mb) : null;
  const candidates = ma && mb && !problem ? fusionCandidates(content, ma, mb) : [];

  const select = (value: string, set: (v: string) => void) => (
    <select value={value} onChange={(e) => set(e.target.value)}>
      <option value="">Pick a parent</option>
      {options.map((m) => (
        <option key={m.uid} value={m.uid}>
          {displayName(content, m)} Lv {m.level}{m.plus ? ` +${m.plus}` : ""} ({content.families.get(content.species.get(m.species)!.family)?.name}){m.locked ? " 🔒" : ""}
        </option>
      ))}
    </select>
  );

  return (
    <section>
      <h2>Fusion</h2>
      <p className="hint">
        Fuse two monsters of the same family (both level {FUSION_MIN_LEVEL}+) into a higher-rank child. Parents are used up; the child starts at
        level 1 with a plus level, better potentials and up to two inherited skills.
      </p>
      <div className="row">{select(a, setA)} <span>+</span> {select(b, setB)}</div>
      {problem && <p className="error">{problem}</p>}
      {candidates.length > 0 && (
        <div className="grid">
          {candidates.map((c) => (
            <article key={c.id} className="card" style={{ borderColor: c.art.color }}>
              <div className="portrait" style={{ background: c.art.color + "33" }}>{state.discovered.includes(c.id) ? c.art.emoji : "❔"}</div>
              <div className="card-body">
                <h3>{state.discovered.includes(c.id) ? c.name : "???"} <span className="rank">{c.rank}</span></h3>
                <p className="flavor">{state.discovered.includes(c.id) ? c.flavor : "A monster you haven't met yet."}</p>
                <button
                  className="active"
                  onClick={() => {
                    const child = game.act((s, now) => {
                      const out = fuse(s, content, a, b, c.id, now);
                      return { state: out.state, result: out.child };
                    });
                    if (child) {
                      setLast(`${displayName(content, child)} +${child.plus} was born!`);
                      setA("");
                      setB("");
                    }
                  }}
                >
                  Fuse
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {last && <p className="message">{last}</p>}
    </section>
  );
}
