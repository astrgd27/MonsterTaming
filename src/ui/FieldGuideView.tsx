import { useMemo, useState } from "react";
import { content } from "../content";
import { computeStats } from "../engine/stats";
import { describeCondition } from "../engine/evolution";
import { MonsterCard } from "./MonsterCard";

const AVERAGE = { level: 1, plus: 0, temperament: "steady" as const, potentials: { hp: 15, mp: 15, atk: 15, def: 15, wis: 15, agi: 15 } };

/** Field Guide of discovered monsters, with a dev toggle to browse all content. */
export function FieldGuideView({ discovered }: { discovered: string[] }) {
  const [family, setFamily] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const list = useMemo(
    () =>
      content.bundle.species.filter(
        (s) => (showAll || discovered.includes(s.id)) && (family === "all" || s.family === family) && s.name.toLowerCase().includes(query.toLowerCase()),
      ),
    [family, query, showAll, discovered],
  );
  const b = content.bundle;

  return (
    <section>
      <h2>Field Guide</h2>
      <p className="message">Discovered {discovered.length} of {b.species.length} monsters.</p>
      <p className="hint">
        {b.species.length} species · {b.families.length} families · {b.skills.length} skills · {b.areas.length} areas ·{" "}
        {b.tourneys.length} tourneys · {b.recipes.length} recipes
      </p>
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
        {list.map((sp) => (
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
          </MonsterCard>
        ))}
      </div>
    </section>
  );
}
