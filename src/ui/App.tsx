import { useState } from "react";
import { useGame } from "./useGame";
import { RanchView } from "./RanchView";
import { FieldGuideView } from "./FieldGuideView";
import { SaveView } from "./SaveView";
import { BattleLabView } from "./BattleLabView";

type Tab = "ranch" | "guide" | "lab" | "save";

export function App() {
  const game = useGame();
  const [tab, setTab] = useState<Tab>("ranch");

  if (game.error) return <main className="app"><p className="error">Could not load your save: {game.error}</p></main>;
  if (!game.state) return <main className="app"><p>Loading…</p></main>;

  return (
    <main className="app">
      <header className="topbar">
        <h1>MonsterTaming</h1>
        <span className="gold">💰 {game.state.gold}</span>
      </header>
      <nav className="tabs">
        <button className={tab === "ranch" ? "active" : ""} onClick={() => setTab("ranch")}>Ranch</button>
        <button className={tab === "guide" ? "active" : ""} onClick={() => setTab("guide")}>Field Guide (dev)</button>
        <button className={tab === "lab" ? "active" : ""} onClick={() => setTab("lab")}>Battle Lab (dev)</button>
        <button className={tab === "save" ? "active" : ""} onClick={() => setTab("save")}>Save</button>
      </nav>
      {tab === "ranch" && <RanchView state={game.state} />}
      {tab === "guide" && <FieldGuideView />}
      {tab === "lab" && <BattleLabView />}
      {tab === "save" && <SaveView game={game} />}
    </main>
  );
}
