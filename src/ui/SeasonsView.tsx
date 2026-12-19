import { useState } from "react";
import { content } from "../content";
import { PERKS, perkRank } from "../engine/perks";
import { SEASON_RESET_MAX_LEAGUE, TOKENS_PER_DEN, buyPerk, buyPerkProblem, closeSeason, closeSeasonProblem, perkCost, seasonStipend, seasonTokens, seasonsUnlocked } from "../engine/seasons";
import type { Game } from "./useGame";
import { Info } from "./Info";

/** Seasons: tokens, perks and closing the Season (with a confirmation step). */
export function SeasonsView({ game }: { game: Game }) {
  const state = game.state!;
  const [confirming, setConfirming] = useState(false);
  if (!seasonsUnlocked(state)) {
    return (
      <section>
        <h2>Seasons</h2>
        <p className="hint">🔒 Seasons unlock with the Hollywood Showdown final.</p>
      </section>
    );
  }
  const tokens = seasonTokens(state, content);
  return (
    <section>
      <h2>Season {state.season.number} <Info id="season" /></h2>
      <p className="hint">
        Close the Season to start the circuit over and earn Season Tokens for what you achieved. Tokens buy permanent perks.
      </p>
      <p className="meta">🎟️ Season Tokens: <strong>{state.season.tokens}</strong></p>

      <div className="panel">
        <h3>Perks</h3>
        <div className="grid wide">
          {PERKS.map((p) => {
            const rank = perkRank(state, p.id);
            const cost = perkCost(state, p);
            const problem = buyPerkProblem(state, p.id);
            return (
              <article key={p.id} className="card">
                <div className="card-body">
                  <h3>{p.name} <span className="hint">· rank {rank}/{p.maxRank}</span></h3>
                  <p className="meta">{p.description}</p>
                  {cost === null ? (
                    <p className="hint">Max rank.</p>
                  ) : (
                    <button disabled={!!problem} title={problem ?? undefined} onClick={() => game.act((s, t) => buyPerk(s, p.id, t))}>
                      Buy rank {rank + 1} · {cost} tokens
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      <div className="panel">
        <h3>Close Season {state.season.number}</h3>
        <p className="meta">
          Closing now pays <strong>{tokens.total} Season Tokens</strong>: league numbers of main tourneys cleared ({tokens.mainLeagues}) plus 2 per side cup
          ({tokens.sideCups}), over 4; {TOKENS_PER_DEN} per legendary den beaten this Season ({tokens.dens}); and Field Guide {tokens.guidePercent}% over 10.
        </p>
        {closeSeasonProblem(state) ? (
          <p className="meta">{closeSeasonProblem(state)}</p>
        ) : !confirming ? (
          <button onClick={() => setConfirming(true)}>Close the Season…</button>
        ) : (
          <div className="dup-hint" role="alertdialog" aria-label="Confirm closing the Season">
            <p><strong>This resets:</strong></p>
            <ul>
              <li>Tourney clears for leagues 1-{SEASON_RESET_MAX_LEAGUE} (re-clearing pays first-clear gold and XP again, but not unlocks or prizes).</li>
              <li>Gold, set to {seasonStipend(state)}.</li>
              <li>Every monster's level, back to 1.</li>
            </ul>
            <p><strong>You keep:</strong> every unlock and system, open areas, stars, plus levels, skills, gear, traits, items, relics, eggs, tamed legendaries, the Field Guide and your perks.</p>
            <div className="row small">
              <button
                className="active"
                onClick={() => {
                  game.act((s, t) => closeSeason(s, content, t).state);
                  setConfirming(false);
                }}
              >
                Close Season {state.season.number} for {tokens.total} tokens
              </button>
              <button onClick={() => setConfirming(false)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
