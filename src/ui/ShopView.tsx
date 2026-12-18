import { content } from "../content";
import { BUILDINGS, buildingAvailable, buildingCost, buildingsUnlocked, upgradeBuilding } from "../engine/buildings";
import { buyItem, shopItems, shopOpen } from "../engine/shop";
import type { Game } from "./useGame";
import { activeEvents, buyEventItem } from "../engine/events";
import { useNow } from "./useNow";

/** Shop (food and bait) and ranch building upgrades. */
export function ShopView({ game }: { game: Game }) {
  const state = game.state!;
  const now = useNow(60_000);
  if (!shopOpen(state)) return <section><h2>Shop</h2><p className="hint">🔒 The Shop opens with the County Fair Cup.</p></section>;
  const items = shopItems(state, content);
  const events = activeEvents(state, content, now);
  const buildOn = buildingsUnlocked(state);
  return (
    <section>
      <h2>Shop</h2>
      <p className="hint">Food shapes care: try different snacks to steer how your monsters grow and evolve.</p>
      <div className="grid wide">
        {items.map(({ item, price }) => {
          const f = item.food;
          const effects = f ? Object.entries(f).filter(([, v]) => v).map(([k, v]) => `${k} ${v! > 0 ? "+" : ""}${v}`).join(", ") : "";
          const owned = state.inventory[item.id] ?? 0;
          return (
            <article key={item.id} className="card shop-item">
              <div className="card-body">
                <h3>{item.name} <span className="hint">· {price} gold</span></h3>
                <p className="meta">{item.description}</p>
                {effects && <p className="meta">{effects}</p>}
                <div className="row small">
                  <button disabled={state.gold < price} onClick={() => game.act((s) => buyItem(s, content, item.id, 1))}>Buy 1</button>
                  <button disabled={state.gold < price * 5} onClick={() => game.act((s) => buyItem(s, content, item.id, 5))}>Buy 5</button>
                  <span className="hint">Have {owned}</span>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {events.map((ev) => (
        <div key={ev.id}>
          <h2>{ev.emoji} {ev.name} shop</h2>
          <p className="hint">Only open while the event runs.</p>
          <div className="grid wide">
            {ev.shop.map(({ item: id, price }) => {
              const item = content.items.get(id)!;
              return (
                <article key={id} className="card shop-item">
                  <div className="card-body">
                    <h3>{item.name} <span className="hint">· {price} gold</span></h3>
                    <p className="meta">{item.description}</p>
                    <div className="row small">
                      <button disabled={state.gold < price} onClick={() => game.act((s, t) => buyEventItem(s, content, ev.id, id, t))}>Buy 1</button>
                      <span className="hint">Have {state.inventory[id] ?? 0}</span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ))}
      <h2>Ranch upgrades</h2>
      {!buildOn && <p className="hint">🔒 Upgrades unlock by winning the County Fair Cup final.</p>}
      {buildOn && (
        <div className="grid wide">
          {BUILDINGS.map((b) => {
            const level = state.buildings[b.id];
            const cost = buildingCost(state, b.id);
            return (
              <article key={b.id} className="card">
                <div className="card-body">
                  <h3>{b.name} <span className="hint">· level {level}/{b.costs.length}</span></h3>
                  <p className="meta">Now: {b.describe(level)}</p>
                  {!buildingAvailable(state, b.id) ? (
                    <p className="hint">🔒 For sale once {content.unlocks.get(b.requires!)?.name ?? "more progress"} opens.</p>
                  ) : cost !== null ? (
                    <>
                      <p className="meta">Next: {b.describe(level + 1)}</p>
                      <button disabled={state.gold < cost} onClick={() => game.act((s, t) => upgradeBuilding(s, b.id, t))}>Upgrade for {cost} gold</button>
                    </>
                  ) : (
                    <p className="hint">Fully upgraded.</p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
