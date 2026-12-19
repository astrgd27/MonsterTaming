import type { ContentIndex } from "../engine/data/load";
import type { GameState } from "../engine/state";
import { eggsUnlocked } from "../engine/eggs";
import { incubatorSlots } from "../engine/buildings";
import { questDone, questsUnlocked } from "../engine/quests";
import { postGameUnlocked } from "../engine/liberty";
import { cupWonThisWeek } from "../engine/cups";
import { scoredRunOpen } from "../engine/marathon";
import { activeDens, denWonToday } from "../engine/dens";
import { busyUids, partySlots } from "../engine/world";
import { expeditionsUnlocked } from "../engine/expeditions";
import { GROUP_IDS, tabDef, type Group, type Tab } from "./tabs";

/**
 * Pure selectors for the small "something to do here" badges on tabs. Each returns a short
 * reason (used as the badge's accessible text) or null.
 */

/** Eggs in the bag and a free incubator slot to warm one in. */
export function eggsReadyBadge(state: GameState, content: ContentIndex): string | null {
  if (!eggsUnlocked(state)) return null;
  if (state.incubator.length >= incubatorSlots(state)) return null;
  const eggs = Object.entries(state.inventory).filter(([id, n]) => n > 0 && content.items.get(id)?.egg).length;
  return eggs > 0 ? "Egg ready for the incubator" : null;
}

/** A free scouting party slot and a free monster to fill it. */
export function freePartyBadge(state: GameState): string | null {
  if (state.parties.length >= partySlots(state)) return null;
  const busy = busyUids(state);
  return state.roster.some((m) => !busy.has(m.uid)) ? "A scouting party slot is free" : null;
}

/** Legendary dens open today and not yet won. */
export function denOpenBadge(state: GameState, content: ContentIndex, now: number): string | null {
  const open = activeDens(state, content, now).filter((d) => !denWonToday(state, d.id, now)).length;
  return open > 0 ? `${open} legendary den${open === 1 ? "" : "s"} open` : null;
}

/** An expedition came home since the Expeditions tab was last looked at. */
export function expeditionBackBadge(state: GameState, seenAt: number): string | null {
  if (!expeditionsUnlocked(state)) return null;
  const back = state.expeditions.log.filter((r) => r.at > seenAt).length;
  return back > 0 ? `${back} expedition${back === 1 ? "" : "s"} back` : null;
}

/** Finished quests waiting to be claimed by hand (none with auto-claim on). */
export function questsBadge(state: GameState, content: ContentIndex): string | null {
  if (!questsUnlocked(state) || state.quests.autoClaim) return null;
  const n = state.quests.board.filter((q) => questDone(state, content, q)).length;
  return n > 0 ? `${n} quest${n === 1 ? "" : "s"} ready to claim` : null;
}

/** Post-game: this week's cup prize unclaimed, or today's scored Marathon run still open. */
export function postGameBadge(state: GameState, now: number): string | null {
  if (!postGameUnlocked(state)) return null;
  const parts = [!cupWonThisWeek(state, now) ? "weekly cup prize available" : "", scoredRunOpen(state, now) ? "today's Marathon run open" : ""].filter(Boolean);
  return parts.length ? parts.join(", ").replace(/^./, (c) => c.toUpperCase()) : null;
}

export interface BadgeContext {
  /** When each tab was last viewed (ms), for "came back since" badges. */
  seen: Partial<Record<Tab, number>>;
  /** Tabs with an undismissed "new system" card. */
  newCards: ReadonlySet<Tab>;
}

/** Every tab's badge reason (tabs without one are left out). */
export function tabBadges(state: GameState, content: ContentIndex, now: number, ctx: BadgeContext): Partial<Record<Tab, string>> {
  const out: Partial<Record<Tab, string>> = {};
  const add = (tab: Tab, reason: string | null) => {
    if (!reason) return;
    out[tab] = out[tab] ? `${out[tab]}; ${reason}` : reason;
  };
  add("ranch", eggsReadyBadge(state, content));
  add("areas", freePartyBadge(state));
  add("areas", denOpenBadge(state, content, now));
  add("expeditions", expeditionBackBadge(state, ctx.seen.expeditions ?? Number.POSITIVE_INFINITY));
  add("quests", questsBadge(state, content));
  add("postgame", postGameBadge(state, now));
  for (const tab of ctx.newCards) add(tab, "New system unlocked");
  return out;
}

/** Badge reasons rolled up to their groups. */
export function groupBadges(badges: Partial<Record<Tab, string>>): Partial<Record<Group, string>> {
  const out: Partial<Record<Group, string>> = {};
  for (const g of GROUP_IDS) {
    const reasons = (Object.keys(badges) as Tab[]).filter((t) => tabDef(t).group === g).map((t) => `${tabDef(t).label}: ${badges[t]}`);
    if (reasons.length) out[g] = reasons.join("; ");
  }
  return out;
}
