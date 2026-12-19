import { useSyncExternalStore } from "react";
import { EMPTY_CARDS, NEW_GUIDE, type CardStore, type GuideProgress } from "./onboarding";
import type { Tab } from "./tabs";

/**
 * UI-only preferences kept in localStorage (never in the save, so no save version bump): text
 * size, high contrast, the first-run guide, "new system" cards and when each tab was last seen.
 */
export const TEXT_SIZES = [100, 115, 130] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export interface Prefs {
  textSize: TextSize;
  highContrast: boolean;
  /** Little synthesized sound effects (off by default). */
  sound: boolean;
  guide: GuideProgress;
  cards: CardStore;
  seen: Partial<Record<Tab, number>>;
}

const KEY = "monstertaming:ui-prefs";
const DEFAULTS: Prefs = { textSize: 100, highContrast: false, sound: false, guide: NEW_GUIDE, cards: EMPTY_CARDS, seen: {} };

function read(): Prefs {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (!raw) return DEFAULTS;
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      textSize: TEXT_SIZES.includes(p.textSize as TextSize) ? (p.textSize as TextSize) : 100,
      highContrast: !!p.highContrast,
      sound: p.sound === true,
      guide: p.guide && typeof p.guide.step === "number" ? p.guide : NEW_GUIDE,
      cards: p.cards && Array.isArray(p.cards.queue) && Array.isArray(p.cards.known) && Array.isArray(p.cards.history) ? p.cards : EMPTY_CARDS,
      seen: p.seen && typeof p.seen === "object" ? p.seen : {},
    };
  } catch {
    return DEFAULTS;
  }
}

/** False on the first visit since UI preferences existed (used to skip the guide for players already underway). */
export const prefsWereStored = (() => {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
})();

let current = read();
const listeners = new Set<() => void>();

export function getPrefs(): Prefs {
  return current;
}

export function updatePrefs(fn: (p: Prefs) => Prefs) {
  const next = fn(current);
  if (next === current) return;
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Private mode or full storage: the preference still applies for this visit.
  }
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs);
}

/** Applies text size and high contrast to the document root. */
export function applyDisplayPrefs(p: Prefs) {
  const root = document.documentElement;
  root.style.fontSize = p.textSize === 100 ? "" : `${p.textSize}%`;
  root.classList.toggle("high-contrast", p.highContrast);
}
