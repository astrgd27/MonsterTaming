import { content } from "../content";
import { buildingCost, buildingDef, upgradeBuilding } from "../engine/buildings";
import { QUEUE_KEEP, craftCost, craftGear, craftProblem, craftingUnlocked, recipeTierOpen, setCraftQueue, visibleRecipes } from "../engine/crafting";
import { ownedCount } from "../engine/gear";
import { charmText, gearText } from "./gearText";
import type { Game } from "./useGame";
import { Info } from "./Info";

const itemName = (id: string) => content.items.get(id)?.name ?? id;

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
      <h2>Workshop <Info id="gear" /></h2>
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

      <h3>Craft queue <Info id="craft-queue" /></h3>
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
                <p className="meta">{out?.charm ? `Charm: ${charmText(out)}` : gearText(out)}</p>
                <p className="flavor">{out?.description}</p>
                <ul className="mats">
                  {r.materials.map((m) => {
                    const have = state.inventory[m.item] ?? 0;
                    return (
                      <li key={m.item} className={have >= m.count ? "ok" : "short"}>
                        <span aria-hidden="true">{have >= m.count ? "✓" : "✗"}</span> {itemName(m.item)} {have}/{m.count}
                        <span className="sr-only">{have >= m.count ? "(enough)" : "(not enough)"}</span>
                      </li>
                    );
                  })}
                  <li className={state.gold >= craftCost(state, r) ? "ok" : "short"}>
                    <span aria-hidden="true">{state.gold >= craftCost(state, r) ? "✓" : "✗"}</span> {craftCost(state, r)} gold
                  </li>
                </ul>
                <div className="row small">
                  <button disabled={!!problem} onClick={() => game.act((s, t) => craftGear(s, content, r.id, t))}>Craft</button>
                  <span className="hint">Have {ownedCount(state, content, r.output)}</span>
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
