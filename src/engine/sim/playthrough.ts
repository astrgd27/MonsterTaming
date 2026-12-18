import type { ContentIndex } from "../data/load";
import { BUILDINGS, buildingAvailable, buildingCost, buildingsUnlocked, upgradeBuilding } from "../buildings";
import { RANKS } from "../data/schema";
import { autoPickSkills, candidatesForSpecies, crossFusionUnlocked, fuse, fusionProblem, inheritableSkills, inheritSlots, skillInheritanceUnlocked } from "../fusion";
import { craftGear, craftProblem, craftingUnlocked, recipeTierOpen, setCraftQueue, visibleRecipes } from "../crafting";
import { equipGear } from "../gear";
import { questsUnlocked, setAutoClaim } from "../quests";
import { autoArrange, bingoCount, traitGridUnlocked } from "../traitgrid";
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
  /** Cross-family fusions the bot made, with the minute and child species. */
  fusions: { minute: number; child: string }[];
  /** Gold on hand when each main tourney was first cleared. */
  goldAt: Record<string, number>;
  finalState: GameState;
}

const rankOf = (content: ContentIndex, species: string) => RANKS.indexOf(content.species.get(species)!.rank);
/** Fused children at or above this rank get power-leveled in the second party. */
const TRAINEE_MIN_RANK = RANKS.indexOf("C");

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

  const fusions: { minute: number; child: string }[] = [];
  const goldAt: Record<string, number> = {};
  const byPower = () => [...s.roster].sort((a, b) => power(content, s, b.uid) - power(content, s, a.uid));
  /** Fused high-rank children still catching up: they ride along in a party to soak up XP. */
  const trainees = () => {
    const ranked = byPower();
    const bar = ranked[3]?.level ?? 0;
    return ranked.filter((m) => rankOf(content, m.species) >= TRAINEE_MIN_RANK && m.level < bar - 2 && m.plus > 0);
  };

  const reassign = () => {
    const learner = trainees()[0];
    const ranked = byPower().filter((m) => m !== learner);
    const areas = content.bundle.areas.filter((a) => isAreaOpen(s, content, a.id)).reverse();
    s = { ...s, parties: [] };
    const slots = partySlots(s);
    // With a trainee, the last party slot power-levels it with two strong escorts in the toughest
    // area whose wild monsters are at most 15 levels above it (the easiest area if none are).
    const escortArea = learner && slots > 1
      ? (areas.find((a) => Math.max(...a.encounters.map((e) => e.levels[1])) <= learner.level + 15) ?? areas[areas.length - 1]!)
      : undefined;
    const mainAreas = areas.filter((a) => a !== escortArea).slice(0, escortArea ? slots - 1 : slots);
    let i = 0;
    for (const area of mainAreas) {
      const members = ranked.slice(i, i + PARTY_SIZE).map((m) => m.uid);
      i += PARTY_SIZE;
      if (members.length) s = assignParty(s, content, area.id, members, now);
    }
    if (escortArea && learner) {
      const escorts = ranked.slice(i, i + PARTY_SIZE - 1).map((m) => m.uid);
      s = assignParty(s, content, escortArea.id, [...escorts, learner.uid], now);
    }
  };

  /**
   * Cross-family fusion when it helps: with no trainee in progress, fuse the two spare monsters
   * (outside the top six) whose child would out-rank both parents and reach at least rank C.
   */
  const fuseSpares = (minute: number) => {
    if (!crossFusionUnlocked(s) || trainees().length) return;
    const ranked = byPower();
    const spares = ranked.slice(6).filter((m) => !m.locked);
    let best: { a: string; b: string; child: string; rank: number; total: number } | null = null;
    for (let x = 0; x < spares.length; x++) {
      for (let y = x + 1; y < spares.length; y++) {
        const a = spares[x]!;
        const b = spares[y]!;
        if (fusionProblem({ ...s, parties: [] }, content, a, b)) continue;
        const parent = Math.max(rankOf(content, a.species), rankOf(content, b.species));
        for (const c of candidatesForSpecies(content, content.species.get(a.species)!, content.species.get(b.species)!, s.unlocks)) {
          const rank = RANKS.indexOf(c.rank);
          const total = Object.values(c.baseStats).reduce((p, v) => p + v, 0);
          if (rank <= parent || rank < TRAINEE_MIN_RANK) continue;
          if (!best || rank > best.rank || (rank === best.rank && total > best.total)) best = { a: a.uid, b: b.uid, child: c.id, rank, total };
        }
      }
    }
    if (!best) return;
    s = { ...s, parties: [] };
    // With skill inheritance: keep the strongest damaging skills plus one heal or buff.
    const ma = s.roster.find((m) => m.uid === best!.a)!;
    const mb = s.roster.find((m) => m.uid === best!.b)!;
    const picked = skillInheritanceUnlocked(s) ? autoPickSkills(content, inheritableSkills(content, ma, mb, best.child), inheritSlots(ma, mb)) : undefined;
    s = fuse(s, content, best.a, best.b, best.child, now, picked).state;
    fusions.push({ minute, child: best.child });
  };

  /** Once the trait grid is open, line up bingos on the team. */
  const arrangeGrids = () => {
    if (!traitGridUnlocked(s)) return;
    for (const m of s.roster) {
      const g = autoArrange(content, m.traits);
      if (bingoCount(content, g) > bingoCount(content, m.traits)) m.traits = g;
    }
  };

  /** Gear score: total stat bonus plus a little for each passive. */
  const gearScore = (id: string | null) => {
    const g = id ? content.items.get(id)?.gear : undefined;
    if (!g) return 0;
    return Object.values(g.stats).reduce((a: number, v) => a + (v ?? 0), 0) + 6 * g.effects.length;
  };

  /**
   * Once gear crafting opens: auto-claim quests, queue the best open recipe, craft gear for the
   * top team when it can, and hand the best pieces in the bag to the strongest monsters.
   */
  const workshop = () => {
    if (questsUnlocked(s) && !s.quests.autoClaim) s = setAutoClaim(s, true);
    if (!craftingUnlocked(s)) return;
    const open = visibleRecipes(s, content).filter((r) => recipeTierOpen(s, r)).sort((x, y) => gearScore(y.output) - gearScore(x.output));
    const top = byPower().slice(0, 5);
    for (const r of open) {
      const owned = top.filter((m) => m.gear === r.output).length + (s.inventory[r.output] ?? 0);
      if (owned < 2 && s.gold >= 2 * (r.gold) && !craftProblem(s, content, r.id)) s = craftGear(s, content, r.id, now);
    }
    const best = open[0];
    if (best && s.crafting.queue !== best.id) s = setCraftQueue(s, content, best.id);
    for (const m of byPower().slice(0, 5)) {
      const bag = Object.keys(s.inventory).filter((id) => content.items.get(id)?.gear).sort((x, y) => gearScore(y) - gearScore(x))[0];
      if (bag && gearScore(bag) > gearScore(m.gear)) s = equipGear(s, content, m.uid, bag);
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
        // The permit is worth saving for: a third party. Everything else waits for a cushion.
        const cushion = b.id === "permit" ? 1 : 2;
        if (cost !== null && buildingAvailable(s, b.id) && s.gold >= cost * cushion) s = upgradeBuilding(s, b.id, now);
      }
    }
  };

  reassign();
  for (let minute = 0; minute < maxMinutes; minute += 10) {
    now += 10 * ENCOUNTER_MS;
    s = advance(s, content, now).state;
    tend();
    workshop();
    if (minute % 60 === 0) {
      fuseSpares(minute);
      arrangeGrids();
    }
    const next = main.find((t) => tourneyStatus(s, t) === "open");
    if (!next) break;
    const team = byPower()
      .slice(0, next.teamSize)
      .map((m) => m.uid);
    attempts[next.id] = (attempts[next.id] ?? 0) + 1;
    const { state, run } = runTourney(s, content, next.id, team, now);
    s = state;
    if (run.won) {
      clearedAt[next.id] = (now - start) / 60_000;
      goldAt[next.id] = s.gold;
    }
    reassign();
  }
  return { clearedAt, attempts, fusions, goldAt, finalState: s };
}
