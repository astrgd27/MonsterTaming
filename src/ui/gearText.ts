import { content } from "../content";
import type { GearSet, Item, MythicEffect, TraitEffect } from "../engine/data/schema";
import { gearStats, isPlainGear } from "../engine/gear";
import type { GameState, GearInstance } from "../engine/state";

export function effectText(e: TraitEffect): string {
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
}

/** What a mythic gear effect does in battle. */
export function mythicEffectText(e: MythicEffect): string {
  switch (e) {
    case "first-strike":
      return "acts first in round 1";
    case "endure":
      return "survives one lethal hit per fight at 1 HP";
    case "no-spread":
      return "all-foe skills hit at full power";
    case "turn-heal":
      return "heals 5% HP after each of its turns";
    case "reflect":
      return "sends 15% of each hit back";
    case "status-immune":
      return "immune to harmful statuses";
  }
}

/** Short text for a gear item's base stats, passives and sockets. */
export function gearText(item: Item | undefined): string {
  const g = item?.gear;
  if (!g) return "";
  const stats = Object.entries(g.stats).map(([k, v]) => `${k.toUpperCase()} +${v}`);
  return [
    ...(g.mythic ? [`Mythic: ${mythicEffectText(g.mythic)}`] : []),
    ...stats,
    ...g.effects.map(effectText),
    ...(g.sockets ? [`${g.sockets} socket${g.sockets > 1 ? "s" : ""}`] : []),
    ...(g.set ? [`${content.gearSets.get(g.set)?.name ?? g.set} set`] : []),
  ].join(", ");
}

/** Text for a gear set's 2-piece bonus. */
export function setBonusText(set: GearSet): string {
  return [...Object.entries(set.bonus.stats).map(([k, v]) => `${k.toUpperCase()} +${v}`), ...set.bonus.effects.map(effectText)].join(", ");
}

/** Short text for a charm's bonus. */
export function charmText(item: Item | undefined): string {
  const c = item?.charm;
  if (!c) return "";
  return [...Object.entries(c.stats).map(([k, v]) => `${k.toUpperCase()} +${v}`), ...c.effects.map(effectText)].join(", ");
}

/** A piece's name with its enhancement level. */
export function gearName(g: GearInstance): string {
  return `${content.items.get(g.item)?.name ?? g.item}${g.level ? ` +${g.level}` : ""}`;
}

/** Text for one owned piece: enhanced stats, passives, charms. */
export function pieceText(g: GearInstance): string {
  const def = content.items.get(g.item)?.gear;
  if (!def) return "";
  const stats = Object.entries(gearStats(content, g)).map(([k, v]) => `${k.toUpperCase()} +${v}`);
  const charms = g.charms.filter((c) => c).map((c) => content.items.get(c!)?.name ?? c);
  return [...(def.mythic ? [`Mythic: ${mythicEffectText(def.mythic)}`] : []), ...stats, ...def.effects.map(effectText), ...charms.map((c) => `◆ ${c}`)].join(", ");
}

/**
 * Bag pieces to offer in an equip list: plain pieces grouped by item (one entry with a count),
 * enhanced or socketed pieces one by one.
 */
export type BagChoice = { gear: GearInstance; count: number };

export function bagChoices(state: GameState): BagChoice[] {
  const out: { gear: GearInstance; count: number }[] = [];
  const plain = new Map<string, { gear: GearInstance; count: number }>();
  for (const g of state.gearBag) {
    if (!isPlainGear(g)) out.push({ gear: g, count: 1 });
    else {
      const e = plain.get(g.item);
      if (e) e.count++;
      else plain.set(g.item, { gear: g, count: 1 });
    }
  }
  return [...out.sort((a, b) => b.gear.level - a.gear.level), ...plain.values()];
}
