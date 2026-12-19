import { content } from "../src/content";
import { createNewGame, type GameState } from "../src/engine/state";
import { dayNumber } from "../src/engine/rotation";
import { activeDens } from "../src/engine/dens";
import { currentCupWeek } from "../src/engine/cups";
import { marathonDay } from "../src/engine/marathon";
import {
  denOpenBadge,
  eggsReadyBadge,
  expeditionBackBadge,
  freePartyBadge,
  groupBadges,
  postGameBadge,
  questsBadge,
  tabBadges,
} from "../src/ui/badges";
import { EMPTY_CARDS, GUIDE_STEPS, NEW_GUIDE, currentCard, dismissAllCards, dismissCard, guideBack, guideNext, syncCards } from "../src/ui/onboarding";
import { TABS, TAB_IDS, tabForUnlock, visibleGroups, visibleTabs } from "../src/ui/tabs";

/** A Monday in mid-January, outside every event window. */
const T0 = new Date(2027, 0, 11, 15, 0, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;

const fresh = (): GameState => createNewGame(content, "ui-selectors", T0);
const withUnlocks = (s: GameState, ...ids: string[]): GameState => ({ ...s, unlocks: [...s.unlocks, ...ids] });

describe("tab bar", () => {
  it("shows only the always-open tabs on a new game, grouped", () => {
    const s = fresh();
    expect(visibleTabs(s).map((t) => t.id)).toEqual(["ranch", "guide", "areas", "tourneys", "help", "save", "lab"]);
    expect(visibleGroups(s).map((g) => g.id)).toEqual(["ranch", "world", "battle", "meta"]);
  });

  it("shows a system's tab once its unlock is owned", () => {
    const s = withUnlocks(fresh(), "fusion-same-family", "expeditions");
    const ids = visibleTabs(s).map((t) => t.id);
    expect(ids).toContain("fusion");
    expect(ids).toContain("expeditions");
    expect(visibleGroups(s).map((g) => g.id)).toContain("craft");
  });

  it("maps every unlock in content to a real tab", () => {
    for (const u of content.bundle.unlocks) expect(TAB_IDS).toContain(tabForUnlock(u.id));
    expect(tabForUnlock("area-subway")).toBe("areas");
    expect(tabForUnlock("league-7")).toBe("tourneys");
    expect(tabForUnlock("triple-fusion")).toBe("fusion");
    expect(TABS.length).toBe(TAB_IDS.length);
  });
});

describe("badge selectors", () => {
  it("flags a free scouting party slot until a party is out", () => {
    const s = fresh();
    expect(freePartyBadge(s)).toMatch(/party slot/);
    const out = { ...s, parties: [{ id: "p1", area: "area-backyard", members: [s.roster[0]!.uid], nextAt: T0, battles: 0, wins: 0 }] };
    expect(freePartyBadge(out)).toBeNull();
  });

  it("flags eggs only with the incubator unlocked and a slot free", () => {
    let s = fresh();
    s = { ...s, inventory: { ...s.inventory, "cooler-egg": 1 } };
    expect(eggsReadyBadge(s, content)).toBeNull();
    s = withUnlocks(s, "eggs");
    expect(eggsReadyBadge(s, content)).toMatch(/Egg/);
    const full = { ...s, incubator: [{ egg: "cooler-egg", placedAt: T0, hatchAt: T0 + DAY }] };
    expect(eggsReadyBadge(full, content)).toBeNull();
    expect(eggsReadyBadge({ ...s, inventory: { kibble: 3 } }, content)).toBeNull();
  });

  it("flags expeditions that came back after the tab was last seen", () => {
    let s = withUnlocks(fresh(), "expeditions");
    expect(expeditionBackBadge(s, 0)).toBeNull();
    s = { ...s, expeditions: { active: [], log: [{ destination: "grandmas-attic", at: T0 + 1000, members: [], gold: 10, xp: 1, items: {} }] } };
    expect(expeditionBackBadge(s, T0)).toBe("1 expedition back");
    expect(expeditionBackBadge(s, T0 + 2000)).toBeNull();
    expect(expeditionBackBadge({ ...s, unlocks: [] }, T0)).toBeNull();
    // Before the tab has ever been seen (first visit after the update), old returns don't count.
    expect(tabBadges(s, content, T0, { seen: {}, newCards: new Set() }).expeditions).toBeUndefined();
  });

  it("flags finished quests unless auto-claim is on", () => {
    const deliver = content.bundle.quests.find((q) => q.kind !== "deliver")!;
    let s = withUnlocks(fresh(), "side-quests");
    s = { ...s, quests: { day: dayNumber(new Date(T0)), autoClaim: false, board: [{ template: deliver.id, progress: 0, claimed: false }] } };
    expect(questsBadge(s, content)).toBeNull();
    const done = { ...s, quests: { ...s.quests, board: [{ template: deliver.id, progress: 999, claimed: false }] } };
    expect(questsBadge(done, content)).toBe("1 quest ready to claim");
    expect(questsBadge({ ...done, quests: { ...done.quests, autoClaim: true } }, content)).toBeNull();
    expect(questsBadge({ ...done, quests: { ...done.quests, board: [{ template: deliver.id, progress: 999, claimed: true }] } }, content)).toBeNull();
  });

  it("flags the weekly cup and today's Marathon in the post-game", () => {
    let s = fresh();
    expect(postGameBadge(s, T0)).toBeNull();
    s = withUnlocks(s, "post-game");
    expect(postGameBadge(s, T0)).toBe("Weekly cup prize available, today's Marathon run open");
    const week = currentCupWeek(s, T0);
    const day = marathonDay(s, T0);
    const claimed = { ...s, postGame: { cup: { week, wonWeek: week }, marathon: { day, best: 3, personalBest: 3 } } };
    expect(postGameBadge(claimed, T0)).toBeNull();
    // Next week the cup opens again.
    expect(postGameBadge(claimed, T0 + 7 * DAY)).toMatch(/Weekly cup/);
  });

  it("flags open legendary dens that weren't won today", () => {
    let s = withUnlocks(fresh(), "legendary-dens", ...content.bundle.areas.map((a) => a.unlock).filter((u): u is string => !!u));
    // Find a day in the next two weeks with a den open.
    let at = T0;
    while (activeDens(s, content, at).length === 0 && at < T0 + 14 * DAY) at += DAY;
    const dens = activeDens(s, content, at);
    expect(dens.length).toBeGreaterThan(0);
    expect(denOpenBadge(s, content, at)).toMatch(/legendary den/);
    const lastWin = Object.fromEntries(dens.map((d) => [d.id, dayNumber(new Date(at))]));
    s = { ...s, dens: { ...s.dens, lastWin } };
    expect(denOpenBadge(s, content, at)).toBeNull();
    expect(denOpenBadge({ ...s, unlocks: [] }, content, at)).toBeNull();
  });

  it("collects badges per tab and rolls them up to groups", () => {
    const s = withUnlocks(fresh(), "fusion-same-family");
    const badges = tabBadges(s, content, T0, { seen: {}, newCards: new Set(["fusion"]) });
    expect(badges.areas).toMatch(/party slot/);
    expect(badges.fusion).toBe("New system unlocked");
    expect(badges.ranch).toBeUndefined();
    const groups = groupBadges(badges);
    expect(groups.world).toMatch(/^Areas:/);
    expect(groups.craft).toBe("Fusion: New system unlocked");
    expect(groups.ranch).toBeUndefined();
  });
});

describe("new system cards", () => {
  const save = { createdAt: 1, unlocks: ["area-corner-store"] };

  it("takes the current unlocks as a baseline for a save it hasn't seen", () => {
    const store = syncCards(EMPTY_CARDS, save, T0);
    expect(store).toEqual({ save: 1, known: ["area-corner-store"], queue: [], history: [] });
    expect(currentCard(store)).toBeNull();
  });

  it("queues each new unlock once, in order, and keeps a newest-first history", () => {
    let store = syncCards(EMPTY_CARDS, save, T0);
    store = syncCards(store, { createdAt: 1, unlocks: [...save.unlocks, "fusion-same-family", "gear-slot-1"] }, T0 + 5);
    expect(store.queue).toEqual(["fusion-same-family", "gear-slot-1"]);
    expect(store.history.map((h) => h.id)).toEqual(["gear-slot-1", "fusion-same-family"]);
    expect(currentCard(store)).toBe("fusion-same-family");
    // Syncing again with the same unlocks changes nothing (same object).
    const again = syncCards(store, { createdAt: 1, unlocks: [...save.unlocks, "fusion-same-family", "gear-slot-1"] }, T0 + 9);
    expect(again).toBe(store);
  });

  it("shows a dismissed card never again, but keeps it in the history", () => {
    let store = syncCards(EMPTY_CARDS, save, T0);
    store = syncCards(store, { createdAt: 1, unlocks: [...save.unlocks, "fusion-same-family", "gear-slot-1"] }, T0 + 5);
    store = dismissCard(store, "fusion-same-family");
    expect(currentCard(store)).toBe("gear-slot-1");
    store = syncCards(store, { createdAt: 1, unlocks: [...save.unlocks, "fusion-same-family", "gear-slot-1"] }, T0 + 6);
    expect(store.queue).toEqual(["gear-slot-1"]);
    store = dismissAllCards(store);
    expect(currentCard(store)).toBeNull();
    expect(store.history).toHaveLength(2);
    expect(dismissCard(store, "nope")).toBe(store);
  });

  it("skips unlock ids the UI doesn't know, without queueing them later", () => {
    let store = syncCards(EMPTY_CARDS, save, T0);
    store = syncCards(store, { createdAt: 1, unlocks: [...save.unlocks, "secret-thing", "eggs"] }, T0, (id) => id !== "secret-thing");
    expect(store.queue).toEqual(["eggs"]);
    expect(store.known).toContain("secret-thing");
  });

  it("starts a new baseline for another save (new game or import)", () => {
    let store = syncCards(EMPTY_CARDS, save, T0);
    store = syncCards(store, { createdAt: 1, unlocks: [...save.unlocks, "eggs"] }, T0);
    store = syncCards(store, { createdAt: 2, unlocks: [] }, T0);
    expect(store).toEqual({ save: 2, known: [], queue: [], history: [] });
  });
});

describe("first-run guide", () => {
  it("has 5-7 steps and walks forward and back, finishing after the last", () => {
    expect(GUIDE_STEPS.length).toBeGreaterThanOrEqual(5);
    expect(GUIDE_STEPS.length).toBeLessThanOrEqual(7);
    let g = NEW_GUIDE;
    expect(guideBack(g)).toEqual({ done: false, step: 0 });
    for (let i = 1; i < GUIDE_STEPS.length; i++) {
      g = guideNext(g);
      expect(g).toEqual({ done: false, step: i });
    }
    expect(guideBack(g).step).toBe(GUIDE_STEPS.length - 2);
    expect(guideNext(g)).toEqual({ done: true, step: 0 });
    for (const step of GUIDE_STEPS) expect(TAB_IDS).toContain(step.tab);
  });
});
