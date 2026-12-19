import { useState } from "react";
import { content } from "../content";
import { CARE_KEYS } from "../engine/data/schema";
import { careUnlocked, feedMonster, playWith, trainMonster } from "../engine/care";
import { evolutionBranches, evolutionUnlocked, toggleHoldEvolution } from "../engine/evolution";
import { xpToNext } from "../engine/leveling";
import { careAverage, careMultiplier, displayName } from "../engine/state";
import { computeStats } from "../engine/stats";
import { traitGridUnlocked } from "../engine/traitgrid";
import { TraitGridPanel } from "./TraitGridPanel";
import { setBonus } from "../engine/gear";
import { weatherUnlocked } from "../engine/weather";
import { GOLD_STAR, MAX_STARS, rankUp, rankUpCost, rankUpProblem, starRanksUnlocked } from "../engine/stars";
import { MAX_ASCENDED, ascend, ascendCost, ascendProblem, ascensionUnlocked } from "../engine/ascension";
import { LIBERTY_MEDAL } from "../engine/cups";
import { gearName, pieceText, setBonusText } from "./gearText";
import type { Game } from "./useGame";
import { useNow } from "./useNow";
import { useDialog } from "./useDialog";
import { Portrait } from "./art/Portrait";
import { ElementChip, Info, PlusBadge, RankBadge, StarsBadge, StatLine, Term } from "./Info";

const CARE_COLORS: Record<string, string> = { food: "#e17055", mood: "#fdcb6e", discipline: "#0984e3", fitness: "#00b894" };
const CARE_LABELS: Record<string, string> = { food: "🍽️ Food", mood: "😊 Mood", discipline: "📏 Discipline", fitness: "💪 Fitness" };

function countdown(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Care, raising actions and evolution hints for one monster. */
export function MonsterDetail({ game, uid, onClose }: { game: Game; uid: string; onClose: () => void }) {
  const state = game.state!;
  const now = useNow();
  const m = state.roster.find((r) => r.uid === uid);
  const foods = Object.entries(state.inventory).filter(([id]) => content.items.get(id)?.food);
  const [food, setFood] = useState<string>("");
  const dialog = useDialog<HTMLDivElement>(onClose);
  if (!m) return null;
  const sp = content.species.get(m.species)!;
  const stats = computeStats(sp, m);
  const careOn = careUnlocked(state);
  const evoOn = evolutionUnlocked(state);
  const gridOn = traitGridUnlocked(state);
  const branches = evolutionBranches(state, content, m, now);
  const mult = careMultiplier(m.care);
  const chosenFood = food && state.inventory[food] ? food : (foods[0]?.[0] ?? "");
  const playIn = m.cooldowns.play - now;
  const trainIn = m.cooldowns.train - now;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={dialog} className="modal detail" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="detail-title">
        <div className="detail-head">
          <Portrait species={sp} mutation={m.mutation} stars={m.stars} ascended={m.ascended} size="lg" />
          <div>
            <h2 id="detail-title">
              {displayName(content, m)}
              <StarsBadge stars={m.stars} ascended={m.ascended} /> <RankBadge rank={sp.rank} />
              {m.mutation ? <Term id="mutation" className="mutation-term"><span className="mutation-badge"><span aria-hidden="true">🧬</span><span className="sr-only">Mutated</span></span></Term> : null}
              <PlusBadge plus={m.plus} />
            </h2>
            <p className="meta">
              {sp.name} · <Term id="lv">Lv</Term> {m.level} · <Term id="temperament">{m.temperament}</Term> · {m.battlesWon} wins ·{" "}
              {(m.mutation?.elements ?? sp.elements).map((e) => <ElementChip key={e} id={e} />)}
            </p>
          </div>
          <button className="close" onClick={onClose} aria-label="Close details">✕</button>
        </div>
        <div className="bar xp" role="progressbar" aria-label={`XP to level ${m.level + 1}`} aria-valuemin={0} aria-valuemax={xpToNext(m.level)} aria-valuenow={Math.floor(m.xp)}>
          <div style={{ width: `${(m.xp / xpToNext(m.level)) * 100}%` }} />
        </div>
        <StatLine stats={stats} />
        {!gridOn && <p className="meta">Traits: {m.traits.filter((t): t is string => !!t).map((t) => content.traits.get(t)?.name ?? t).join(", ") || "none"}</p>}
        <p className="flavor">{sp.flavor}</p>
        {sp.legendary && <p className="meta">👑 Legendary: it can't go into a two-parent fusion or be re-summoned (triple recipes can use it).</p>}
        {sp.mythic && !sp.grand && <p className="meta">🌌 Mythic: made by triple fusion. It can't be fused again.</p>}
        {sp.grand && <p className="meta">🦅 Grand: made by grand fusion from four parents. It can't be fused again.</p>}
        {sp.recipeOnly && <p className="meta">📜 Recipe-only: only a special recipe makes it.</p>}
        {m.mutation && (
          <p className="meta">
            🧬 Mutated by {content.items.get(m.mutation.catalyst)?.name ?? m.mutation.catalyst}: fights as{" "}
            {m.mutation.elements.map((e) => content.elements.get(e)?.name ?? e).join("/")}, +10% to every stat,{" "}
            {content.traits.get(m.mutation.trait)?.name ?? m.mutation.trait} ({content.traits.get(m.mutation.trait)?.description}).
          </p>
        )}
        {m.mythicGear && <p className="meta">🌌 Mythic gear: {gearName(m.mythicGear)} · {pieceText(m.mythicGear)}</p>}
        {starRanksUnlocked(state) && (() => {
          const cost = rankUpCost(m.stars);
          const problem = rankUpProblem(state, content, m.uid);
          return (
            <div className="row small rank-up">
              <span className="meta">
                Stars {"★".repeat(m.stars)}{"☆".repeat(MAX_STARS - m.stars)} (+{m.stars * 5}% stats)
                {cost ? ` · Next star: ${cost.goldStars} Gold Stars (have ${state.inventory[GOLD_STAR] ?? 0}) + ${cost.gold} gold` : ""}
              </span>
              {cost && <button disabled={!!problem} title={problem ?? undefined} onClick={() => game.act((s, t) => rankUp(s, content, m.uid, t))}>Rank up ★</button>}
              {cost && problem && <span className="hint">{problem}</span>}
            </div>
          );
        })()}
        {ascensionUnlocked(state) && (() => {
          const cost = ascendCost(m.ascended);
          const problem = ascendProblem(state, content, m.uid);
          return (
            <div className="row small rank-up">
              <span className="meta">
                Ascension {"✪".repeat(m.ascended)}{"○".repeat(MAX_ASCENDED - m.ascended)} ({MAX_STARS + m.ascended} stars, +{m.ascended * 4}% stats)
                {cost
                  ? ` · Next: ${cost.medals} Liberty Medal${cost.medals > 1 ? "s" : ""} (have ${state.inventory[LIBERTY_MEDAL] ?? 0}) + ${cost.goldStars} Gold Stars (have ${state.inventory[GOLD_STAR] ?? 0})`
                  : " · Fully ascended."}
              </span>
              {cost && <button disabled={!!problem} title={problem ?? undefined} onClick={() => game.act((s, t) => ascend(s, content, m.uid, t))}>Ascend ✪</button>}
              {cost && problem && <span className="hint">{problem}</span>}
            </div>
          );
        })()}
        {ascensionUnlocked(state) && m.ascended > 0 && <p className="hint">Ascended stars stay through Seasons, but a fused child starts over at none.</p>}
        {sp.terrain && weatherUnlocked(state) && (
          <p className="meta">Home terrain: {content.terrains.get(sp.terrain)?.emoji} {content.terrains.get(sp.terrain)?.name} (+10% stats when a battle is fought there)</p>
        )}
        {(() => {
          const bonus = setBonus(state, content, m);
          return bonus ? <p className="meta set-bonus">🧩 {bonus.set.name} set bonus: {setBonusText(bonus.set)}</p> : null;
        })()}
        {gridOn && <TraitGridPanel game={game} m={m} />}

        {careOn ? (
          <>
            <h3>Care</h3>
            {CARE_KEYS.map((k) => (
              <div key={k} className="care-row">
                <span className="care-label"><Term id={`care-${k}`}>{CARE_LABELS[k]}</Term></span>
                <div className="bar care" role="progressbar" aria-label={CARE_LABELS[k]!.replace(/^\S+ /, "")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={m.care[k]}>
                  <div style={{ width: `${m.care[k]}%`, background: CARE_COLORS[k] }} />
                </div>
                <span className="care-num">{m.care[k]}</span>
              </div>
            ))}
            <p className="hint">
              <Term id="care-average">Average</Term> {Math.round(careAverage(m.care))}.{" "}
              {mult > 1 ? "Well cared for: +5% stats in battle." : mult < 1 ? "Hungry: -10% stats in battle." : "Average 70+ gives +5% in battle; food under 20 gives -10%."}
            </p>
            <div className="row small">
              <select value={chosenFood} onChange={(e) => setFood(e.target.value)} disabled={!foods.length} aria-label="Food">
                {!foods.length && <option value="">No food</option>}
                {foods.map(([id, n]) => <option key={id} value={id}>{content.items.get(id)?.name} ({n})</option>)}
              </select>
              <button disabled={!chosenFood} onClick={() => game.act((s, t) => feedMonster(s, content, m.uid, chosenFood, t))}>Feed</button>
              <button disabled={playIn > 0} onClick={() => game.act((s, t) => playWith(s, content, m.uid, t))}>
                {playIn > 0 ? `Play (${countdown(playIn)})` : "Play"}
              </button>
              <button disabled={trainIn > 0} onClick={() => game.act((s, t) => trainMonster(s, content, m.uid, t))}>
                {trainIn > 0 ? `Train (${countdown(trainIn)})` : "Train"}
              </button>
            </div>
            {chosenFood && <p className="hint">{content.items.get(chosenFood)?.description}</p>}
          </>
        ) : (
          <p className="hint">🔒 Raising (care, feeding and evolution) unlocks with the County Fair Cup.</p>
        )}

        {evoOn && (
          <>
            <h3>Evolution <Info id="evolution" /></h3>
            {branches.length === 0 && <p className="hint">This is a final form.</p>}
            {branches.map((b) => {
              const to = content.species.get(b.to)!;
              const seen = state.discovered.includes(to.id);
              return (
                <div key={b.to} className="branch">
                  <strong>{seen ? `${to.art.emoji} ${to.name}` : "❔ ???"}</strong> <RankBadge rank={to.rank} />
                  <ul>
                    {b.conditions.map((c, i) => (
                      <li key={i} className={c.met ? "met" : "unmet"}>{c.met ? "✔" : "○"} {c.text}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {branches.length > 0 && (
              <label className="hint">
                <input type="checkbox" checked={m.holdEvolution} onChange={() => game.act((s) => toggleHoldEvolution(s, m.uid))} /> Hold evolution (stays in this form)
              </label>
            )}
          </>
        )}
      </div>
    </div>
  );
}
