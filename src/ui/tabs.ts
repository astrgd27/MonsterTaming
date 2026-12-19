import type { GameState } from "../engine/state";
import { fusionUnlocked } from "../engine/fusion";
import { shopOpen } from "../engine/shop";
import { craftingUnlocked } from "../engine/crafting";
import { questsUnlocked } from "../engine/quests";
import { enhanceUnlocked } from "../engine/gear";
import { expeditionsUnlocked } from "../engine/expeditions";
import { seasonsUnlocked } from "../engine/seasons";
import { postGameUnlocked } from "../engine/liberty";
import { calendarUnlocked } from "../engine/calendar";

/**
 * Tab and tab-group definitions (pure: no React, no content). Tabs for systems that aren't
 * unlocked yet stay hidden; a group with no visible tab is hidden too.
 */
export const TAB_IDS = [
  "ranch",
  "shop",
  "guide",
  "areas",
  "expeditions",
  "quests",
  "calendar",
  "tourneys",
  "postgame",
  "fusion",
  "workshop",
  "gear",
  "seasons",
  "help",
  "save",
  "lab",
] as const;
export type Tab = (typeof TAB_IDS)[number];

export const GROUP_IDS = ["ranch", "world", "battle", "craft", "meta"] as const;
export type Group = (typeof GROUP_IDS)[number];

export interface TabDef {
  id: Tab;
  label: string;
  group: Group;
  visible: (state: GameState) => boolean;
}

const always = () => true;

export const TABS: readonly TabDef[] = [
  { id: "ranch", label: "Ranch", group: "ranch", visible: always },
  { id: "shop", label: "Shop & Upgrades", group: "ranch", visible: shopOpen },
  { id: "guide", label: "Field Guide", group: "ranch", visible: always },
  { id: "areas", label: "Areas", group: "world", visible: always },
  { id: "expeditions", label: "Expeditions", group: "world", visible: expeditionsUnlocked },
  { id: "quests", label: "Quests", group: "world", visible: questsUnlocked },
  { id: "calendar", label: "Calendar", group: "world", visible: calendarUnlocked },
  { id: "tourneys", label: "Tourneys", group: "battle", visible: always },
  { id: "postgame", label: "Post-game", group: "battle", visible: postGameUnlocked },
  { id: "fusion", label: "Fusion", group: "craft", visible: fusionUnlocked },
  { id: "workshop", label: "Workshop", group: "craft", visible: craftingUnlocked },
  { id: "gear", label: "Gear", group: "craft", visible: enhanceUnlocked },
  { id: "seasons", label: "Seasons", group: "meta", visible: seasonsUnlocked },
  { id: "help", label: "Help & Glossary", group: "meta", visible: always },
  { id: "save", label: "Save & Settings", group: "meta", visible: always },
  { id: "lab", label: "Battle Lab (dev)", group: "meta", visible: always },
];

export const GROUPS: readonly { id: Group; label: string; icon: string }[] = [
  { id: "ranch", label: "Ranch", icon: "🏡" },
  { id: "world", label: "World", icon: "🗺️" },
  { id: "battle", label: "Battle", icon: "🏆" },
  { id: "craft", label: "Craft", icon: "🧪" },
  { id: "meta", label: "More", icon: "⚙️" },
];

export const tabDef = (id: Tab): TabDef => TABS.find((t) => t.id === id)!;
export const groupDef = (id: Group) => GROUPS.find((g) => g.id === id)!;

/** Visible tabs, in bar order. */
export function visibleTabs(state: GameState): TabDef[] {
  return TABS.filter((t) => t.visible(state));
}

/** Groups that have at least one visible tab, each with its visible tabs. */
export function visibleGroups(state: GameState): { id: Group; label: string; icon: string; tabs: TabDef[] }[] {
  const tabs = visibleTabs(state);
  return GROUPS.map((g) => ({ ...g, tabs: tabs.filter((t) => t.group === g.id) })).filter((g) => g.tabs.length > 0);
}

/**
 * Where each unlock lives in the UI, for the "new system" cards. Anything not listed falls back by
 * id prefix (area-*, family-*, league-*).
 */
const UNLOCK_TABS: Record<string, Tab> = {
  "scout-party-2": "areas",
  "fusion-same-family": "fusion",
  "fusion-cross-family": "fusion",
  "skill-inheritance": "fusion",
  "plus-levels": "fusion",
  "special-recipes": "fusion",
  "mutation-fusion": "fusion",
  "triple-fusion": "fusion",
  "grand-fusion": "fusion",
  "gear-slot-1": "ranch",
  "gear-slot-2": "ranch",
  "mythic-gear": "ranch",
  "raising-care": "ranch",
  eggs: "ranch",
  "trait-grid": "ranch",
  "trait-grid-4x4": "ranch",
  "star-ranks": "ranch",
  "ranch-buildings": "shop",
  "area-rotation": "areas",
  "weather-affinities": "areas",
  "legendary-dens": "areas",
  "gear-crafting": "workshop",
  "gear-enhancement": "gear",
  "gear-sets": "gear",
  "side-quests": "quests",
  expeditions: "expeditions",
  "expeditions-far": "expeditions",
  "field-guide-resummon": "guide",
  relics: "tourneys",
  "liberty-semifinals": "tourneys",
  "liberty-championship": "tourneys",
  seasons: "seasons",
  "post-game": "postgame",
};

/** The tab an unlock's system lives in. */
export function tabForUnlock(id: string): Tab {
  if (UNLOCK_TABS[id]) return UNLOCK_TABS[id];
  if (id.startsWith("area-") || id.startsWith("family-")) return "areas";
  if (id.startsWith("league-")) return "tourneys";
  return "ranch";
}

/** Extra "where to find it" detail for unlocks that live inside a screen rather than on a tab of their own. */
export function unlockWhere(id: string): string | null {
  if (id.startsWith("family-")) return "the spawn lists of open areas";
  return UNLOCK_WHERE[id] ?? null;
}

const UNLOCK_WHERE: Record<string, string> = {
  "gear-slot-1": "the gear picker on each monster card",
  "gear-slot-2": "the second gear picker on each monster card",
  "mythic-gear": "the mythic gear picker on each monster card",
  "raising-care": "each monster's Care button",
  eggs: "the Incubator panel",
  "trait-grid": "each monster's details",
  "trait-grid-4x4": "each monster's details",
  "star-ranks": "each monster's details",
  "area-rotation": "the Rotation board (and the Calendar tab)",
  "legendary-dens": "the den panels on open areas",
  relics: "the relic picker when you enter a tourney",
};
