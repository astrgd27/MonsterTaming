import { content } from "../content";
import { ENHANCE_BOLT, ENHANCE_NUGGET, MAX_ENHANCE, enhanceCost, enhanceGear, enhanceProblem, enhanceUnlocked, gearSetsUnlocked, gearSlot2Unlocked, gearSockets, socketCharm, wornSet } from "../engine/gear";
import { displayName, type GearInstance } from "../engine/state";
import { bagChoices, charmText, gearName, pieceText, setBonusText } from "./gearText";
import type { Game } from "./useGame";
import { Info, Term } from "./Info";

const itemName = (id: string) => content.items.get(id)?.name ?? id;

/** Gear enhancement (+1..+10) and charm sockets. */
export function GearView({ game }: { game: Game }) {
  const state = game.state!;
  if (!enhanceUnlocked(state)) {
    return (
      <section>
        <h2>Gear</h2>
        <p className="hint">🔒 Gear enhancement and charm sockets open with the Gold Rush Open: Lantern Light Round.</p>
      </section>
    );
  }
  const charms = Object.entries(state.inventory).filter(([id]) => content.items.get(id)?.charm);
  const equipped = state.roster.flatMap((m) =>
    m.gear.flatMap((g, slot) => (g ? [{ gear: g, owner: `${displayName(content, m)}${gearSlot2Unlocked(state) ? ` (slot ${slot + 1})` : ""}`, count: 1 }] : [])),
  );
  const bag = bagChoices(state).map((c) => ({ ...c, owner: null as string | null }));
  const pieces = [...equipped, ...bag];

  const piece = (g: GearInstance, owner: string | null, count: number) => {
    const cost = enhanceCost(content, g);
    const problem = enhanceProblem(state, content, g.id);
    const sockets = gearSockets(content, g);
    return (
      <article key={g.id} className="card gear-piece">
        <div className="card-body">
          <h3>
            {gearName(g)} {count > 1 && <span className="hint">× {count}</span>}
          </h3>
          <p className="enh-pips">
            <Term id="enhance" extra={`This piece is at +${g.level} of ${MAX_ENHANCE}.`}>
              <span aria-hidden="true">{"★".repeat(g.level)}{"☆".repeat(MAX_ENHANCE - g.level)}</span>
              <span className="sr-only">Polish +{g.level} of {MAX_ENHANCE}</span>
            </Term>
          </p>
          <p className="meta">{owner ? `Worn by ${owner}` : "In the bag"} · {pieceText(g)}</p>
          {cost ? (
            <div className="row small">
              <button disabled={!!problem} onClick={() => game.act((s, t) => enhanceGear(s, content, g.id, t))}>Polish to +{g.level + 1}</button>
              <span className="hint">
                {cost.gold} gold · {cost.materials.map((m) => `${itemName(m.item)} ${state.inventory[m.item] ?? 0}/${m.count}`).join(" · ")}
              </span>
            </div>
          ) : (
            <p className="hint">Fully polished.</p>
          )}
          {sockets > 0 && (
            <div className="sockets">
              {Array.from({ length: sockets }, (_, i) => {
                const cur = g.charms[i] ?? null;
                return (
                  <select
                    key={i}
                    value={cur ?? ""}
                    aria-label={`Socket ${i + 1}`}
                    onChange={(e) => game.act((s) => socketCharm(s, content, g.id, i, e.target.value || null))}
                  >
                    <option value="">◇ Empty socket</option>
                    {cur && <option value={cur}>◆ {itemName(cur)} · {charmText(content.items.get(cur))}</option>}
                    {charms.filter(([id]) => id !== cur).map(([id, n]) => (
                      <option key={id} value={id}>{itemName(id)} ({n}) · {charmText(content.items.get(id))}</option>
                    ))}
                  </select>
                );
              })}
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <section>
      <h2>Gear <Info id="gear" /></h2>
      <p className="hint">
        Polish gear up to +{MAX_ENHANCE}: each level adds 8% of its stats. Levels +1 to +5 take Scrap Bolts; +6 to +10 also take Gold Nuggets from the Old Mine
        Shaft. Some gear has 1 or 2 sockets for charms, which drop in the mine and can be crafted at the Workshop. A charm taken out goes back to the bag.
      </p>
      <p className="meta">
        {itemName(ENHANCE_BOLT)} × {state.inventory[ENHANCE_BOLT] ?? 0} · {itemName(ENHANCE_NUGGET)} × {state.inventory[ENHANCE_NUGGET] ?? 0}
      </p>
      <h3>Charms <Info id="charm" /></h3>
      <p className="meta">{charms.length ? charms.map(([id, n]) => `${itemName(id)} × ${n} (${charmText(content.items.get(id))})`).join(" · ") : "None yet. Scout the Old Mine Shaft or craft some at the Workshop."}</p>
      <h3>Gear sets <Info id="gear-set" /></h3>
      {!gearSetsUnlocked(state) && <p className="hint">🔒 Set bonuses open with the Tornado Alley Classic qualifier. Pieces already show which set they belong to.</p>}
      <ul className="finder recipes">
        {content.bundle.gearSets.map((set) => {
          const pieces = content.bundle.items.filter((i) => i.gear?.set === set.id);
          const wearers = state.roster.filter((m) => wornSet(content, m)?.id === set.id);
          return (
            <li key={set.id}>
              <strong>{set.name}</strong>
              <span>
                {pieces.map((p) => p.name).join(" / ")} → <span className="set-bonus">{setBonusText(set)}</span>
                {gearSetsUnlocked(state) && wearers.length > 0 && <span className="hint"> · worn by {wearers.map((m) => displayName(content, m)).join(", ")}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="hint">Wear two different pieces of one set (one in each gear slot) for its bonus.</p>
      <h3>Your gear</h3>
      {pieces.length === 0 && <p className="hint">No gear yet.</p>}
      <div className="grid wide">{pieces.map((p) => piece(p.gear, p.owner, p.count))}</div>
    </section>
  );
}
