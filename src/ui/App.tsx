import { Suspense, lazy, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useGame } from "./useGame";
import { content } from "../content";
import { RanchView } from "./RanchView";
import { CheckInModal } from "./CheckInModal";
import { activeEvents } from "../engine/events";
import { useNow } from "./useNow";
import { seasonsUnlocked } from "../engine/seasons";
import { CHAMPION_TITLE, isChampion } from "../engine/liberty";
import { visibleGroups, tabDef, type Group, type Tab } from "./tabs";
import { groupBadges, tabBadges } from "./badges";
import { updatePrefs, usePrefs, prefsWereStored } from "./prefs";
import { syncCards } from "./onboarding";
import { tabForUnlock } from "./tabs";
import { GuidePanel, UnlockCardPanel } from "./Onboarding";
import { LiveRegion } from "./announce";
import { Info } from "./Info";
import { ErrorBoundary } from "./ErrorBoundary";
import { GAME_TITLE, logoSvg } from "./brand";

const LOGO = logoSvg();

// Every tab but the Ranch loads on demand (and is prefetched once the game is up).
const views = {
  areas: () => import("./AreasView").then((m) => ({ default: m.AreasView })),
  fusion: () => import("./FusionView").then((m) => ({ default: m.FusionView })),
  shop: () => import("./ShopView").then((m) => ({ default: m.ShopView })),
  workshop: () => import("./WorkshopView").then((m) => ({ default: m.WorkshopView })),
  gear: () => import("./GearView").then((m) => ({ default: m.GearView })),
  expeditions: () => import("./ExpeditionsView").then((m) => ({ default: m.ExpeditionsView })),
  quests: () => import("./QuestView").then((m) => ({ default: m.QuestView })),
  tourneys: () => import("./TourneyView").then((m) => ({ default: m.TourneyView })),
  postgame: () => import("./PostGameView").then((m) => ({ default: m.PostGameView })),
  seasons: () => import("./SeasonsView").then((m) => ({ default: m.SeasonsView })),
  calendar: () => import("./CalendarView").then((m) => ({ default: m.CalendarView })),
  guide: () => import("./FieldGuideView").then((m) => ({ default: m.FieldGuideView })),
  help: () => import("./GlossaryView").then((m) => ({ default: m.GlossaryView })),
  save: () => import("./SaveView").then((m) => ({ default: m.SaveView })),
  lab: () => import("./BattleLabView").then((m) => ({ default: m.BattleLabView })),
};

const AreasView = lazy(views.areas);
const FusionView = lazy(views.fusion);
const ShopView = lazy(views.shop);
const WorkshopView = lazy(views.workshop);
const GearView = lazy(views.gear);
const ExpeditionsView = lazy(views.expeditions);
const QuestView = lazy(views.quests);
const TourneyView = lazy(views.tourneys);
const PostGameView = lazy(views.postgame);
const SeasonsView = lazy(views.seasons);
const CalendarView = lazy(views.calendar);
const FieldGuideView = lazy(views.guide);
const GlossaryView = lazy(views.help);
const SaveView = lazy(views.save);
const BattleLabView = lazy(views.lab);

/** Arrow-key navigation inside a tablist (automatic activation). */
function onTabKeys(e: KeyboardEvent<HTMLElement>, ids: string[], current: string, select: (id: string) => void) {
  const i = ids.indexOf(current);
  let next = -1;
  if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % ids.length;
  else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + ids.length) % ids.length;
  else if (e.key === "Home") next = 0;
  else if (e.key === "End") next = ids.length - 1;
  if (next < 0) return;
  e.preventDefault();
  select(ids[next]!);
  const list = e.currentTarget;
  requestAnimationFrame(() => list.querySelector<HTMLElement>(`[data-id="${ids[next]}"]`)?.focus());
}

export function App() {
  const game = useGame();
  const [tab, setTabRaw] = useState<Tab>("ranch");
  const [lastInGroup, setLastInGroup] = useState<Partial<Record<Group, Tab>>>({});
  const now = useNow(60_000);
  const prefs = usePrefs();
  const panel = useRef<HTMLDivElement>(null);
  const state = game.state;

  const setTab = (t: Tab) => {
    setTabRaw(t);
    setLastInGroup((m) => ({ ...m, [tabDef(t).group]: t }));
    game.setNotice(null);
  };

  // "New system" cards: queue every unlock gained since this save was first seen.
  useEffect(() => {
    if (!state) return;
    updatePrefs((p) => {
      const cards = syncCards(p.cards, state, Date.now(), (id) => content.unlocks.has(id));
      return cards === p.cards ? p : { ...p, cards };
    });
  }, [state?.createdAt, state?.unlocks.length]);

  // Players who were already playing before the guide existed don't get it pushed on them.
  useEffect(() => {
    if (state && !prefsWereStored && state.clearedTourneys.length > 0) updatePrefs((p) => ({ ...p, guide: { done: true, step: 0 } }));
    // Start "came back since" badges from now, so returns logged before this build don't count as new.
    if (state) updatePrefs((p) => (p.seen.expeditions === undefined ? { ...p, seen: { ...p.seen, expeditions: Date.now() } } : p));
  }, [state === null]);

  // Remember when each tab was last looked at (for "came back since" badges).
  const latestReturn = state?.expeditions.log[0]?.at ?? 0;
  useEffect(() => {
    if (state) updatePrefs((p) => ({ ...p, seen: { ...p.seen, [tab]: Date.now() } }));
  }, [tab, latestReturn, state === null]);

  // Prefetch the other tabs once the game is up, so switching is instant.
  useEffect(() => {
    if (!state) return;
    const idle = (window as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    // A failed prefetch is harmless: the tab tries again when opened, behind an error boundary.
    idle(() => Object.values(views).forEach((load) => void load().catch(() => undefined)));
  }, [state === null]);

  if (game.error) return <main className="app"><p className="error">Could not load your save: {game.error}</p></main>;
  if (!state) return <main className="app"><p>Loading…</p></main>;

  const groups = visibleGroups(state);
  const visible = groups.flatMap((g) => g.tabs.map((t) => t.id));
  const current: Tab = visible.includes(tab) ? tab : "ranch";
  const group = tabDef(current).group;
  const groupTabs = groups.find((g) => g.id === group)?.tabs ?? [];
  const newCards = new Set(prefs.cards.queue.filter((id) => content.unlocks.has(id)).map(tabForUnlock));
  const badges = tabBadges(state, content, now, { seen: prefs.seen, newCards });
  const gBadges = groupBadges(badges);
  const selectGroup = (g: string) => {
    const tabs = groups.find((x) => x.id === g)?.tabs ?? [];
    const remembered = lastInGroup[g as Group];
    setTab(remembered && tabs.some((t) => t.id === remembered) ? remembered : tabs[0]!.id);
  };
  const floating = !prefs.guide.done || prefs.cards.queue.length > 0;

  return (
    <main className={`app ${floating ? "has-floater" : ""}`}>
      <a className="skip-link" href="#panel" onClick={(e) => { e.preventDefault(); panel.current?.focus(); }}>Skip to content</a>
      <header className="topbar">
        <h1 className="brand">
          <span className="brand-logo" aria-hidden="true" dangerouslySetInnerHTML={{ __html: LOGO }} />
          <span className="brand-name">{GAME_TITLE}</span>
        </h1>
        <div className="topbar-info">
          {isChampion(state) && <span className="champion">🏆 {CHAMPION_TITLE}</span>}
          {seasonsUnlocked(state) && <span className="season">🎬 Season {state.season.number}</span>}
          <span className="gold"><span aria-hidden="true">💰</span><span className="sr-only">Gold:</span> {state.gold.toLocaleString()}</span>
        </div>
      </header>
      <nav className="tabs" aria-label="Game screens" data-guide="tabbar">
        <div className="tab-groups" role="tablist" aria-label="Sections" onKeyDown={(e) => onTabKeys(e, groups.map((g) => g.id), group, selectGroup)}>
          {groups.map((g) => (
            <button
              key={g.id}
              id={`group-${g.id}`}
              data-id={g.id}
              role="tab"
              aria-selected={g.id === group}
              aria-controls="subtabs"
              tabIndex={g.id === group ? 0 : -1}
              className={`group-tab ${g.id === group ? "active" : ""}`}
              onClick={() => selectGroup(g.id)}
            >
              <span aria-hidden="true" className="group-icon">{g.icon}</span> <span className="group-label">{g.label}</span>
              {gBadges[g.id] && <span className="tab-dot" title={gBadges[g.id]}><span className="sr-only">, {gBadges[g.id]}</span></span>}
            </button>
          ))}
        </div>
        <div id="subtabs" className="subtabs" role="tablist" aria-labelledby={`group-${group}`} onKeyDown={(e) => onTabKeys(e, groupTabs.map((t) => t.id), current, (id) => setTab(id as Tab))}>
          {groupTabs.map((t) => (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              data-id={t.id}
              role="tab"
              aria-selected={t.id === current}
              aria-controls="panel"
              tabIndex={t.id === current ? 0 : -1}
              className={t.id === current ? "active" : ""}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {badges[t.id] && <span className="tab-dot" title={badges[t.id]}><span className="sr-only">, {badges[t.id]}</span></span>}
            </button>
          ))}
        </div>
      </nav>
      {activeEvents(state, content, now).map((ev) => (
        <p key={ev.id} className="event-banner">{ev.emoji} <strong>{ev.name}:</strong> {ev.banner}</p>
      ))}
      {game.notice && (
        <div className="error notice" role="alert">
          <span>{game.notice}</span>
          <button type="button" className="close" aria-label="Dismiss message" onClick={() => game.setNotice(null)}>✕</button>
        </div>
      )}
      <div id="panel" ref={panel} role="tabpanel" aria-labelledby={`tab-${current}`} tabIndex={-1} className="panel-root">
        <ErrorBoundary resetKey={current}>
        <Suspense fallback={<p className="hint">Loading…</p>}>
          {current === "ranch" && <RanchView game={game} />}
          {current === "areas" && <AreasView game={game} />}
          {current === "fusion" && <FusionView game={game} />}
          {current === "shop" && <ShopView game={game} />}
          {current === "workshop" && <WorkshopView game={game} />}
          {current === "gear" && <GearView game={game} />}
          {current === "expeditions" && <ExpeditionsView game={game} />}
          {current === "quests" && <QuestView game={game} />}
          {current === "tourneys" && <TourneyView game={game} />}
          {current === "postgame" && <PostGameView game={game} />}
          {current === "seasons" && <SeasonsView game={game} />}
          {current === "calendar" && <CalendarView game={game} />}
          {current === "guide" && <FieldGuideView game={game} />}
          {current === "help" && <GlossaryView />}
          {current === "lab" && <BattleLabView />}
          {current === "save" && <SaveView game={game} />}
        </Suspense>
        </ErrorBoundary>
      </div>
      {!game.checkIn && <GuidePanel onGo={setTab} />}
      {!game.checkIn && <UnlockCardPanel onGo={setTab} />}
      {game.checkIn && <CheckInModal summary={game.checkIn} onClose={game.dismissCheckIn} />}
      <LiveRegion />
      <footer className="hint footer">
        Tap any dotted word or <Info id="offline" label="offline progress" /> for help. The game keeps playing while you're away.
      </footer>
    </main>
  );
}
