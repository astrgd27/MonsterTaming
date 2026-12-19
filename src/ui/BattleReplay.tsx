import { useEffect, useMemo, useState } from "react";
import type { BattleResult } from "../engine/battle/types";
import { content } from "../content";
import { replayTo, type ReplayCombatant } from "./battleText";
import { conditionsLabel } from "../engine/weather";
import { StatusChip } from "./Info";
import { Portrait } from "./art/Portrait";

const SPEEDS = [1, 2, 4] as const;
const MS_PER_EVENT = 450;

export function BattleReplay({ result, teamNames }: { result: BattleResult; teamNames: [string, string] }) {
  const [shown, setShown] = useState(1);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [playing, setPlaying] = useState(true);
  const total = result.log.length;

  useEffect(() => {
    setShown(1);
    setPlaying(true);
  }, [result]);

  useEffect(() => {
    if (!playing || shown >= total) return;
    const timer = setTimeout(() => setShown((n) => Math.min(total, n + 1)), MS_PER_EVENT / speed);
    return () => clearTimeout(timer);
  }, [playing, shown, total, speed]);

  const state = useMemo(() => replayTo(result.log, shown), [result, shown]);
  const sides = [0, 1].map((side) => [...state.combatants.values()].filter((c) => c.side === side));
  const start = result.log[0];
  const conditions = start?.t === "start" && (start.weather || start.terrain) ? conditionsLabel(content, start) : null;

  return (
    <div className="replay">
      <div className="row">
        <button onClick={() => setPlaying((p) => !p)} disabled={shown >= total}>{playing ? "Pause" : "Play"}</button>
        {SPEEDS.map((s) => (
          <button key={s} className={speed === s ? "active" : ""} aria-pressed={speed === s} aria-label={`Speed ${s}x`} onClick={() => setSpeed(s)}>{s}x</button>
        ))}
        <button onClick={() => setShown(total)}>Skip to result</button>
        <span className="hint">Round {state.round}</span>
        {conditions && <span className="conditions">{conditions}</span>}
      </div>
      <div className="arena">
        {sides.map((list, side) => (
          <div key={side} className="side">
            <h3>{teamNames[side]}</h3>
            {list.map((c) => <CombatantRow key={c.key} c={c} />)}
          </div>
        ))}
      </div>
      {state.winner !== null && (
        <p className="message">{state.winner === "draw" ? "Time's up: it's a draw." : `${teamNames[state.winner]} wins!`}</p>
      )}
      <ol className="feed" reversed>
        {state.lines.slice(-14).reverse().map((line, i) => <li key={state.lines.length - i}>{line}</li>)}
      </ol>
    </div>
  );
}

function CombatantRow({ c }: { c: ReplayCombatant }) {
  const species = content.species.get(c.species);
  const pct = c.maxHp ? (c.hp / c.maxHp) * 100 : 0;
  const color = pct > 50 ? "#44bd32" : pct > 20 ? "#f9ca24" : "#e4572e";
  return (
    <div className={`combatant ${c.fainted ? "fainted" : c.active ? "" : "bench"}`}>
      {species ? <Portrait species={species} size="sm" className="mini-portrait" decorative /> : <span className="mini-portrait" />}
      <div className="combatant-info">
        <div>
          {c.name} <span className="hint">Lv {c.level}{c.fainted ? " · fainted" : !c.active ? " · bench" : ""}{c.homeTerrain ? " · home terrain" : ""}</span>
          {c.statuses.map((s) => <StatusChip key={s} id={s} />)}
        </div>
        <div className="bar"><div style={{ width: `${pct}%`, background: color }} /></div>
        <div className="hint">HP {c.hp}/{c.maxHp} · MP {c.mp}/{c.maxMp}</div>
      </div>
    </div>
  );
}
