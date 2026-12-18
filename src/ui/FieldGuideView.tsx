import { useMemo, useState } from "react";
import { content } from "../content";
import { computeStats } from "../engine/stats";
import { describeCondition } from "../engine/evolution";
import { specialRecipesUnlocked } from "../engine/fusion";
import { resummon, resummonCost, resummonProblem, resummonUnlocked } from "../engine/resummon";
import { rosterLimit } from "../engine/buildings";
import { MonsterCard } from "./MonsterCard";
import type { Game } from "./useGame";

const AVERAGE = { level: 1, plus: 0, temperament: "steady" as const, potentials: { hp: 15, mp: 15, atk: 15, def: 15, wis: 15, agi: 15 } };

/** A special recipe parent: a species name, or "any <Family> monster". */
function parentName(p: string): string {
  if (p.startsWith("family:")) return `any ${content.families.get(p.slice("family:".length))?.name ?? p} monster`;
  return content.species.get(p)?.name ?? p;
}

/** Field Guide of discovered monsters, special recipes and re-summoning, with a dev toggle to browse all content. */
export function FieldGuideView({ game }: { game: Game }) {
  const state = game.state!;
  const discovered = state.discovered;
  const [family, setFamily] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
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

  return (
    <section>
      <h2>Field Guide</h2>
      <p className="message">Discovered {discovered.length} of {b.species.length} monsters.</p>
      <p className="hint">
        {b.species.length} species · {b.families.length} families · {b.skills.length} skills · {b.areas.length} areas ·{" "}
        {b.tourneys.length} tourneys · {b.recipes.length + b.specialRecipes.length} recipes
      </p>

      {recipesOn && (
        <>
          <h3>Special recipes ({state.recipesFound.length}/{b.specialRecipes.length})</h3>
          <p className="hint">These pairs fuse into one specific monster, whatever the chart says. Order doesn't matter. Each is written down the first time you fuse it.</p>
          <ul className="finder recipes">
            {b.specialRecipes.map((r) => {
              const found = state.recipesFound.includes(r.id);
              const child = content.species.get(r.child)!;
              return found ? (
                <li key={r.id}>
                  <strong>{r.name}</strong>
                  <span>{parentName(r.parents[0])} + {parentName(r.parents[1])} → {child.art.emoji} {child.name} ({child.rank})</span>
                </li>
              ) : (
                <li key={r.id} className="hint">❔ {r.hint}</li>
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
        <select value={family} onChange={(e) => setFamily(e.target.value)}>
          <option value="all">All families</option>
          {b.families.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
        <input placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="hint"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show undiscovered (dev)</label>
      </div>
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
              {resummonOn && discovered.includes(sp.id) && (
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
                    Re-summon · {resummonCost(content, sp.id)} gold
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
