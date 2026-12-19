import { useState } from "react";
import { content } from "../content";
import { DEN_GUARANTEED_WIN, DEN_TAME_CHANCE, activeDens, challengeDen, denProblem, denWonToday, type DenRun } from "../engine/dens";
import { awayUids } from "../engine/expeditions";
import { BattleReplay } from "./BattleReplay";
import { MonsterPicker } from "./MonsterPicker";
import type { Game } from "./useGame";
import { announce } from "./announce";
import { RankBadge, Term } from "./Info";

/** Legendary dens open in one area today, each with a team picker and a Challenge button. */
export function DenPanel({ game, area, now }: { game: Game; area: string; now: number }) {
  const state = game.state!;
  const [team, setTeam] = useState<string[]>([]);
  const [run, setRun] = useState<DenRun | null>(null);
  const dens = activeDens(state, content, now).filter((d) => d.area === area);
  if (!dens.length) return null;
  const away = awayUids(state);
  return (
    <>
      {dens.map((den) => {
        const boss = content.species.get(den.species)!;
        const tamed = state.roster.some((m) => m.species === den.species);
        const wins = state.dens.wins[den.id] ?? 0;
        const problem = denProblem(state, content, den.id, team, now);
        const seen = state.discovered.includes(boss.id);
        return (
          <div key={den.id} className="panel den">
            <h4>
              <Term id="den">👑 {den.name}</Term>: {seen ? `${boss.art.emoji} ${boss.name}` : "❔ a legend"}{" "}
              <span className="stars"><span aria-hidden="true">{"★".repeat(den.stars)}</span><span className="sr-only">{den.stars} stars</span></span> <RankBadge rank="S" />
            </h4>
            <p className="flavor">{den.description}</p>
            <p className="meta">
              Lv {den.level} boss with {den.hpMult}x HP
              {den.escorts.length > 0 && `, with ${den.escorts.map((e) => `${content.species.get(e.species)?.name ?? e.species}${e.stars ? ` ${"★".repeat(e.stars)}` : ""}`).join(" and ")}`}
              {" "}· team of {den.teamSize} · {wins} win{wins === 1 ? "" : "s"} here
              {tamed ? " · on your ranch ✔" : ` · ${Math.round(DEN_TAME_CHANCE * 100)}% tame chance per win, sure on win ${DEN_GUARANTEED_WIN}`}
            </p>
            {denWonToday(state, den.id, now) ? (
              <p className="hint">Won today. The den is quiet until tomorrow.</p>
            ) : (
              <>
                <MonsterPicker monsters={state.roster.filter((m) => !away.has(m.uid))} selected={team} max={den.teamSize} onChange={setTeam} />
                <div className="row small">
                  <button
                    className="active"
                    disabled={!!problem}
                    onClick={() => {
                      const r = game.act((s, t) => {
                        const out = challengeDen(s, content, den.id, team, t);
                        return { state: out.state, result: out.run };
                      });
                      if (r) {
                        setRun(r);
                        announce(r.won ? `Beat ${boss.name}! Plus ${r.goldStars} Gold Stars and ${r.gold} gold.${r.tamed ? ` ${boss.name} joined your ranch!` : ""}` : `${boss.name} held its ground.`);
                      }
                    }}
                  >
                    Challenge
                  </button>
                  {problem && team.length > 0 && <span className="error">{problem}</span>}
                </div>
              </>
            )}
            {run && run.den === den.id && (
              <>
                <p className="meta">
                  {run.won ? `🏆 Beat ${boss.name}! +${run.goldStars} Gold Stars, +${run.gold} gold.` : `${boss.name} held its ground.`}
                  {run.tamed ? ` ${boss.name} joined your ranch!` : run.won && run.barnFull && !tamed ? " The barn was full, so it couldn't join." : ""}
                </p>
                <BattleReplay result={run.result} teamNames={["You", den.name]} />
                <button onClick={() => setRun(null)}>Done</button>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
