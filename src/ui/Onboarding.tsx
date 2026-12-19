import { useEffect, useRef } from "react";
import { content } from "../content";
import { announce } from "./announce";
import { GUIDE_STEPS, currentCard, dismissAllCards, dismissCard, guideBack, guideNext } from "./onboarding";
import { updatePrefs, usePrefs } from "./prefs";
import { groupDef, tabDef, tabForUnlock, unlockWhere, type Tab } from "./tabs";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Outlines the guide's target element once it exists (tabs load lazily, so it may take a moment). */
function useHighlight(target: string | undefined, key: number) {
  useEffect(() => {
    if (!target) return;
    let el: Element | null = null;
    let tries = 0;
    const find = () => {
      el = document.querySelector(`[data-guide="${target}"]`);
      if (el) {
        el.classList.add("guide-target");
        el.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
      } else if (tries++ < 30) timer = window.setTimeout(find, 100);
    };
    let timer = window.setTimeout(find, 0);
    return () => {
      window.clearTimeout(timer);
      el?.classList.remove("guide-target");
    };
  }, [target, key]);
}

/**
 * The first-run guide: a small card pinned to the bottom of the screen, never a blocking modal, so
 * the idle loop and every control stay usable. Next and Back move to the step's tab.
 */
export function GuidePanel({ onGo }: { onGo: (tab: Tab) => void }) {
  const { guide } = usePrefs();
  const step = GUIDE_STEPS[guide.step] ?? GUIDE_STEPS[0]!;
  useHighlight(guide.done ? undefined : step.target, guide.step);
  if (guide.done) return null;
  const last = guide.step === GUIDE_STEPS.length - 1;
  const go = (next: typeof guide) => {
    updatePrefs((p) => ({ ...p, guide: next }));
    if (!next.done) onGo(GUIDE_STEPS[next.step]!.tab);
  };
  return (
    <aside className="floater guide" aria-labelledby="guide-title">
      <p className="floater-kicker">
        Getting started · step {guide.step + 1} of {GUIDE_STEPS.length}
      </p>
      <h2 id="guide-title">{step.title}</h2>
      <p>{step.text}</p>
      <div className="row small">
        {guide.step > 0 && <button type="button" onClick={() => go(guideBack(guide))}>Back</button>}
        <button type="button" className="active" onClick={() => go(guideNext(guide))}>
          {last ? "Done" : "Next"}
        </button>
        {guide.step === 0 && <button type="button" onClick={() => onGo(step.tab)}>Show me</button>}
        {!last && (
          <button type="button" className="link" onClick={() => updatePrefs((p) => ({ ...p, guide: { done: true, step: 0 } }))}>
            Skip guide
          </button>
        )}
      </div>
    </aside>
  );
}

/** Where an unlock lives, as a sentence. */
export function unlockLocation(id: string): string {
  const tab = tabDef(tabForUnlock(id));
  const where = unlockWhere(id);
  return `Find it in ${groupDef(tab.group).label} › ${tab.label}${where ? `, in ${where}` : ""}.`;
}

/** The one-time "new system" card for the oldest undismissed unlock. Shown after the guide. */
export function UnlockCardPanel({ onGo }: { onGo: (tab: Tab) => void }) {
  const prefs = usePrefs();
  const id = currentCard(prefs.cards);
  const announced = useRef<string | null>(null);
  const unlock = id ? content.unlocks.get(id) : undefined;
  useEffect(() => {
    if (unlock && announced.current !== unlock.id && prefs.guide.done) {
      announced.current = unlock.id;
      announce(`New system unlocked: ${unlock.name}.`);
    }
  }, [unlock, prefs.guide.done]);
  if (!prefs.guide.done || !id || !unlock) return null;
  const more = prefs.cards.queue.length - 1;
  const tab = tabForUnlock(id);
  return (
    <aside className="floater unlock-card" aria-labelledby="unlock-title">
      <p className="floater-kicker">🆕 New system{more > 0 ? ` · ${more} more after this` : ""}</p>
      <h2 id="unlock-title">{unlock.name}</h2>
      <p>{unlock.description}</p>
      <p className="hint">{unlockLocation(id)}</p>
      <div className="row small">
        <button
          type="button"
          className="active"
          onClick={() => {
            onGo(tab);
            updatePrefs((p) => ({ ...p, cards: dismissCard(p.cards, id) }));
          }}
        >
          Take me there
        </button>
        <button type="button" onClick={() => updatePrefs((p) => ({ ...p, cards: dismissCard(p.cards, id) }))}>
          Got it
        </button>
        {more > 0 && (
          <button type="button" className="link" onClick={() => updatePrefs((p) => ({ ...p, cards: dismissAllCards(p.cards) }))}>
            Dismiss all
          </button>
        )}
      </div>
    </aside>
  );
}
