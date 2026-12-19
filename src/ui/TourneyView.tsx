import { play } from "./sound";
import { Portrait, UnknownPortrait } from "./art/Portrait";
import { useState } from "react";
import { content } from "../content";
import { TACTICS, type Tactic } from "../engine/battle/types";
import { entryProblem, originProblem, runTourney, teamProblem, tourneyStatus, type TourneyRun } from "../engine/tourney";
import { seasonsUnlocked } from "../engine/seasons";
import { busyUids } from "../engine/world";
import { awayUids } from "../engine/expeditions";
import { mythicGearUnlocked } from "../engine/gear";
import { relicsUnlocked, usableRelics } from "../engine/relics";
import { conditionsLabel, fightConditions, weatherUnlocked } from "../engine/weather";
import { CHAMPION_TITLE, isChampion, usedInEarlierRounds } from "../engine/liberty";
import { BattleReplay } from "./BattleReplay";
import { MonsterPicker } from "./MonsterPicker";
import type { Game } from "./useGame";
import { announce } from "./announce";
import { Info, Term } from "./Info";

export function TourneyView({ game }: { game: Game }) {
  const state = game.state!;
  const [chosen, setChosen] = useState<string | null>(null);
  const [team, setTeam] = useState<string[]>([]);
  const [tactic, setTactic] = useState<Tactic>("balanced");
  const [run, setRun] = useState<TourneyRun | null>(null);
  const [watching, setWatching] = useState(0);
  const [relic, setRelic] = useState<string>("");
  const relics = usableRelics(state);
  const busy = busyUids(state);
  const away = awayUids(state);
  const t = chosen ? content.tourneys.get(chosen) : undefined;
  const problem = t ? teamProblem(state, content, t, team) : null;
  /** League 10: monsters that won an earlier Liberty round sit out (greyed out in the picker). */
  const played = t ? usedInEarlierRounds(state, content, t) : new Set<string>();
  const unavailable = Object.fromEntries([...played].map((uid) => [uid, "No repeats: this monster won an earlier round of the finals."]));

  return (
    <section>
      <h2>Tourneys <Info id="tourney" /></h2>
      <p className="hint">
        Tourneys are always entered by hand. Your team fights every round back to back with <Term id="gauntlet">no healing</Term> in between. Clearing tiers unlocks new systems.
      </p>
      {state.unlocks.includes("league-9") && !state.unlocks.includes("league-10") && (
        <p className="dup-hint">🚀 League 9: the Space Coast Grand Prix. Teams of six, level 99 opponents with star tiers, and some of them mutated (🧬).</p>
      )}
      {state.unlocks.includes("league-10") && !isChampion(state) && (
        <p className="dup-hint">
          🎆 League 10: the Liberty League Finals. Teams of six against level 99 opponents with 4-5 stars, mutations (🧬) and mythic gear (🌌). No repeats: a monster that wins a
          round can't play a later round, so all three take 18 strong monsters. The record is kept for good (Seasons don't reset League 10).
        </p>
      )}
      {isChampion(state) && <p className="dup-hint">🏆 {CHAMPION_TITLE}! Weekly cups and Marathon mode wait in the Post-game tab; Ascension is in each monster's detail.</p>}
      {seasonsUnlocked(state) && state.season.number > 1 && <p className="hint">Season {state.season.number}: a tourney first cleared this Season pays its full gold and XP again (unlocks and prizes only come once).</p>}
      <div className="grid wide">
        {content.bundle.tourneys.map((tt, ti) => {
          const status = tourneyStatus(state, tt);
          return (
            <article key={tt.id} className={`card ${status === "locked" ? "locked" : ""} ${chosen === tt.id ? "selected" : ""}`} data-guide={ti === 0 ? "tourney" : undefined}>
              <div className="card-body">
                <h3>{tt.name} <span className="hint">· {tt.track === "main" ? `League ${tt.league}, tier ${tt.tier}` : "Side cup"}</span></h3>
                <p className="meta">
                  {tt.fights.length} fights · team of {tt.teamSize}
                  {tt.rules.length ? ` · ${tt.rules.join(", ")}` : ""}
                </p>
                <p className="meta">
                  Rewards:{" "}
                  {[
                    ...tt.grants.map((g) => content.unlocks.get(g)?.name ?? g),
                    ...tt.items.map((i) => `${content.items.get(i.item)?.name ?? i.item}${i.count > 1 ? ` × ${i.count}` : ""}`),
                  ].join(", ") || "gold"}
                </p>
                {status === "locked" && <p className="hint">🔒 Needs {content.unlocks.get(tt.requires!)?.name}.</p>}
                {status === "cleared" && <p className="hint">🏆 Cleared. Re-entering is for practice (a small gold tip, no XP).</p>}
                {status !== "locked" && (
                  <button aria-pressed={chosen === tt.id} onClick={() => { setChosen(tt.id); setRun(null); setTeam([]); }}>
                    {chosen === tt.id ? "Selected ✓" : status === "cleared" ? "Practice" : "Choose team"}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {t && !run && (
        <div className="panel">
          <h3>Enter {t.name}</h3>
          <ol className="fight-preview">
            {t.fights.map((f, i) => {
              const c = fightConditions(state, f);
              const label = conditionsLabel(content, { weather: c.weather, terrain: f.terrain });
              return (
                <li key={i}>
                  <strong>{f.name}</strong> · Lv {Math.min(...f.team.map((m) => m.level))}
                  {Math.max(...f.team.map((m) => m.level)) !== Math.min(...f.team.map((m) => m.level)) ? `-${Math.max(...f.team.map((m) => m.level))}` : ""} · {f.team.length} foe{f.team.length > 1 ? "s" : ""}
                  {(() => {
                    const st = f.team.map((m) => m.stars ?? 0);
                    const lo = Math.min(...st);
                    const hi = Math.max(...st);
                    return hi > 0 ? <> · <Term id="stars" extra="Opponent star tiers." className="stars-term"><span className="stars">★{lo === hi ? lo : `${lo}-${hi}`}</span></Term></> : null;
                  })()}
                  {f.team.some((m) => m.mythicGear) && (
                    <span className="hint" title={f.team.filter((m) => m.mythicGear).map((m) => `${content.species.get(m.species)?.name}: ${content.items.get(m.mythicGear!)?.name}`).join(", ")}>
                      {" "}· 🌌 {f.team.filter((m) => m.mythicGear).length} with mythic gear
                    </span>
                  )}
                  {f.team.some((m) => m.mutation) && (
                    <span className="hint" title={f.team.filter((m) => m.mutation).map((m) => `${content.species.get(m.species)?.name}: ${content.items.get(m.mutation!.catalyst)?.name}`).join(", ")}>
                      {" "}· 🧬 {f.team.filter((m) => m.mutation).length} mutated
                    </span>
                  )}
                  <span className="foe-row">
                    {f.team.map((m, j) => {
                      const sp = content.species.get(m.species);
                      const seen = sp && state.discovered.includes(sp.id);
                      return seen ? (
                        <Portrait key={j} species={sp} size="xs" stars={m.stars} mutation={m.mutation ? { catalyst: m.mutation.catalyst, trait: m.mutation.trait, elements: [] } : null} />
                      ) : (
                        <UnknownPortrait key={j} size="xs" />
                      );
                    })}
                  </span>
                  {label && <span className="hint"> · {label}{f.terrain && !weatherUnlocked(state) ? " (terrain bonuses open with Weather and Terrain)" : ""}</span>}
                </li>
              );
            })}
          </ol>
          {t.restrict?.noRepeats && (
            <p className="hint">
              🎗️ No repeats from earlier rounds.{" "}
              {played.size ? `${played.size} monster${played.size === 1 ? "" : "s"} already played an earlier round and sit${played.size === 1 ? "s" : ""} this one out (greyed out).` : "Nobody has played an earlier round yet."}
              {" "}Whoever wins this round can't play a later one.
            </p>
          )}
          <MonsterPicker
            monsters={state.roster.filter((m) => entryProblem(content, t, m.species) === null && originProblem(t, m) === null && !away.has(m.uid))}
            selected={team}
            max={t.teamSize}
            onChange={setTeam}
            unavailable={unavailable}
          />
          {mythicGearUnlocked(state) && <p className="hint">🌌 Mythic gear: each piece once per team.</p>}
          {busy.size > 0 && <p className="hint">Monsters out with a party can enter too. They head back to their area afterward.</p>}
          <div className="row">
            <select value={tactic} onChange={(e) => setTactic(e.target.value as Tactic)} aria-label="Tactic">
              {TACTICS.map((x) => <option key={x} value={x}>Tactic: {x}</option>)}
            </select>
            <Info id="tactic" />
            {relicsUnlocked(state) && (
              <select value={relic} onChange={(e) => setRelic(e.target.value)} aria-label="Relic">
                <option value="">Relic: none</option>
                {relics.map((r) => {
                  const item = content.items.get(r)!;
                  return <option key={r} value={r} title={item.description}>Relic: {item.name}</option>;
                })}
              </select>
            )}
            {relicsUnlocked(state) && (
              <Info id="relic" />
            )}
            <button
              className="active"
              disabled={!!problem}
              onClick={() => {
                const r = game.act((s, now) => {
                  const out = runTourney(s, content, t.id, team, now, tactic, relic || null);
                  return { state: out.state, result: out.run };
                });
                if (r) {
                  setRun(r);
                  setWatching(0);
                  play(r.won ? "win" : "loss");
                  announce(
                    `${r.won ? `You won ${t.name}!` : `Your team fell in ${t.name} after ${r.fights.filter((f) => f.result.winner === 0).length} of ${t.fights.length} fights.`} Plus ${r.gold} gold.` +
                      (r.granted.length ? ` Unlocked: ${r.granted.map((g) => content.unlocks.get(g)?.name ?? g).join(", ")}.` : ""),
                  );
                }
              }}
            >
              Enter tourney
            </button>
            {problem && team.length > 0 && <span className="error">{problem}</span>}
          </div>
          {relic && <p className="hint">🧭 {content.items.get(relic)?.description}</p>}
        </div>
      )}

      {t && run && (
        <div className="panel">
          <h3>{run.won ? `🏆 You won ${t.name}!` : `Your team fell in ${t.name}.`}</h3>
          <p className="meta">
            +{run.gold} gold
            {run.granted.length > 0 && ` · Unlocked: ${run.granted.map((g) => content.unlocks.get(g)?.name ?? g).join(", ")}`}
            {run.items.length > 0 && ` · Prizes: ${run.items.map((i) => `${content.items.get(i.item)?.name ?? i.item}${i.count > 1 ? ` × ${i.count}` : ""}`).join(", ")}`}
            {run.evolutions.length > 0 && ` · Evolved: ${run.evolutions.map((e) => content.species.get(e.to)?.name ?? e.to).join(", ")}`}
            {run.levelUps.length > 0 && ` · ${run.levelUps.length} level-up${run.levelUps.length > 1 ? "s" : ""}`}
            {run.relic && ` · Relic: ${content.items.get(run.relic)?.name}`}
          </p>
          <div className="row small">
            {run.fights.map((f, i) => (
              <button key={i} className={watching === i ? "active" : ""} aria-pressed={watching === i} onClick={() => setWatching(i)}>
                {i + 1}. {f.name} {f.weather ? content.weather.get(f.weather)?.emoji : ""} <span aria-hidden="true">{f.result.winner === 0 ? "✅" : "❌"}</span>
                <span className="sr-only">{f.result.winner === 0 ? "won" : "lost"}</span>
              </button>
            ))}
            <button onClick={() => setRun(null)}>Done</button>
          </div>
          <BattleReplay key={watching} result={run.fights[watching]!.result} teamNames={["You", run.fights[watching]!.name]} />
        </div>
      )}
    </section>
  );
}
