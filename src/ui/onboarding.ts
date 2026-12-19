import type { Tab } from "./tabs";

/**
 * Pure logic for the first-run guide and the one-time "new system" cards. The stores live in
 * localStorage (see prefs.ts), not in the save, so no save version bump is needed.
 */

/** One step of the first-run guide. `target` is a data-guide attribute on the real UI. */
export interface GuideStep {
  title: string;
  text: string;
  tab: Tab;
  target?: string;
}

export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    title: "Meet your starter",
    text: "This is your first monster. It's locked so it can't be released by accident. Tap Details on its card to see its stats; every dotted term has a tap-for-help popup.",
    tab: "ranch",
    target: "starter",
  },
  {
    title: "Send out a scouting party",
    text: "Pick monsters in an area and press Send party. The party battles a wild group about once a minute all on its own, earning XP, gold and items. You never have to click a fight.",
    tab: "areas",
    target: "area",
  },
  {
    title: "Taming happens on its own",
    text: "After a win, a wild monster sometimes asks to join. New recruits land on your ranch and show up in Ranch news, and the Field Guide records every species you've owned.",
    tab: "ranch",
    target: "news",
  },
  {
    title: "Tourneys are the gates",
    text: "The Backyard Brawl is the first gate. Tourneys are always entered by hand: choose a team, press Enter, and they fight every round back to back with no healing. Clearing tiers unlocks new systems.",
    tab: "tourneys",
    target: "tourney",
  },
  {
    title: "It keeps playing while you're away",
    text: "Close the tab whenever you like. Parties keep battling for up to 8 hours, eggs hatch and expeditions come home, and a summary greets you when you're back.",
    tab: "ranch",
  },
  {
    title: "Help is always close",
    text: "Tabs are grouped along the top; a dot on a tab means something is ready for you. Help & Glossary explains every term, and you can replay this guide from Save & Settings.",
    tab: "help",
    target: "tabbar",
  },
];

export interface GuideProgress {
  /** True once finished or skipped; the guide only starts again from Save & Settings. */
  done: boolean;
  step: number;
}

export const NEW_GUIDE: GuideProgress = { done: false, step: 0 };

export function guideNext(g: GuideProgress): GuideProgress {
  return g.step + 1 >= GUIDE_STEPS.length ? { done: true, step: 0 } : { done: false, step: g.step + 1 };
}

export function guideBack(g: GuideProgress): GuideProgress {
  return { done: false, step: Math.max(0, g.step - 1) };
}

/** One card that was queued, with when it was gained (for the What's new list). */
export interface CardEntry {
  id: string;
  at: number;
}

export interface CardStore {
  /** The save these records belong to (its createdAt); another save means a new baseline. */
  save: number | null;
  /** Unlocks already accounted for: the baseline when tracking began, plus every card queued since. */
  known: string[];
  /** Cards still waiting to be shown, oldest first. */
  queue: string[];
  /** Every card ever queued for this save, newest first. */
  history: CardEntry[];
}

export const EMPTY_CARDS: CardStore = { save: null, known: [], queue: [], history: [] };

/**
 * Brings the card store up to date with the save. The first time a save is seen (a new game, an
 * import, or an old save meeting this feature) its current unlocks become the baseline and get no
 * cards. After that each newly owned unlock is queued once. Unlock ids the UI doesn't know
 * (`isKnown` false) are skipped. Returns the same object when nothing changed.
 */
export function syncCards(
  store: CardStore,
  save: { createdAt: number; unlocks: readonly string[] },
  now: number,
  isKnown: (id: string) => boolean = () => true,
): CardStore {
  if (store.save !== save.createdAt) return { save: save.createdAt, known: [...save.unlocks], queue: [], history: [] };
  const fresh = save.unlocks.filter((id) => !store.known.includes(id));
  if (fresh.length === 0) return store;
  const shown = fresh.filter(isKnown);
  return {
    save: store.save,
    known: [...store.known, ...fresh],
    queue: [...store.queue, ...shown],
    history: [...shown.map((id) => ({ id, at: now })).reverse(), ...store.history],
  };
}

/** The card to show now, or null. */
export function currentCard(store: CardStore): string | null {
  return store.queue[0] ?? null;
}

/** Dismisses one card (it stays in the history). */
export function dismissCard(store: CardStore, id: string): CardStore {
  return store.queue.includes(id) ? { ...store, queue: store.queue.filter((q) => q !== id) } : store;
}

export function dismissAllCards(store: CardStore): CardStore {
  return store.queue.length ? { ...store, queue: [] } : store;
}
