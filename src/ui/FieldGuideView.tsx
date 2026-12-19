import { useMemo, useState } from "react";
import { content } from "../content";
import { computeStats } from "../engine/stats";
import { describeCondition } from "../engine/evolution";
import { specialRecipesUnlocked, tripleFusionUnlocked } from "../engine/fusion";
import { GRAND_REVEAL_AT, grandFusionUnlocked, grandProgress } from "../engine/grandfusion";
import { resummon, resummonCost, resummonProblem, resummonUnlocked } from "../engine/resummon";
import { rosterLimit } from "../engine/buildings";
import { GUIDE_MILESTONES, claimGuideReward, familyProgress, guideRewardGold, guideRewardKey, guideRewardProblem, guideTotals } from "../engine/fieldguide";
import { MonsterCard } from "./MonsterCard";
import type { Game } from "./useGame";
import { Info } from "./Info";
import { Portrait } from "./art/Portrait";

const AVERAGE = { level: 1, plus: 0, temperament: "steady" as const, potentials: { hp: 15, mp: 15, atk: 15, def: 15, wis: 15, agi: 15 } };

/** A special recipe parent: a species name, or "any <Family> monster". */
function parentName(p: string): string {
  if (p.startsWith("family:")) return `any ${content.families.get(p.slice("family:".length))?.name ?? p} monster`;
  return content.species.get(p)?.name ?? p;
}

/** " · 🔗 <chain> step n/m" for a chain recipe (steps in content order). */
function chainLabel(chain: string, id: string): string {
  const steps = content.bundle.specialRecipes.filter((r) => r.chain === chain);
  const name = chain.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  return ` · 🔗 ${name} ${steps.findIndex((r) => r.id === id) + 1}/${steps.length}`;
}

/** Field Guide of discovered monsters, special recipes and re-summoning, with a dev toggle to browse all content. */
export function FieldGuideView({ game }: { game: Game }) {
  const state = game.state!;
  const discovered = state.discovered;
  const [family, setFamily] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [gallery, setGallery] = useState(false);
  const list = useMemo(
    () =>
      content.bundle.species.filter(
        (s) => (showAll || discovered.includes(s.id)) && (family === "all" || s.family === family) && s.name.toLowerCase().includes(query.toLowerCase()),
      ),
    [family, query, showAll, discovered],
  );
  const b = content.bundle;
  const recipesOn = specialRecipesUnlocked(state);
  const resummonOn = resummonUnlocked(state);
  const tripleOn = tripleFusionUnlocked(state);
  const grandOn = grandFusionUnlocked(state);
  const found = (ids: { id: string }[]) => ids.filter((r) => state.recipesFound.includes(r.id)).length;

  return (
    <section>
      <h2>Field Guide <Info id="field-guide" /></h2>
      {(() => {
        const totals = guideTotals(state, content);
        return (
          <p className="message">
            Discovered {totals.found} of {totals.species} monsters and {totals.recipesFound} of {totals.recipes} special, triple and grand recipes ({totals.percent}% complete).
          </p>
        );
      })()}
      <div className="guide-progress">
        {familyProgress(state, content).map((p) => {
          const fam = content.families.get(p.family)!;
          return (
            <div key={p.family} className="fam">
              <strong>{fam.name}</strong> <span className="hint">{p.found}/{p.total} · {p.percent}%</span>
              <div className="bar"><div style={{ width: `${p.percent}%`, background: p.percent >= 100 ? "#00b894" : "#f9ca24" }} /></div>
              <div className="row small">
                {GUIDE_MILESTONES.map((ms) => {
                  const claimed = (state.guideRewards ?? []).includes(guideRewardKey(p.family, ms));
                  const problem = guideRewardProblem(state, content, p.family, ms);
                  return claimed ? (
                    <span key={ms} className="hint">✅ {ms}%</span>
                  ) : (
                    <button key={ms} disabled={!!problem} title={problem ?? undefined} onClick={() => game.act((s, now) => claimGuideReward(s, content, p.family, ms, now))}>
                      {ms}% · {guideRewardGold(content, p.family, ms)} gold
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p className="hint">
        {b.species.length} species · {b.families.length} families · {b.skills.length} skills · {b.areas.length} areas ·{" "}
        {b.tourneys.length} tourneys · {b.recipes.length + b.specialRecipes.length + b.tripleRecipes.length + b.grandRecipes.length} recipes
      </p>

      <div className="panel gallery-panel">
        <h3>Art Gallery</h3>
        <p className="hint">Portraits of every monster you've discovered ({discovered.length}), by family.</p>
        <button type="button" aria-expanded={gallery} aria-controls="art-gallery" onClick={() => setGallery((g) => !g)}>
          {gallery ? "Hide the gallery" : "Open the gallery"}
        </button>
        {gallery && (
          <div id="art-gallery">
            {discovered.length === 0 && <p className="hint">Tame a monster to start the gallery.</p>}
            {b.families.map((f) => {
              const seen = b.species.filter((s) => s.family === f.id && discovered.includes(s.id));
              if (!seen.length) return null;
              return (
                <section key={f.id} aria-label={f.name}>
                  <h4>{f.name} <span className="hint">({seen.length})</span></h4>
                  <ul className="gallery">
                    {seen.map((s) => (
                      <li key={s.id}>
                        <Portrait species={s} size="lg" />
                        <span className="gallery-name">{s.name}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {recipesOn && (
        <>
          <h3>Special recipes ({found(b.specialRecipes)}/{b.specialRecipes.length})</h3>
          <p className="hint">
            These pairs fuse into one specific monster, whatever the chart says. Order doesn't matter. Each is written down the first time you fuse it. Recipes marked
            🔗 are steps of a chain: one step's child is a parent in the next.
          </p>
          <ul className="finder recipes">
            {b.specialRecipes.map((r) => {
              const found = state.recipesFound.includes(r.id);
              const child = content.species.get(r.child)!;
              const chain = r.chain ? chainLabel(r.chain, r.id) : "";
              return found ? (
                <li key={r.id}>
                  <strong>{r.name}</strong>
                  <span>{parentName(r.parents[0])} + {parentName(r.parents[1])} → {child.art.emoji} {child.name} ({child.rank}){chain}</span>
                </li>
              ) : (
                <li key={r.id} className="hint">❔ {r.hint}{chain}</li>
              );
            })}
          </ul>
        </>
      )}

      {tripleOn && (
        <>
          <h3>Triple recipes ({found(b.tripleRecipes)}/{b.tripleRecipes.length})</h3>
          <p className="hint">Three monsters, in any order, fuse into a legendary or a rank X mythic. These are secret until you make them; here are the clues.</p>
          <ul className="finder recipes">
            {b.tripleRecipes.map((r) => {
              const child = content.species.get(r.child)!;
              return state.recipesFound.includes(r.id) ? (
                <li key={r.id}>
                  <strong>{r.name}</strong>
                  <span>{r.parents.map(parentName).join(" + ")} → {child.art.emoji} {child.name} ({child.rank})</span>
                </li>
              ) : (
                <li key={r.id} className="hint">❔ {r.hint}</li>
              );
            })}
          </ul>
        </>
      )}

      {grandOn && (
        <>
          <h3>Grand recipes ({found(b.grandRecipes)}/{b.grandRecipes.length})</h3>
          <p className="hint">
            Four monsters, in any order, fuse into a rank X Grand monster. Each recipe is secret until you make it. Once {GRAND_REVEAL_AT} of a recipe's parents are on your
            ranch, their names show here.
          </p>
          <ul className="finder recipes">
            {grandProgress(state, content).map((p) => {
              const child = content.species.get(p.recipe.child)!;
              return p.found ? (
                <li key={p.recipe.id}>
                  <strong>{p.recipe.name}</strong>
                  <span>{p.revealed.join(" + ")} → {child.art.emoji} {child.name} ({child.rank})</span>
                </li>
              ) : (
                <li key={p.recipe.id} className="hint">
                  ❔ {p.recipe.hint}
                  {p.revealed.length > 0 && <span> You own: {p.revealed.join(", ")} ({p.owned}/4).</span>}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {resummonOn && (
        <p className="dup-hint">
          📖 <strong>Re-summon:</strong> call back any monster you've ever owned at level 1, for gold by rank. Needs room in the barn ({state.roster.length}/
          {rosterLimit(state)}).
        </p>
      )}
      {message && <p className="message">{message}</p>}

      <div className="filters">
        <select value={family} onChange={(e) => setFamily(e.target.value)} aria-label="Family">
          <option value="all">All families</option>
          {b.families.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
        <input type="search" placeholder="Search" aria-label="Search monsters" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="hint"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show undiscovered (dev)</label>
      </div>
      <p className="hint">Stats on these cards are for level 1 with average potentials.</p>
      {list.length === 0 && <p className="hint">No monsters match. Try another family or search.</p>}
      <div className="grid">
        {list.map((sp) => {
          const problem = resummonOn ? resummonProblem(state, content, sp.id) : null;
          return (
            <MonsterCard key={sp.id} species={sp} subtitle={sp.tone} stats={computeStats(sp, AVERAGE)}>
              <p className="flavor">{sp.flavor}</p>
              {sp.evolutions.length > 0 && (
                <p className="meta">
                  Evolves into:{" "}
                  {sp.evolutions
                    .map((e) => `${discovered.includes(e.to) || showAll ? content.species.get(e.to)?.name : "???"} (${e.conditions.map((c) => describeCondition(content, c)).join(", ")})`)
                    .join(" or ")}
                </p>
              )}
              {sp.legendary && <p className="meta">👑 Legendary: found in its den (or made by a triple recipe). It can't go into a two-parent fusion or be re-summoned.</p>}
              {sp.mythic && !sp.grand && <p className="meta">🌌 Mythic: only made by triple fusion, and never fused again. Re-summon opens once you've made one.</p>}
              {sp.grand && <p className="meta">🦅 Grand: only made by a four-parent grand recipe, and never fused again. Re-summon opens once you've made one.</p>}
              {sp.recipeOnly && <p className="meta">📜 Recipe-only: only a special recipe makes it. Never found in the wild.</p>}
              {resummonOn && discovered.includes(sp.id) && !sp.legendary && (
                <div className="row small">
                  <button
                    disabled={!!problem}
                    title={problem ?? undefined}
                    onClick={() => {
                      const m = game.act((s, now) => {
                        const out = resummon(s, content, sp.id, now);
                        return { state: out.state, result: out.monster };
                      });
                      if (m) setMessage(`${sp.name} answered the call and moved into the barn at level 1.`);
                    }}
                  >
                    Re-summon · {resummonCost(content, sp.id, state)} gold
                  </button>
                  {problem && <span className="hint">{problem}</span>}
                </div>
              )}
            </MonsterCard>
          );
        })}
      </div>
    </section>
  );
}
