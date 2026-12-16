import type { ContentIndex } from "../data/load";
import { BUILDINGS, buildingCost, buildingsUnlocked, upgradeBuilding } from "../buildings";
import { careUnlocked, feedMonster, playWith, trainMonster } from "../care";
import { eggsUnlocked, placeEgg } from "../eggs";
import { incubatorSlots } from "../buildings";
import { buyItem, shopOpen } from "../shop";
import { createNewGame, type GameState } from "../state";
import { computeStats } from "../stats";
import { runTourney, tourneyStatus } from "../tourney";
import { ENCOUNTER_MS, PARTY_SIZE, advance, assignParty, isAreaOpen, partySlots } from "../world";

export interface PlaythroughReport {
  /** Minutes of play until each main tourney was first cleared. */
  clearedAt: Record<string, number>;
  attempts: Record<string, number>;
  finalState: GameState;
}

function power(content: ContentIndex, s: GameState, uid: string) {
  const m = s.roster.find((r) => r.uid === uid)!;
  const st = computeStats(content.species.get(m.species)!, m);
  return st.hp + st.atk * 2 + st.def + st.wis * 2 + st.agi;
}

/**
 * A simple bot that plays the idle loop: keeps its strongest monsters in parties, tends
 * them a little (food, play, training, eggs, upgrades), tries the next main tourney every 10 minutes, and reports how long each takes.
 * Used to check pacing targets headlessly.
 */
export function simulatePlaythrough(content: ContentIndex, seed: string, maxMinutes: number): PlaythroughReport {
  let now = Date.UTC(2027, 0, 4, 15, 0, 0);
  let s = createNewGame(content, seed, now);
  const start = now;
  const clearedAt: Record<string, number> = {};
  const attempts: Record<string, number> = {};
  const main = content.bundle.tourneys.filter((t) => t.track === "main").sort((a, b) => a.league - b.league || a.tier - b.tier);

  const reassign = () => {
    const ranked = [...s.roster].sort((a, b) => power(content, s, b.uid) - power(content, s, a.uid));
    const areas = content.bundle.areas.filter((a) => isAreaOpen(s, content, a.id)).reverse();
    s = { ...s, parties: [] };
    let i = 0;
    for (const area of areas.slice(0, partySlots(s))) {
      const members = ranked.slice(i, i + PARTY_SIZE).map((m) => m.uid);
      if (!members.length) break;
      s = assignParty(s, content, area.id, members, now);
      i += PARTY_SIZE;
    }
  };

  /** Light raising: a few care actions for the strongest monsters, food from the Shop, eggs, upgrades. */
  const tend = () => {
    if (careUnlocked(s)) {
      if (shopOpen(s) && (s.inventory.kibble ?? 0) < 10 && s.gold >= 200) s = buyItem(s, content, "kibble", 10);
      const top = [...s.roster].sort((a, b) => power(content, s, b.uid) - power(content, s, a.uid)).slice(0, 4);
      for (const m of top) {
        if (m.care.food < 50 && (s.inventory.kibble ?? 0) > 0) s = feedMonster(s, content, m.uid, "kibble", now);
        const cur = s.roster.find((r) => r.uid === m.uid)!;
        if (cur.cooldowns.train <= now && cur.care.food >= 30) s = trainMonster(s, content, m.uid, now);
        if (cur.cooldowns.play <= now) s = playWith(s, content, m.uid, now);
      }
    }
    if (eggsUnlocked(s)) {
      for (const [id, n] of Object.entries(s.inventory)) {
        for (let k = 0; k < n && s.incubator.length < incubatorSlots(s); k++) {
          if (content.items.get(id)?.egg) s = placeEgg(s, content, id, now);
        }
      }
    }
    if (buildingsUnlocked(s)) {
      for (const b of BUILDINGS) {
        const cost = buildingCost(s, b.id);
        if (cost !== null && s.gold >= cost * 2) s = upgradeBuilding(s, b.id, now);
      }
    }
  };

  reassign();
  for (let minute = 0; minute < maxMinutes; minute += 10) {
    now += 10 * ENCOUNTER_MS;
    s = advance(s, content, now).state;
    tend();
    const next = main.find((t) => tourneyStatus(s, t) === "open");
    if (!next) break;
    const team = [...s.roster]
      .sort((a, b) => power(content, s, b.uid) - power(content, s, a.uid))
      .slice(0, next.teamSize)
      .map((m) => m.uid);
    attempts[next.id] = (attempts[next.id] ?? 0) + 1;
    const { state, run } = runTourney(s, content, next.id, team, now);
    s = state;
    if (run.won) clearedAt[next.id] = (now - start) / 60_000;
    reassign();
  }
  return { clearedAt, attempts, finalState: s };
}
