import { useState } from "react";
import { useGame } from "./useGame";
import { content } from "../content";
import { RanchView } from "./RanchView";
import { AreasView } from "./AreasView";
import { FusionView } from "./FusionView";
import { TourneyView } from "./TourneyView";
import { FieldGuideView } from "./FieldGuideView";
import { BattleLabView } from "./BattleLabView";
import { SaveView } from "./SaveView";
import { CheckInModal } from "./CheckInModal";
import { ShopView } from "./ShopView";
import { fusionUnlocked } from "../engine/fusion";
import { shopOpen } from "../engine/shop";
import { craftingUnlocked } from "../engine/crafting";
import { questsUnlocked } from "../engine/quests";
import { WorkshopView } from "./WorkshopView";
import { QuestView } from "./QuestView";
import { GearView } from "./GearView";
import { ExpeditionsView } from "./ExpeditionsView";
import { enhanceUnlocked } from "../engine/gear";
import { expeditionsUnlocked } from "../engine/expeditions";
import { activeEvents } from "../engine/events";
import { useNow } from "./useNow";
import { SeasonsView } from "./SeasonsView";
import { seasonsUnlocked } from "../engine/seasons";
import { PostGameView } from "./PostGameView";
import { CalendarView } from "./CalendarView";
import { CHAMPION_TITLE, isChampion, postGameUnlocked } from "../engine/liberty";
import { calendarUnlocked } from "../engine/calendar";

type Tab = "ranch" | "areas" | "fusion" | "shop" | "workshop" | "gear" | "expeditions" | "quests" | "tourneys" | "postgame" | "seasons" | "calendar" | "guide" | "lab" | "save";

export function App() {
  const game = useGame();
  const [tab, setTab] = useState<Tab>("ranch");
  const now = useNow(60_000);

  if (game.error) return <main className="app"><p className="error">Could not load your save: {game.error}</p></main>;
  if (!game.state) return <main className="app"><p>Loading…</p></main>;

  const tabs: [Tab, string][] = [
    ["ranch", "Ranch"],
    ["areas", "Areas"],
    ["fusion", fusionUnlocked(game.state) ? "Fusion" : "Fusion 🔒"],
    ["shop", shopOpen(game.state) ? "Shop & Upgrades" : "Shop 🔒"],
    ["workshop", craftingUnlocked(game.state) ? "Workshop" : "Workshop 🔒"],
    ["gear", enhanceUnlocked(game.state) ? "Gear" : "Gear 🔒"],
    ["expeditions", expeditionsUnlocked(game.state) ? "Expeditions" : "Expeditions 🔒"],
    ["quests", questsUnlocked(game.state) ? "Quests" : "Quests 🔒"],
    ["tourneys", "Tourneys"],
    ["postgame", postGameUnlocked(game.state) ? "Post-game" : "Post-game 🔒"],
    ["seasons", seasonsUnlocked(game.state) ? "Seasons" : "Seasons 🔒"],
    ["calendar", calendarUnlocked(game.state) ? "Calendar" : "Calendar 🔒"],
    ["guide", "Field Guide"],
    ["lab", "Battle Lab (dev)"],
    ["save", "Save"],
  ];

  return (
    <main className="app">
      <header className="topbar">
        <h1>MonsterTaming</h1>
        {isChampion(game.state) && <span className="champion" title={`Won the Liberty League Finals: National Championship on ${new Date(game.state.liberty.championAt!).toLocaleDateString()}`}>🏆 {CHAMPION_TITLE}</span>}
        {seasonsUnlocked(game.state) && <span className="season" title="Current Season">🎬 Season {game.state.season.number}</span>}
        <span className="gold">💰 {game.state.gold}</span>
      </header>
      <nav className="tabs">
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? "active" : ""} onClick={() => { setTab(id); game.setNotice(null); }}>{label}</button>
        ))}
      </nav>
      {activeEvents(game.state, content, now).map((ev) => (
        <p key={ev.id} className="event-banner" role="status">{ev.emoji} <strong>{ev.name}:</strong> {ev.banner}</p>
      ))}
      {game.notice && <p className="error notice" onClick={() => game.setNotice(null)}>{game.notice}</p>}
      {tab === "ranch" && <RanchView game={game} />}
      {tab === "areas" && <AreasView game={game} />}
      {tab === "fusion" && <FusionView game={game} />}
      {tab === "shop" && <ShopView game={game} />}
      {tab === "workshop" && <WorkshopView game={game} />}
      {tab === "gear" && <GearView game={game} />}
      {tab === "expeditions" && <ExpeditionsView game={game} />}
      {tab === "quests" && <QuestView game={game} />}
      {tab === "tourneys" && <TourneyView game={game} />}
      {tab === "postgame" && <PostGameView game={game} />}
      {tab === "seasons" && <SeasonsView game={game} />}
      {tab === "calendar" && <CalendarView game={game} />}
      {tab === "guide" && <FieldGuideView game={game} />}
      {tab === "lab" && <BattleLabView />}
      {tab === "save" && <SaveView game={game} />}
      {game.checkIn && <CheckInModal summary={game.checkIn} onClose={game.dismissCheckIn} />}
    </main>
  );
}
