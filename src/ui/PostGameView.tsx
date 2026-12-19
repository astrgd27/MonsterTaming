import { useState } from "react";
import { content } from "../content";
import { TACTICS, type Tactic } from "../engine/battle/types";
import { ASCENSION_COSTS, MAX_ASCENDED } from "../engine/ascension";
import { CUP_REWARD, CUP_TEAM_SIZE, LIBERTY_MEDAL, cupCatalyst, cupEntryProblem, cupProblem, cupWonThisWeek, currentCup, currentCupWeek, runCup, type CupRun } from "../engine/cups";
import { awayUids } from "../engine/expeditions";
import type { GauntletFight } from "../engine/gauntlet";
import { CHAMPION_TITLE, postGameUnlocked } from "../engine/liberty";
import { MARATHON_MAX_FIGHTS, MARATHON_MILESTONES, MARATHON_TEAM_SIZE, marathonDay, marathonProblem, runMarathon, scoredRunOpen, type MarathonRun } from "../engine/marathon";
import { GOLD_STAR } from "../engine/stars";
import { BattleReplay } from "./BattleReplay";
import { MonsterPicker } from "./MonsterPicker";
import type { Game } from "./useGame";
import { announce } from "./announce";
import { Info } from "./Info";
import { useNow } from "./useNow";

const itemsText = (items: { item: string; count: number }[]) => items.map((i) => `${content.items.get(i.item)?.name ?? i.item}${i.count > 1 ? ` × ${i.count}` : ""}`).join(", ");

/** Fight buttons and a replay for a finished gauntlet. */
function Replays({ fights, offset = 0, onDone }: { fights: GauntletFight[]; offset?: number; onDone: () => void }) {
  const [watching, setWatching] = useState(fights.length - 1);
  const f = fights[watching];
  return (
    <>
      <div className="row small">
        {fights.map((x, i) => (
          <button key={i} className={watching === i ? "active" : ""} aria-pressed={watching === i} onClick={() => setWatching(i)}>
            {offset + i + 1}. {x.name} {x.weather ? content.weather.get(x.weather)?.emoji : ""}{" "}
            <span aria-hidden="true">{x.result.winner === 0 ? "✅" : x.result.winner === "draw" ? "⏱️" : "❌"}</span>
            <span className="sr-only">{x.result.winner === 0 ? "won" : x.result.winner === "draw" ? "draw" : "lost"}</span>
          </button>
        ))}
        <button onClick={onDone}>Done</button>
      </div>
      {f && <BattleReplay key={`${offset}-${watching}`} result={f.result} teamNames={["You", f.name]} />}
    </>
  );
}

/** Post-game: the weekly cup and Marathon mode (Ascension lives in each monster's detail). */
export function PostGameView({ game }: { game: Game }) {
  const state = game.state!;
  const now = useNow(60_000);
  const [cupTeam, setCupTeam] = useState<string[]>([]);
  const [runTeam, setRunTeam] = useState<string[]>([]);
  const [tactic, setTactic] = useState<Tactic>("balanced");
  const [cupRun, setCupRun] = useState<CupRun | null>(null);
  const [marathon, setMarathon] = useState<MarathonRun | null>(null);
  if (!postGameUnlocked(state)) {
    return (
      <section>
        <h2>Post-game</h2>
        <p className="hint">🔒 Win the Liberty League Finals: National Championship to open weekly cups, Ascension and Marathon mode.</p>
      </section>
    );
  }
  const away = awayUids(state);
  const cup = currentCup(state, content, now)!;
  const week = currentCupWeek(state, now);
  const won = cupWonThisWeek(state, now);
  const cupIssue = cupProblem(state, content, cupTeam, now);
  const mIssue = marathonProblem(state, content, runTeam);
  const m = state.postGame.marathon;
  const today = marathonDay(state, now);
  const todayBest = m.day === today ? m.best : null;
  const open = scoredRunOpen(state, now);
  // Days until the cup week turns over (local midnight at the start of Monday).
  const d = new Date(now);
  const daysLeft = ((8 - d.getDay()) % 7) || 7;

  return (
    <section>
      <h2>🏆 {CHAMPION_TITLE}</h2>
      <p className="hint">The season's over, but the town isn't done celebrating. Liberty Medals come only from League 10 first clears, the weekly cup and Marathon milestones; they pay for Ascension (in each monster's detail).</p>
      <p className="meta">
        🎖️ Liberty Medals: <strong>{state.inventory[LIBERTY_MEDAL] ?? 0}</strong> · ⭐ Gold Stars: <strong>{state.inventory[GOLD_STAR] ?? 0}</strong> · Ascension costs{" "}
        {ASCENSION_COSTS.map((c, i) => `★${6 + i}: ${c.medals}🎖️ + ${c.goldStars}⭐`).join(", ")} (up to {MAX_ASCENDED} past five stars, +4% stats each)
      </p>

      <div className="panel">
        <h3>{cup.emoji} This week: {cup.name} <Info id="weekly-cup" /></h3>
        <p className="meta">{cup.description} Rules: {cup.rules.join(", ")}. Teams of {CUP_TEAM_SIZE}, no healing between fights, no XP.</p>
        <p className="meta">
          Prize (once a week): {CUP_REWARD.gold} gold, {CUP_REWARD.goldStars} Gold Stars, {CUP_REWARD.libertyMedals} Liberty Medal and {CUP_REWARD.catalysts}{" "}
          {content.items.get(cupCatalyst(content, week))?.name}. {won ? "✅ Claimed this week. Entering again is just for fun." : "Not claimed yet."} A new cup starts in {daysLeft} day{daysLeft === 1 ? "" : "s"}.
        </p>
        <ol className="fight-preview">
          {cup.fights.map((f, i) => (
            <li key={i}>
              <strong>{f.name}</strong> · Lv {Math.max(...f.team.map((x) => x.level))} · {f.team.length} foes · ★{Math.max(...f.team.map((x) => x.stars ?? 0))}
            </li>
          ))}
        </ol>
        {!cupRun ? (
          <>
            <MonsterPicker
              monsters={state.roster.filter((x) => !away.has(x.uid) && cupEntryProblem(content, cup, x) === null)}
              selected={cupTeam}
              max={CUP_TEAM_SIZE}
              onChange={setCupTeam}
            />
            <div className="row">
              <select value={tactic} onChange={(e) => setTactic(e.target.value as Tactic)} aria-label="Cup tactic">
                {TACTICS.map((x) => <option key={x} value={x}>Tactic: {x}</option>)}
              </select>
              <button
                className="active"
                disabled={!!cupIssue}
                onClick={() => {
                  const r = game.act((s, t) => {
                    const out = runCup(s, content, cupTeam, t, tactic);
                    return { state: out.state, result: out.run };
                  });
                  if (r) {
                    setCupRun(r);
                    announce(r.won ? `You won the ${cup.name}!${r.paid ? ` Plus ${r.gold} gold.` : ""}` : `Your team fell in the ${cup.name}.`);
                  }
                }}
              >
                Enter cup
              </button>
              {cupIssue && cupTeam.length > 0 && <span className="error">{cupIssue}</span>}
            </div>
          </>
        ) : (
          <>
            <p className="meta">
              {cupRun.won ? `🏆 You won the ${cup.name}!` : `Your team fell in the ${cup.name}.`}
              {cupRun.paid ? ` +${cupRun.gold} gold · ${itemsText(cupRun.items)}` : cupRun.won ? " (This week's prize was already claimed.)" : ""}
            </p>
            <Replays fights={cupRun.fights} onDone={() => setCupRun(null)} />
          </>
        )}
      </div>

      <div className="panel">
        <h3>🏃 Marathon <Info id="marathon" /></h3>
        <p className="meta">
          An endless gauntlet: a team of {MARATHON_TEAM_SIZE}, no healing, and every leg tougher than the last (level 99, more foes, then stars, mutations, mythic gear and
          bigger HP). Score = legs won, up to {MARATHON_MAX_FIGHTS}. Everyone meets the same legs on the same day.
        </p>
        <p className="meta">
          Today's scored run: {todayBest === null ? (open ? "not run yet" : "—") : <strong>{todayBest} wins</strong>} · Personal best: <strong>{m.personalBest}</strong> · Milestones (paid by the
          day's scored run):{" "}
          {MARATHON_MILESTONES.map((ms) => {
            const parts = [ms.gold ? `${ms.gold} gold` : "", ms.goldStars ? `${ms.goldStars} Gold Stars` : "", ms.libertyMedals ? `${ms.libertyMedals} Liberty Medal` : "", ms.catalysts ? `${ms.catalysts} catalyst` : ""].filter(Boolean);
            const hit = todayBest !== null && todayBest >= ms.wins;
            return (
              <span key={ms.wins} className={hit ? "met" : "unmet"}>
                {hit ? "✔" : "○"} {ms.wins} wins: {parts.join(" + ")}{" "}
              </span>
            );
          })}
        </p>
        <p className="hint">{open ? "Your first run today is the scored one (or start a practice run, which never pays)." : "Today's scored run is done. More runs are practice: they don't pay or change your records. A new scored run opens tomorrow."}</p>
        {!marathon ? (
          <>
            <MonsterPicker monsters={state.roster.filter((x) => !away.has(x.uid))} selected={runTeam} max={MARATHON_TEAM_SIZE} onChange={setRunTeam} />
            <div className="row">
              <select value={tactic} onChange={(e) => setTactic(e.target.value as Tactic)} aria-label="Marathon tactic">
                {TACTICS.map((x) => <option key={x} value={x}>Tactic: {x}</option>)}
              </select>
              {open && (
                <button
                  className="active"
                  disabled={!!mIssue}
                  onClick={() => {
                    const r = game.act((s, t) => {
                      const out = runMarathon(s, content, runTeam, t, { tactic });
                      return { state: out.state, result: out.run };
                    });
                    if (r) {
                      setMarathon(r);
                      announce(`${r.scored ? "Scored" : "Practice"} Marathon run: ${r.wins} wins.`);
                    }
                  }}
                >
                  Run the scored Marathon
                </button>
              )}
              <button
                disabled={!!mIssue}
                onClick={() => {
                  const r = game.act((s, t) => ({ state: s, result: runMarathon(s, content, runTeam, t, { tactic, practice: true }).run }));
                  if (r) {
                    setMarathon(r);
                    announce(`Practice Marathon run: ${r.wins} wins.`);
                  }
                }}
              >
                Practice run
              </button>
              {mIssue && runTeam.length > 0 && <span className="error">{mIssue}</span>}
            </div>
          </>
        ) : (
          <>
            <p className="meta">
              {marathon.scored ? "Scored run" : "Practice run"}: <strong>{marathon.wins} wins</strong>
              {marathon.capped ? ` (the ${MARATHON_MAX_FIGHTS}-leg finish line!)` : ""}
              {marathon.newPersonalBest ? " · 🎉 New personal best!" : ""}
              {marathon.milestones.length ? ` · Milestones: ${marathon.milestones.join(", ")}` : ""}
              {marathon.gold ? ` · +${marathon.gold} gold` : ""}
              {marathon.items.length ? ` · ${itemsText(marathon.items)}` : ""}
            </p>
            <p className="hint">Replays of the last {marathon.fights.length} legs.</p>
            <Replays fights={marathon.fights} offset={marathon.fought - marathon.fights.length} onDone={() => setMarathon(null)} />
          </>
        )}
      </div>
    </section>
  );
}
