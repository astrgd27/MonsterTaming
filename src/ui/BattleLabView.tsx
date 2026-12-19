import { newSeed } from "../platform/seed";
import { useState } from "react";
import { content } from "../content";
import { runBattle } from "../engine/battle/sim";
import { TACTICS, type BattleResult, type MemberInput, type Tactic } from "../engine/battle/types";
import { BattleReplay } from "./BattleReplay";

interface Slot {
  species: string;
  level: number;
}

const speciesIds = content.bundle.species.map((s) => s.id);
const fights = content.bundle.tourneys.flatMap((t) => t.fights.map((f, i) => ({ key: `${t.id}:${i}`, label: `${t.name} — ${f.name}`, team: f.team })));

/** Dev screen: build two teams, run the auto-battle and watch the replay. */
export function BattleLabView() {
  const [home, setHome] = useState<Slot[]>([
    { species: "fizzlet", level: 8 },
    { species: "trashbandit", level: 8 },
    { species: "sprinkler-squid", level: 8 },
  ]);
  const [tactic, setTactic] = useState<Tactic>("balanced");
  const [opponent, setOpponent] = useState(fights[0]?.key ?? "");
  const [result, setResult] = useState<{ result: BattleResult; names: [string, string] } | null>(null);

  const fight = () => {
    const opp = fights.find((f) => f.key === opponent);
    if (!opp) return;
    const members: MemberInput[] = home.filter((s) => s.species).map((s) => ({ species: s.species, level: s.level }));
    const r = runBattle(content, {
      seed: newSeed(),
      teams: [
        { name: "Your team", tactic, members },
        { name: opp.label, members: opp.team.map((m) => ({ species: m.species, level: m.level })) },
      ],
    });
    setResult({ result: r, names: ["Your team", opp.label.split(" — ")[1] ?? opp.label] });
  };

  return (
    <section>
      <h2>Battle Lab (dev)</h2>
      <p className="hint">A sandbox for trying matchups: nothing here touches your save. Pick a team and an opponent. The monsters fight on their own; the tactic is the only control.</p>
      <div className="lab">
        <div>
          <h3>Your team</h3>
          {home.map((slot, i) => (
            <div key={i} className="row">
              <select aria-label={`Slot ${i + 1} species`} value={slot.species} onChange={(e) => setHome(home.map((s, j) => (j === i ? { ...s, species: e.target.value } : s)))}>
                <option value="">(empty)</option>
                {speciesIds.map((id) => <option key={id} value={id}>{content.species.get(id)!.name}</option>)}
              </select>
              <input type="number" aria-label={`Slot ${i + 1} level`} min={1} max={99} value={slot.level} style={{ width: 64 }}
                onChange={(e) => setHome(home.map((s, j) => (j === i ? { ...s, level: Math.max(1, Math.min(99, Number(e.target.value) || 1)) } : s)))} />
            </div>
          ))}
          <div className="row">
            <button onClick={() => home.length < 6 && setHome([...home, { species: "puffball", level: 8 }])} disabled={home.length >= 6}>Add bench slot</button>
            <select aria-label="Tactic" value={tactic} onChange={(e) => setTactic(e.target.value as Tactic)}>
              {TACTICS.map((t) => <option key={t} value={t}>Tactic: {t}</option>)}
            </select>
          </div>
        </div>
        <div>
          <h3>Opponent</h3>
          <select aria-label="Opponent" value={opponent} onChange={(e) => setOpponent(e.target.value)}>
            {fights.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="active" onClick={fight}>Fight!</button>
          </div>
        </div>
      </div>
      {result && <BattleReplay result={result.result} teamNames={result.names} />}
    </section>
  );
}
