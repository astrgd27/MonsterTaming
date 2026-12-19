import { awayUids } from "../engine/expeditions";
import { memo, useState } from "react";
import { content } from "../content";
import { careUnlocked, toggleAutoFeed } from "../engine/care";
import { evolutionBranches, evolutionUnlocked } from "../engine/evolution";
import { careAverage, careMultiplier, type MonsterInstance } from "../engine/state";
import { IncubatorPanel } from "./IncubatorPanel";
import { MonsterDetail } from "./MonsterDetail";
import { equipGear, equipMythicGear, gearUnlocked, isMythicGear, mythicGearUnlocked, openGearSlots, setBonus } from "../engine/gear";
import { bagChoices, gearName, pieceText, setBonusText, type BagChoice } from "./gearText";
import { xpToNext } from "../engine/leveling";
import { rosterLimit } from "../engine/buildings";
import { computeStats } from "../engine/stats";
import { busyUids, releaseMonster, toggleLock } from "../engine/world";
import { MonsterCard } from "./MonsterCard";
import { ConfirmButton } from "./ConfirmButton";
import { Info, Term } from "./Info";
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
  const away = awayUids(state);
  const choicesKey = allChoices.map((c) => `${c.gear.id}:${c.count}:${c.gear.level}:${c.gear.charms.join("/")}`).join(",");

  return (
    <section>
      <div className="split">
        <div>
          <h2>Your ranch ({state.roster.length}/{rosterLimit(state)}) <Info id="barn" /></h2>
          <div className="grid">
            {state.roster.map((m) => {
              const sp = content.species.get(m.species);
              if (!sp) return <p key={m.uid} className="error">Unknown species {m.species}</p>;
              const party = partyOf(m.uid);
              const trip = expeditionOf(m.uid);
              const bonus = setBonus(state, content, m);
              return (
                <RanchCard
                  key={m.uid}
                  m={m}
                  mKey={JSON.stringify(m)}
                  partyArea={party ? content.areas.get(party.area)?.name : undefined}
                  awayAt={trip ? content.expeditions.get(trip.destination)?.name : undefined}
                  bonus={bonus ? `${bonus.set.name} set: ${setBonusText(bonus.set)}` : undefined}
                  closeToEvolving={careOn && evoOn && !m.holdEvolution && evolutionBranches(state, content, m, now).some((b) => b.conditions.filter((c) => !c.met).length === 1)}
                  busy={busy.has(m.uid)}
                  away={away.has(m.uid)}
                  careOn={careOn}
                  gearOn={gearOn}
                  slots={slots}
                  mythicOn={mythicOn}
                  choices={choices}
                  mythicChoices={mythicChoices}
                  choicesKey={choicesKey}
                  act={game.act}
                  onDetail={setDetail}
                />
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
            <p className="hint"><Term id="care-average">Ranch care average</Term>: {Math.round(state.roster.reduce((sum, m) => sum + careAverage(m.care), 0) / state.roster.length)}</p>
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
          <h3 data-guide="news">Ranch news</h3>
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

interface RanchCardProps {
  m: MonsterInstance;
  /** The monster serialized: rows re-render only when it (or another prop) changes, not on every idle tick. */
  mKey: string;
  partyArea?: string;
  awayAt?: string;
  bonus?: string;
  closeToEvolving: boolean;
  busy: boolean;
  away: boolean;
  careOn: boolean;
  gearOn: boolean;
  slots: number;
  mythicOn: boolean;
  choices: BagChoice[];
  mythicChoices: BagChoice[];
  /** Identity of the bag's gear choices, so the choice arrays can be compared cheaply. */
  choicesKey: string;
  act: Game["act"];
  onDetail: (uid: string) => void;
}

const sameRow = (a: RanchCardProps, b: RanchCardProps) =>
  (Object.keys(a) as (keyof RanchCardProps)[]).every((k) => k === "m" || k === "choices" || k === "mythicChoices" || a[k] === b[k]);

/** One monster on the ranch: card, care chips, gear pickers, lock and release. */
const RanchCard = memo(function RanchCard({ m, partyArea, awayAt, bonus, closeToEvolving, busy, away, careOn, gearOn, slots, mythicOn, choices, mythicChoices, act, onDetail }: RanchCardProps) {
  const sp = content.species.get(m.species)!;
  return (
    <MonsterCard
      guide={m.origin === "starter" ? "starter" : undefined}
      species={sp}
      title={m.nickname}
      plus={m.plus}
      stars={m.stars}
      ascended={m.ascended}
      mutation={m.mutation}
      subtitle={<><Term id="lv">Lv</Term> {m.level} · <Term id="temperament">{m.temperament}</Term></>}
      stats={computeStats(sp, m)}
    >
      <div
        className="bar xp"
        role="progressbar"
        aria-label={`XP to level ${m.level + 1}`}
        aria-valuemin={0}
        aria-valuemax={xpToNext(m.level)}
        aria-valuenow={Math.floor(m.xp)}
        title={`${Math.floor(m.xp)}/${xpToNext(m.level)} XP`}
      >
        <div style={{ width: `${(m.xp / xpToNext(m.level)) * 100}%` }} />
      </div>
      <p className="meta">Skills: {m.skills.map((s) => content.skills.get(s)?.name ?? s).join(", ")}</p>
      {partyArea && <p className="meta">📍 Out at {partyArea}</p>}
      {bonus && <p className="meta set-bonus">🧩 {bonus}</p>}
      {awayAt && <p className="meta">🧭 Away at {awayAt}</p>}
      {careOn && (
        <p className="meta care-chips">
          <Term id="care-food"><span aria-hidden="true">🍽️</span><span className="sr-only">Food</span></Term> {m.care.food}{" "}
          <Term id="care-mood"><span aria-hidden="true">😊</span><span className="sr-only">Mood</span></Term> {m.care.mood}{" "}
          <Term id="care-discipline"><span aria-hidden="true">📏</span><span className="sr-only">Discipline</span></Term> {m.care.discipline}{" "}
          <Term id="care-fitness"><span aria-hidden="true">💪</span><span className="sr-only">Fitness</span></Term> {m.care.fitness}
          {careMultiplier(m.care) < 1 && <span className="status-chip warn">Hungry</span>}
          {careMultiplier(m.care) > 1 && <span className="status-chip">Happy</span>}
          {closeToEvolving && <span className="status-chip">✨ Close to evolving</span>}
        </p>
      )}
      <div className="row small">
        <button onClick={() => onDetail(m.uid)} aria-haspopup="dialog">{careOn ? "Care & details" : "Details"}</button>
        <button
          aria-pressed={m.locked}
          title={m.locked ? "Locked: can't be released or fused. Press to unlock." : "Lock to protect from release and fusion"}
          onClick={() => act((s) => toggleLock(s, m.uid))}
        >
          <span aria-hidden="true">{m.locked ? "🔒" : "🔓"}</span> {m.locked ? "Locked" : "Lock"}
        </button>
        {gearOn &&
          Array.from({ length: slots }, (_, slot) => {
            const cur = m.gear[slot] ?? null;
            return (
              <select
                key={slot}
                disabled={away}
                value={cur?.id ?? ""}
                onChange={(e) => act((s) => equipGear(s, content, m.uid, e.target.value || null, slot))}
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
            disabled={away}
            value={m.mythicGear?.id ?? ""}
            onChange={(e) => act((s) => equipMythicGear(s, content, m.uid, e.target.value || null))}
            aria-label="Mythic gear"
          >
            <option value="">Mythic: none</option>
            {m.mythicGear && <option value={m.mythicGear.id}>🌌 {gearName(m.mythicGear)} · {pieceText(m.mythicGear)}</option>}
            {mythicChoices.map(({ gear, count }) => <option key={gear.id} value={gear.id}>🌌 {gearName(gear)}{count > 1 ? ` (${count})` : ""} · {pieceText(gear)}</option>)}
          </select>
        )}
        {!m.locked && !busy && (
          <ConfirmButton
            question={`Release ${m.nickname ?? sp.name} for good?`}
            confirmLabel="Release"
            onConfirm={() => act((s, now) => releaseMonster(s, content, m.uid, now))}
          >
            Release
          </ConfirmButton>
        )}
      </div>
    </MonsterCard>
  );
}, sameRow);
