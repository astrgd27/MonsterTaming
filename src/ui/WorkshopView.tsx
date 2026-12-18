import { content } from "../content";
import { buildingCost, buildingDef, upgradeBuilding } from "../engine/buildings";
import { QUEUE_KEEP, craftCost, craftGear, craftProblem, craftingUnlocked, recipeTierOpen, setCraftQueue, visibleRecipes } from "../engine/crafting";
import type { Item } from "../engine/data/schema";
import type { Game } from "./useGame";

const itemName = (id: string) => content.items.get(id)?.name ?? id;

/** Short text for a gear piece's stats and passives. */
export function gearText(item: Item | undefined): string {
  const g = item?.gear;
  if (!g) return "";
  const stats = Object.entries(g.stats).map(([k, v]) => `${k.toUpperCase()} +${v}`);
  const effects = g.effects.map((e) => {
    switch (e.type) {
      case "stat-mult":
        return `${e.stat.toUpperCase()} +${Math.round((e.mult - 1) * 100)}%`;
      case "regen":
        return `regains ${e.percentPerTurn}% ${e.resource.toUpperCase()} a round`;
      case "element-resist":
        return `takes ${Math.round((1 - e.mult) * 100)}% less ${content.elements.get(e.element)?.name ?? e.element}`;
      case "status-immune":
        return `can't be ${content.statuses.get(e.status)?.name ?? e.status}`;
    }
  });
  return [...stats, ...effects].join(", ");
}

/** Gear crafting: Workshop level, recipes, and the craft queue. */
export function WorkshopView({ game }: { game: Game }) {
  const state = game.state!;
  if (!craftingUnlocked(state)) {
    return (
      <section>
        <h2>Workshop</h2>
        <p className="hint">🔒 Gear crafting opens with the Bayou Bash: Porch Light Social.</p>
      </section>
    );
  }
  const level = state.buildings.workshop;
  const def = buildingDef("workshop");
  const next = buildingCost(state, "workshop");
  const recipes = visibleRecipes(state, content).sort((a, b) => a.tier - b.tier || a.gold - b.gold);
  const materials = Object.entries(state.inventory).filter(([id]) => content.items.get(id)?.kind === "material");
  const queued = state.crafting.queue;

  return (
    <section>
      <h2>Workshop</h2>
      <p className="hint">
        Craft gear from materials and gold. Materials drop in areas and from wild monsters by family. Set the craft queue and the Workshop keeps
        making that piece whenever you have enough, even while you're away (up to {QUEUE_KEEP} in the bag).
      </p>
      <div className="card workshop-level">
        <div className="card-body">
          <h3>Workshop <span className="hint">· level {level}/{def.costs.length}</span></h3>
          <p className="meta">Now: {def.describe(level)}</p>
          {next !== null ? (
            <button disabled={state.gold < next} onClick={() => game.act((s, t) => upgradeBuilding(s, "workshop", t))}>
              Upgrade for {next} gold
            </button>
          ) : (
            <p className="hint">Fully upgraded.</p>
          )}
        </div>
      </div>

      <h3>Materials</h3>
      <p className="meta">{materials.length ? materials.map(([id, n]) => `${itemName(id)} × ${n}`).join(" · ") : "None yet. Send a party out scouting."}</p>

      <h3>Craft queue</h3>
      <div className="row">
        <select value={queued ?? ""} onChange={(e) => game.act((s) => setCraftQueue(s, content, e.target.value || null))} aria-label="Craft queue">
          <option value="">Off</option>
          {recipes.map((r) => (
            <option key={r.id} value={r.id}>{itemName(r.output)}{recipeTierOpen(state, r) ? "" : " (needs Workshop upgrade)"}</option>
          ))}
        </select>
        {queued && <span className="hint">Auto-crafting {itemName(content.crafting.get(queued)!.output)} when materials allow.</span>}
      </div>

      <h3>Recipes</h3>
      <div className="grid wide">
        {recipes.map((r) => {
          const out = content.items.get(r.output);
          const problem = craftProblem(state, content, r.id);
          const tierOpen = recipeTierOpen(state, r);
          return (
            <article key={r.id} className={`card recipe ${tierOpen ? "" : "locked"}`}>
              <div className="card-body">
                <h3>
                  {out?.name} <span className="hint">· tier {r.tier}{r.hidden ? " · secret" : ""}</span>
                </h3>
                <p className="meta">{gearText(out)}</p>
                <p className="flavor">{out?.description}</p>
                <ul className="mats">
                  {r.materials.map((m) => {
                    const have = state.inventory[m.item] ?? 0;
                    return (
                      <li key={m.item} className={have >= m.count ? "ok" : "short"}>
                        {itemName(m.item)} {have}/{m.count}
                      </li>
                    );
                  })}
                  <li className={state.gold >= craftCost(state, r) ? "ok" : "short"}>{craftCost(state, r)} gold</li>
                </ul>
                <div className="row small">
                  <button disabled={!!problem} onClick={() => game.act((s, t) => craftGear(s, content, r.id, t))}>Craft</button>
                  <span className="hint">Have {state.inventory[r.output] ?? 0}</span>
                  {!tierOpen && <span className="hint">🔒 Workshop level {r.tier - 1}</span>}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
