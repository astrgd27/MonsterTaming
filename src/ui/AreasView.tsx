import { Portrait, UnknownPortrait } from "./art/Portrait";
import { Fragment, useState } from "react";
import { content } from "../content";
import { FEATURED_XP_MULT, rotationUnlocked } from "../engine/rotation";
import { PARTY_SIZE, areaBonuses, assignParty, busyUids, encounterPool, isAreaOpen, offlineCap, partySlots, recallParty } from "../engine/world";
import { DenPanel } from "./DenPanel";
import { activeDens, densUnlocked } from "../engine/dens";
import { RotationBoard } from "./RotationBoard";
import { MonsterPicker } from "./MonsterPicker";
import type { Game } from "./useGame";
import { useNow } from "./useNow";
import { areaConditions, conditionsLabel } from "../engine/weather";
import { Info, Term } from "./Info";

/** Seconds until a time, ticking on its own so the whole Areas screen doesn't re-render every second. */
function Countdown({ at }: { at: number }) {
  const now = useNow(1000);
  return <>{Math.max(0, Math.ceil((at - now) / 1000))}s</>;
}

export function AreasView({ game }: { game: Game }) {
  const state = game.state!;
  // Spawns, weather and dens change by the hour at most; only the battle countdowns tick each second.
  const now = useNow(60_000);
  const [picking, setPicking] = useState<Record<string, string[]>>({});
  const busy = busyUids(state);

  return (
    <section>
      <h2>Areas <Info id="party" /></h2>
      <p className="hint">
        Station a party in an area and it battles wild monsters once a minute, even while the game is closed (up to {offlineCap(state) / 3_600_000} hours).
        Wins earn XP, gold and items, and wild monsters sometimes ask to join. Parties: {state.parties.length}/{partySlots(state)}.
      </p>
      {densUnlocked(state) && (() => {
        const today = activeDens(state, content, now);
        return (
          <p className="dup-hint">
            👑 Legendary dens open today:{" "}
            {today.length ? today.map((d) => `${d.name} (${content.areas.get(d.area)?.name})`).join(", ") : "none. Check the weekdays and the weather."}
          </p>
        );
      })()}
      {rotationUnlocked(state) && <RotationBoard state={state} now={now} />}
      <div className="grid wide">
        {content.bundle.areas.map((area, areaIndex) => {
          const open = isAreaOpen(state, content, area.id);
          const party = state.parties.find((p) => p.area === area.id);
          const spawns = encounterPool(state, content, area.id, now);
          const featured = open && areaBonuses(state, content, area.id, now).featured;
          const free = state.roster.filter((m) => !busy.has(m.uid) || party?.members.includes(m.uid));
          const selected = picking[area.id] ?? party?.members ?? [];
          return (
            <article key={area.id} className={`card area ${open ? "" : "locked"}`} data-guide={areaIndex === 0 ? "area" : undefined}>
              <div className="card-body">
                <h3>{area.name} <span className="hint">· {area.region}</span>{featured && <Term id="featured"><span className="badge">⭐ Featured</span></Term>}</h3>
                {featured && <p className="meta">Today: rare spawns more common, +{Math.round((FEATURED_XP_MULT - 1) * 100)}% XP, double drop chance.</p>}
                {open && (() => {
                  const c = areaConditions(state, content, area.id, now);
                  return c.terrain ? <p className="meta conditions-line">Today: {conditionsLabel(content, c)}</p> : null;
                })()}
                <p className="flavor">{area.description}</p>
                {!open ? (
                  <p className="hint">🔒 Unlocks with {content.unlocks.get(area.unlock!)?.name ?? "progress"}.</p>
                ) : (
                  <>
                    <p className="meta">
                      Around right now:{" "}
                      {spawns.length === 0 && <span className="hint">nothing at the moment.</span>}
                      {spawns.map((e) => {
                        const sp = content.species.get(e.species)!;
                        const seen = state.discovered.includes(sp.id);
                        return (
                          <Fragment key={`${e.species}-${e.levels[0]}`}>
                          <span className={`spawn ${e.event ? "event" : ""}`} title={`${seen ? sp.name : "Not in your Field Guide yet"}${e.event ? ` (${e.event})` : ""}`}>
                            {seen ? <Portrait species={sp} size="xs" decorative /> : <UnknownPortrait size="xs" decorative />}
                            <span className="sr-only">{seen ? sp.name : "unknown monster"}{e.event ? ` (${e.event})` : ""},</span>
                          </span>{" "}
                          </Fragment>
                        );
                      })}
                    </p>
                    <DenPanel game={game} area={area.id} now={now} />
                    {party && (
                      <p className="meta">
                        Party record: {party.wins} wins in {party.battles} battles · next battle in <Countdown at={party.nextAt} />
                      </p>
                    )}
                    <MonsterPicker monsters={free} selected={selected} max={PARTY_SIZE} onChange={(uids) => setPicking({ ...picking, [area.id]: uids })} />
                    <div className="row small">
                      <button
                        className="active"
                        disabled={selected.length === 0}
                        onClick={() => {
                          game.act((s, t) => assignParty(s, content, area.id, selected, t));
                          setPicking({ ...picking, [area.id]: undefined as unknown as string[] });
                        }}
                      >
                        {party ? "Update party" : "Send party"}
                      </button>
                      {party && <button onClick={() => game.act((s) => recallParty(s, area.id))}>Recall</button>}
                    </div>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
