import { useState } from "react";
import { content } from "../content";
import { buildingCost, buildingDef, upgradeBuilding, buildingAvailable } from "../engine/buildings";
import {
  EXPEDITION_HOURS,
  EXPEDITION_PARTY_MAX,
  destinationOpen,
  expeditionPreview,
  expeditionProblem,
  expeditionSlots,
  expeditionsUnlocked,
  recallExpedition,
  startExpedition,
} from "../engine/expeditions";
import { displayName } from "../engine/state";
import { busyUids } from "../engine/world";
import { MonsterPicker } from "./MonsterPicker";
import { useNow } from "./useNow";
import type { Game } from "./useGame";
import { ConfirmButton } from "./ConfirmButton";
import { Info, Term } from "./Info";

function left(ms: number) {
  const m = Math.max(0, Math.ceil(ms / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

/** Expeditions: long trips for small parties, finishing offline. */
export function ExpeditionsView({ game }: { game: Game }) {
  const state = game.state!;
  const now = useNow(10_000);
  const [dest, setDest] = useState("");
  const [team, setTeam] = useState<string[]>([]);
  const [hours, setHours] = useState<number>(8);
  if (!expeditionsUnlocked(state)) {
    return (
      <section>
        <h2>Expeditions</h2>
        <p className="hint">🔒 Expeditions open with the Gold Rush Open: Mother Lode Final.</p>
      </section>
    );
  }
  const busy = busyUids(state);
  const free = state.roster.filter((m) => !busy.has(m.uid)).sort((a, b) => b.level - a.level);
  const slots = expeditionSlots(state);
  const preview = dest && team.length ? expeditionPreview(state, content, dest, team, hours) : null;
  const problem = dest ? expeditionProblem(state, content, dest, team, hours) : "Pick a destination.";
  const camperCost = buildingCost(state, "camper");

  return (
    <section>
      <h2>Expeditions <Info id="expedition" /></h2>
      <p className="hint">
        Send 1 to {EXPEDITION_PARTY_MAX} monsters that aren't scouting on a long trip. They come home on their own, even while the game is closed, with
        gold, XP, rare materials, charms and eggs. Stronger parties and longer trips bring back more. Monsters away can't scout, fuse or enter tourneys.
      </p>
      <h3>Out now ({state.expeditions.active.length}/{slots})</h3>
      {state.expeditions.active.length === 0 && <p className="hint">No one is away.</p>}
      {state.expeditions.active.map((x) => {
        const d = content.expeditions.get(x.destination);
        const total = x.returnAt - x.startedAt;
        return (
          <div key={x.id} className="expedition">
            <strong>{d?.name}</strong> · {x.members.map((u) => { const m = state.roster.find((r) => r.uid === u); return m ? displayName(content, m) : u; }).join(", ")}
            <div className="bar"><div style={{ width: `${Math.min(100, ((now - x.startedAt) / total) * 100)}%` }} /></div>
            <div className="row small">
              <span className="hint">{x.returnAt <= now ? "Coming up the drive…" : `Back in ${left(x.returnAt - now)}`}</span>
              <ConfirmButton
                question="Call them home now? They bring back nothing."
                confirmLabel="Call home"
                onConfirm={() => game.act((s, t) => recallExpedition(s, content, x.id, t))}
              >
                Call home early (no rewards)
              </ConfirmButton>
            </div>
          </div>
        );
      })}
      {buildingAvailable(state, "camper") && camperCost !== null && (
        <p className="hint">
          {buildingDef("camper").name}: {buildingDef("camper").describe(state.buildings.camper + 1)}{" "}
          <button disabled={state.gold < camperCost} onClick={() => game.act((s, t) => upgradeBuilding(s, "camper", t))}>Buy for {camperCost} gold</button>
        </p>
      )}

      <h3>Plan a trip</h3>
      <div className="dest-list">
        {content.bundle.expeditions.map((d) => {
          const open = destinationOpen(state, d);
          return (
            <button
              key={d.id}
              className={`dest ${open ? "" : "locked"} ${dest === d.id ? "selected" : ""}`}
              disabled={!open}
              aria-pressed={dest === d.id}
              onClick={() => setDest(d.id)}
              style={{ textAlign: "left" }}
            >
              <span className="dest-name">{open ? "" : "🔒 "}{d.name}{dest === d.id ? " ✓" : ""}</span>
              <span className="hint">Recommended power {d.power.toLocaleString()}</span>
              <span className="flavor">{d.description}</span>
            </button>
          );
        })}
      </div>
      <MonsterPicker monsters={free} selected={team} max={EXPEDITION_PARTY_MAX} onChange={setTeam} />
      <div className="row">
        <select value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label="Trip length">
          {EXPEDITION_HOURS.map((h) => <option key={h} value={h}>{h} hours</option>)}
        </select>
        <button
          className="active"
          disabled={!!problem}
          onClick={() => {
            const ok = game.act((s, t) => ({ state: startExpedition(s, content, dest, team, hours, t), result: true }));
            if (ok) setTeam([]);
          }}
        >
          Set out
        </button>
      </div>
      {preview && (
        <p className="meta">
          Party <Term id="power">power</Term> {preview.power.toLocaleString()} ({Math.round(preview.ratio * 100)}% of recommended) · about {preview.gold.toLocaleString()} gold,{" "}
          {preview.xp.toLocaleString()} XP and {preview.finds.toFixed(1)} finds
        </p>
      )}
      {problem && dest && team.length > 0 && <p className="hint">{problem}</p>}

      {state.expeditions.log.length > 0 && (
        <>
          <h3>Recent returns</h3>
          <ul className="feed-list">
            {state.expeditions.log.map((r, i) => (
              <li key={i}>
                <strong>{content.expeditions.get(r.destination)?.name}</strong>: {r.gold} gold, {r.xp} XP
                {Object.keys(r.items).length ? `, ${Object.entries(r.items).map(([id, n]) => `${content.items.get(id)?.name ?? id} × ${n}`).join(", ")}` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
