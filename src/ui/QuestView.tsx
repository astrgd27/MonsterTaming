import { content } from "../content";
import { claimQuest, describeQuest, questProgress, questReward, questsUnlocked, setAutoClaim } from "../engine/quests";
import type { Game } from "./useGame";
import { Info } from "./Info";

/** Side quest board: today's requests, progress, rewards and the auto-claim toggle. */
export function QuestView({ game }: { game: Game }) {
  const state = game.state!;
  if (!questsUnlocked(state)) {
    return (
      <section>
        <h2>Quest board</h2>
        <p className="hint">🔒 The neighbors start posting requests after the Bayou Bash: Grand Gumbo Final.</p>
      </section>
    );
  }
  const board = state.quests.board;
  return (
    <section>
      <h2>Quest board <Info id="quest" /></h2>
      <p className="hint">A few requests go up each day and come down at midnight. Progress counts while you're away.</p>
      <label className="toggle">
        <input type="checkbox" checked={state.quests.autoClaim} onChange={(e) => game.act((s) => setAutoClaim(s, e.target.checked))} /> Auto-claim finished quests
      </label>
      {board.length === 0 && <p className="hint">Today's board goes up with your parties' next battle.</p>}
      <ul className="quests">
        {board.map((q, i) => {
          const p = questProgress(state, content, q);
          const reward = questReward(state, content, q);
          const done = p.have >= p.need;
          const parts = [
            reward.gold ? `${reward.gold} gold` : "",
            ...reward.items.map((it) => `${content.items.get(it.item)?.name ?? it.item}${it.count > 1 ? ` × ${it.count}` : ""}`),
            reward.recipe ? `secret recipe: ${content.items.get(content.crafting.get(reward.recipe)!.output)?.name}` : "",
          ].filter((x) => x);
          return (
            <li key={`${q.template}-${i}`} className={q.claimed ? "claimed" : done ? "done" : ""}>
              <div>
                <strong>{describeQuest(content, q)}</strong>
                <div className="meta">
                  {q.claimed ? "Claimed ✓" : done ? "Done ✓ ready to claim" : `${p.have}/${p.need}`} · Reward: {parts.join(", ")}
                </div>
              </div>
              {!q.claimed && (
                <button className={done ? "active" : ""} disabled={!done} onClick={() => game.act((s, t) => claimQuest(s, content, i, t))}>
                  Claim
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
