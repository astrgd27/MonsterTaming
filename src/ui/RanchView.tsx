import { awayUids } from "../engine/expeditions";
import { useState } from "react";
import { content } from "../content";
import { careUnlocked, toggleAutoFeed } from "../engine/care";
import { evolutionBranches, evolutionUnlocked } from "../engine/evolution";
import { careAverage, careMultiplier } from "../engine/state";
import { IncubatorPanel } from "./IncubatorPanel";
import { MonsterDetail } from "./MonsterDetail";
import { equipGear, equipMythicGear, gearUnlocked, isMythicGear, mythicGearUnlocked, openGearSlots, setBonus } from "../engine/gear";
import { bagChoices, gearName, pieceText, setBonusText } from "./gearText";
import { xpToNext } from "../engine/leveling";
import { rosterLimit } from "../engine/buildings";
import { computeStats } from "../engine/stats";
import { busyUids, releaseMonster, toggleLock } from "../engine/world";
import { MonsterCard } from "./MonsterCard";
import type { Game } from "./useGame";

export function RanchView({ game }: { game: Game }) {
  const state = game.state!;
  const busy = busyUids(state);
  const gearOn = gearUnlocked(state);
  const slots = openGearSlots(state);
  const allChoices = bagChoices(state);
  const choices = allChoices.filter((c) => !isMythicGear(content, c.gear.item));
  const mythicChoices = allChoices.filter((c) => isMythicGear(content, c.gear.item));
  const mythicOn = mythicGearUnlocked(state);
  const partyOf = (uid: string) => state.parties.find((p) => p.members.includes(uid));
  const expeditionOf = (uid: string) => state.expeditions.active.find((x) => x.members.includes(uid));
  const [detail, setDetail] = useState<string | null>(null);
  const careOn = careUnlocked(state);
  const evoOn = evolutionUnlocked(state);
  const now = Date.now();

  return (
    <section>
      <div className="split">
        <div>
          <h2>Your ranch ({state.roster.length}/{rosterLimit(state)})</h2>
          <div className="grid">
            {state.roster.map((m) => {
              const sp = content.species.get(m.species);
              if (!sp) return <p key={m.uid} className="error">Unknown species {m.species}</p>;
              const party = partyOf(m.uid);
              return (
                <MonsterCard key={m.uid} species={sp} title={m.nickname} plus={m.plus} stars={m.stars} ascended={m.ascended} mutation={m.mutation} subtitle={`Lv ${m.level} · ${m.temperament}`} stats={computeStats(sp, m)}>
                  <div className="bar xp" title={`${m.xp}/${xpToNext(m.level)} XP`}><div style={{ width: `${(m.xp / xpToNext(m.level)) * 100}%` }} /></div>
                  <p className="meta">Skills: {m.skills.map((s) => content.skills.get(s)?.name ?? s).join(", ")}</p>
                  {party && <p className="meta">📍 Out at {content.areas.get(party.area)?.name}</p>}
                  {(() => {
                    const bonus = setBonus(state, content, m);
                    return bonus ? <p className="meta set-bonus">🧩 {bonus.set.name} set: {setBonusText(bonus.set)}</p> : null;
                  })()}
                  {expeditionOf(m.uid) && <p className="meta">🧭 Away at {content.expeditions.get(expeditionOf(m.uid)!.destination)?.name}</p>}
                  {careOn && (
                    <p className="meta care-chips">
                      <span title="Food">🍽️ {m.care.food}</span> <span title="Mood">😊 {m.care.mood}</span>{" "}
                      <span title="Discipline">📏 {m.care.discipline}</span> <span title="Fitness">💪 {m.care.fitness}</span>
                      {careMultiplier(m.care) < 1 && <span className="status-chip warn">Hungry</span>}
                      {careMultiplier(m.care) > 1 && <span className="status-chip">Happy</span>}
                      {evoOn && !m.holdEvolution && evolutionBranches(state, content, m, now).some((b) => b.conditions.filter((c) => !c.met).length === 1) && (
                        <span className="status-chip" title="One condition away from evolving">✨ Close to evolving</span>
                      )}
                    </p>
                  )}
                  <div className="row small">
                    <button onClick={() => setDetail(m.uid)}>{careOn ? "Care" : "Details"}</button>
                    <button onClick={() => game.act((s) => toggleLock(s, m.uid))}>{m.locked ? "🔒 Locked" : "🔓 Lock"}</button>
                    {gearOn &&
                      Array.from({ length: slots }, (_, slot) => {
                        const cur = m.gear[slot] ?? null;
                        return (
                          <select
                            key={slot}
                            disabled={awayUids(state).has(m.uid)}
                            value={cur?.id ?? ""}
                            onChange={(e) => game.act((s) => equipGear(s, content, m.uid, e.target.value || null, slot))}
                            aria-label={slots > 1 ? `Gear slot ${slot + 1}` : "Gear"}
                          >
                            <option value="">{slots > 1 ? `Slot ${slot + 1}: no gear` : "No gear"}</option>
                            {cur && <option value={cur.id}>{gearName(cur)} · {pieceText(cur)}</option>}
                            {choices.map(({ gear, count }) => <option key={gear.id} value={gear.id}>{gearName(gear)}{count > 1 ? ` (${count})` : ""} · {pieceText(gear)}</option>)}
                          </select>
                        );
                      })}
                    {mythicOn && (
                      <select
                        disabled={awayUids(state).has(m.uid)}
                        value={m.mythicGear?.id ?? ""}
                        onChange={(e) => game.act((s) => equipMythicGear(s, content, m.uid, e.target.value || null))}
                        aria-label="Mythic gear"
                      >
                        <option value="">Mythic: none</option>
                        {m.mythicGear && <option value={m.mythicGear.id}>🌌 {gearName(m.mythicGear)} · {pieceText(m.mythicGear)}</option>}
                        {mythicChoices.map(({ gear, count }) => <option key={gear.id} value={gear.id}>🌌 {gearName(gear)}{count > 1 ? ` (${count})` : ""} · {pieceText(gear)}</option>)}
                      </select>
                    )}
                    {!m.locked && !busy.has(m.uid) && (
                      <button className="danger" onClick={() => game.act((s, now) => releaseMonster(s, content, m.uid, now))}>Release</button>
                    )}
                  </div>
                </MonsterCard>
              );
            })}
          </div>
        </div>
        <aside>
          <IncubatorPanel game={game} />
          {careOn && (
            <label className="hint auto-feed">
              <input type="checkbox" checked={state.settings.autoFeed} onChange={() => game.act((s) => toggleAutoFeed(s))} /> Auto-feed: hungry monsters eat Ranch Kibble from the bag ({state.inventory.kibble ?? 0} left)
            </label>
          )}
          {careOn && state.roster.length > 0 && (
            <p className="hint">Ranch care average: {Math.round(state.roster.reduce((sum, m) => sum + careAverage(m.care), 0) / state.roster.length)}</p>
          )}
          <h3>Bag</h3>
          {Object.keys(state.inventory).length === 0 && allChoices.length === 0 && <p className="hint">Empty.</p>}
          <ul className="bag">
            {Object.entries(state.inventory).map(([id, n]) => (
              <li key={id} title={content.items.get(id)?.description}>{content.items.get(id)?.name ?? id} × {n}</li>
            ))}
            {allChoices.map(({ gear, count }) => (
              <li key={gear.id} title={pieceText(gear)}>🛡️ {gearName(gear)} × {count}</li>
            ))}
            {(state.relics ?? []).map((r) => (
              <li key={r} title={content.items.get(r)?.description}>🧭 {content.items.get(r)?.name ?? r} (relic)</li>
            ))}
          </ul>
          <h3>Ranch news</h3>
          <ul className="feed-list">
            {state.feed.slice(0, 20).map((f, i) => (
              <li key={i}><span className="hint">{new Date(f.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span> {f.text}</li>
            ))}
            {state.feed.length === 0 && <li className="hint">Send a party out from the Areas tab to get started.</li>}
          </ul>
        </aside>
      </div>
      {detail && <MonsterDetail game={game} uid={detail} onClose={() => setDetail(null)} />}
    </section>
  );
}
