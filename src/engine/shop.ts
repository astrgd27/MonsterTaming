import type { ContentIndex } from "./data/load";
import type { Item } from "./data/schema";
import { kitchenDiscount } from "./buildings";
import { careUnlocked } from "./care";
import { addItem, type GameState } from "./state";

/** The Shop opens with raising (County Fair Cup, tier 1). */
export function shopOpen(state: GameState) {
  return careUnlocked(state);
}

/** Price after the Kitchen discount (food only). */
export function shopPrice(state: GameState, item: Item): number {
  if (!item.price) throw new Error(`${item.name} isn't sold in the Shop.`);
  const discount = item.kind === "food" ? kitchenDiscount(state.buildings.kitchen) : 0;
  return Math.max(1, Math.round(item.price * (1 - discount)));
}

export function shopItems(state: GameState, content: ContentIndex): { item: Item; price: number }[] {
  return content.bundle.items.filter((i) => i.price).map((item) => ({ item, price: shopPrice(state, item) }));
}

export function buyItem(state: GameState, content: ContentIndex, itemId: string, count = 1): GameState {
  if (!shopOpen(state)) throw new Error("The Shop opens with the County Fair Cup.");
  const item = content.items.get(itemId);
  if (!item) throw new Error("Unknown item.");
  if (!Number.isInteger(count) || count < 1) throw new Error("Buy at least one.");
  const total = shopPrice(state, item) * count;
  if (state.gold < total) throw new Error(`You need ${total} gold.`);
  const s = structuredClone(state);
  s.gold -= total;
  addItem(s, itemId, count);
  return s;
}
