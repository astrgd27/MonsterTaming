import type { ContentIndex } from "../data/load";
import { BUILDINGS, buildingAvailable, buildingCost, buildingsUnlocked, upgradeBuilding } from "../buildings";
import { RANKS } from "../data/schema";
import { autoPickSkills, candidatesForSpecies, crossFusionUnlocked, fuse, fusionProblem, inheritableSkills, inheritSlots, plusLevelsUnlocked, skillInheritanceUnlocked } from "../fusion";
import { craftGear, craftProblem, craftingUnlocked, recipeTierOpen, setCraftQueue, visibleRecipes } from "../crafting";
import { enhanceCost, enhanceGear, enhanceProblem, enhanceUnlocked, equipGear, gearSetsUnlocked, gearSockets, gearStats, openGearSlots, ownedCount, socketCharm } from "../gear";
import { usableRelics } from "../relics";
import { heldCatalysts, mutationUnlocked } from "../mutation";
import { EXPEDITION_HOURS, awayUids, expeditionProblem, expeditionSlots, expeditionsUnlocked, destinationOpen, startExpedition, teamPower } from "../expeditions";
import { equippedGear, type GearInstance } from "../state";
import { questsUnlocked, setAutoClaim } from "../quests";
import { autoArrange, bingoCount, traitGridUnlocked } from "../traitgrid";
import { careUnlocked, feedMonster, playWith, trainMonster } from "../care";
import { eggsUnlocked, placeEgg } from "../eggs";
import { incubatorSlots } from "../buildings";
import { buyItem, shopOpen } from "../shop";
import { createNewGame, type GameState } from "../state";
import { computeStats } from "../stats";
import { runTourney, tourneyStatus } from "../tourney";
import { activeDens, challengeDen, denProblem } from "../dens";
import { GOLD_STAR, rankUp, rankUpCost, rankUpProblem, starRanksUnlocked } from "../stars";
import { ENCOUNTER_MS, PARTY_SIZE, advance, assignParty, busyUids, isAreaOpen, partySlots, releaseMonster } from "../world";
import { LEAGUE_10_UNLOCK, usedInEarlierRounds } from "../liberty";
import { resummon, resummonCost, resummonProblem } from "../resummon";
import { rosterLimit } from "../buildings";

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
/** League 10: rank B and up are worth raising for a Liberty team. */
const FINALS_TRAINEE_MIN_RANK = RANKS.indexOf("B");

function power(content: ContentIndex, s: GameState, uid: string) {
  const m = s.roster.find((r) => r.uid === uid)!;
  const st = computeStats(content.species.get(m.species)!, m);
  return st.hp + st.atk * 2 + st.def + st.wis * 2 + st.agi;
}

/**
 * A simple bot that plays the idle loop: keeps its strongest monsters in parties, tends
 * them a little (food, play, training, eggs, upgrades), tries the next main tourney every 10 minutes, and reports how long each takes.
 * Used to check pacing targets headlessly. `stopAfter` ends the run once that tourney is first cleared.
 */
export function simulatePlaythrough(content: ContentIndex, seed: string, maxMinutes: number, opts: { stopAfter?: string } = {}): PlaythroughReport {
  // A Monday in mid-January, clear of every seasonal event window (Snow Day ends January 5), so
  // pacing measures the everyday game; events are a bonus on top.
  let now = Date.UTC(2027, 0, 11, 15, 0, 0);
  let s = createNewGame(content, seed, now);
  const start = now;
  const clearedAt: Record<string, number> = {};
  const attempts: Record<string, number> = {};
  const main = content.bundle.tourneys.filter((t) => t.track === "main").sort((a, b) => a.league - b.league || a.tier - b.tier);

  const fusions: { minute: number; child: string }[] = [];
  const goldAt: Record<string, number> = {};
  /** Monsters at the ranch (not away on an expedition), strongest first. */
  const byPower = () => {
    const away = awayUids(s);
    return s.roster.filter((m) => !away.has(m.uid)).sort((a, b) => power(content, s, b.uid) - power(content, s, a.uid));
  };
  /** The core team the bot gears and ranks up: five, or six once League 9 (teams of six) opens. */
  const top = () => (s.unlocks.includes("league-9") ? 6 : 5);
  /** League 10 (Liberty League Finals): the no-repeats rule decides who is still eligible. */
  const finals = () => s.unlocks.includes(LEAGUE_10_UNLOCK);
  const nextMain = () => main.find((t) => tourneyStatus(s, t) === "open");
  /** Monsters that won an earlier Liberty round and can't enter the next one. */
  const retired = () => {
    const t = nextMain();
    return t ? usedInEarlierRounds(s, content, t) : new Set<string>();
  };
  /** The strongest monsters still allowed into the next main tourney (everyone before League 10). */
  const eligible = () => {
    const used = retired();
    return byPower().filter((m) => !used.has(m.uid));
  };
  /**
   * The team the bot gears and ranks up: its best six unused monsters in League 10, where only rank B
   * and up are worth stars and gear (a level 99 rank E filler shouldn't soak up Gold Stars).
   */
  const core = () => (finals() ? eligible().filter((m) => rankOf(content, m.species) >= FINALS_TRAINEE_MIN_RANK) : eligible()).slice(0, top());
  /** Liberty tiers not yet cleared, counting the next one. */
  const finalsLeft = () => main.filter((t) => t.restrict?.noRepeats && tourneyStatus(s, t) !== "cleared").length;
  /**
   * Fused high-rank children still catching up: they ride along in a party to soak up XP. In League
   * 10 every eligible rank B or better monster below level 99 counts, strongest species first.
   */
  const trainees = () => {
    if (finals()) {
      const used = retired();
      const base = (id: string) => Object.values(content.species.get(id)!.baseStats).reduce((a, v) => a + v, 0);
      return byPower()
        .filter((m) => !used.has(m.uid) && rankOf(content, m.species) >= FINALS_TRAINEE_MIN_RANK && m.level < 99)
        .sort((a, b) => b.level - a.level || base(b.species) - base(a.species));
    }
    const ranked = byPower();
    const bar = ranked[3]?.level ?? 0;
    return ranked.filter((m) => rankOf(content, m.species) >= TRAINEE_MIN_RANK && m.level < bar - 2 && m.plus > 0);
  };

  const reassign = () => {
    if (finals() && trainees().length) return reassignFinals();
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
   * League 10: every party power-levels one learner with two level 99 escorts, each in the toughest
   * area whose wild monsters are at most 15 levels above the learner (the easiest area if none are).
   */
  const reassignFinals = () => {
    const learners = trainees().slice(0, partySlots(s));
    const escorts = byPower().filter((m) => !learners.includes(m) && m.level >= 99);
    const areas = content.bundle.areas.filter((a) => isAreaOpen(s, content, a.id)).reverse();
    s = { ...s, parties: [] };
    const taken = new Set<string>();
    learners.forEach((learner, i) => {
      const fits = areas.filter((a) => !taken.has(a.id));
      const area = fits.find((a) => Math.max(...a.encounters.map((e) => e.levels[1])) <= learner.level + 15) ?? fits[fits.length - 1];
      if (!area) return;
      taken.add(area.id);
      const pair = escorts.slice(i * (PARTY_SIZE - 1), (i + 1) * (PARTY_SIZE - 1)).map((m) => m.uid);
      s = assignParty(s, content, area.id, [...pair, learner.uid], now);
    });
  };

  /**
   * League 10: re-summon strong species from the Field Guide while the bot has fewer rank B+ monsters
   * than the Liberty tiers it still has to fill (six each). Picks the best rank A or B it has owned,
   * releasing its weakest spare when the barn is full, and keeps a gold cushion for stars.
   */
  const recruitForFinals = () => {
    if (!finals() || !finalsLeft()) return;
    const used = retired();
    const strong = s.roster.filter((m) => !used.has(m.uid) && rankOf(content, m.species) >= FINALS_TRAINEE_MIN_RANK).length;
    if (strong >= 6 * finalsLeft()) return;
    const base = (id: string) => Object.values(content.species.get(id)!.baseStats).reduce((a, v) => a + v, 0);
    // A mixed team covers more matchups: species it owns the fewest of come first, then rank and stats.
    const owned = (id: string) => s.roster.filter((m) => m.species === id && !used.has(m.uid)).length;
    const pick = s.discovered
      .map((id) => content.species.get(id)!)
      .filter((sp) => (sp.rank === "A" || sp.rank === "B") && !sp.event && !sp.legendary && !sp.mythic)
      .sort((a, b) => owned(a.id) - owned(b.id) || RANKS.indexOf(b.rank) - RANKS.indexOf(a.rank) || base(b.id) - base(a.id))[0];
    if (!pick || s.gold < resummonCost(content, pick.id, s) + 40_000) return;
    if (s.roster.length >= rosterLimit(s)) {
      const busy = busyUids(s);
      const spare = [...byPower()].reverse().find((m) => !m.locked && !busy.has(m.uid) && rankOf(content, m.species) < FINALS_TRAINEE_MIN_RANK);
      if (!spare) return;
      s = releaseMonster(s, content, spare.uid, now);
    }
    if (resummonProblem(s, content, pick.id)) return;
    s = resummon(s, content, pick.id, now).state;
  };

  /** After a Liberty round: retired monsters hand their gear back so the next team can wear it. */
  const retireGear = () => {
    for (const uid of retired()) {
      const m = s.roster.find((r) => r.uid === uid);
      if (!m || s.expeditions.active.some((e) => e.members.includes(uid))) continue;
      for (let slot = 0; slot < openGearSlots(s); slot++) if (m.gear[slot]) s = equipGear(s, content, uid, null, slot);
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
    const picked = skillInheritanceUnlocked(s) ? autoPickSkills(content, inheritableSkills(content, ma, mb, best.child), inheritSlots(ma, mb, plusLevelsUnlocked(s))) : undefined;
    // With mutation fusion: spend a catalyst on the child if one is on hand.
    const catalyst = mutationUnlocked(s) ? (heldCatalysts(s, content)[0]?.id ?? null) : null;
    s = fuse(s, content, best.a, best.b, best.child, now, picked, catalyst).state;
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
  const itemScore = (id: string) => {
    const g = content.items.get(id)?.gear;
    if (!g) return 0;
    return Object.values(g.stats).reduce((a: number, v) => a + (v ?? 0), 0) + 6 * g.effects.length + 4 * g.sockets;
  };
  /** A piece's score with its enhancement and charms. */
  const gearScore = (g: GearInstance | null) => {
    if (!g) return 0;
    const def = content.items.get(g.item)?.gear;
    if (!def) return 0;
    const charmEffects = g.charms.filter((c) => c).reduce((n, c) => n + (content.items.get(c!)?.charm?.effects.length ?? 0), 0);
    return Object.values(gearStats(content, g)).reduce((a: number, v) => a + (v ?? 0), 0) + 6 * (def.effects.length + charmEffects) + 4 * def.sockets;
  };

  const SET_SCORE = 30;
  const setOf = (g: GearInstance | null | undefined) => (g ? content.items.get(g.item)?.gear?.set : undefined);

  /**
   * Once gear crafting opens: auto-claim quests, queue the best open recipe, craft gear for the
   * top team when it can, and hand the best pieces in the bag to the strongest monsters.
   */
  const workshop = () => {
    if (questsUnlocked(s) && !s.quests.autoClaim) s = setAutoClaim(s, true);
    if (!craftingUnlocked(s)) return;
    const open = visibleRecipes(s, content)
      .filter((r) => recipeTierOpen(s, r) && content.items.get(r.output)?.gear)
      .sort((x, y) => itemScore(y.output) - itemScore(x.output));
    const team = core();
    for (const r of open) {
      const owned = team.filter((m) => m.gear.some((g) => g?.item === r.output)).length + ownedCount(s, content, r.output);
      if (owned < 2 * openGearSlots(s) && s.gold >= 2 * (r.gold) && !craftProblem(s, content, r.id)) s = craftGear(s, content, r.id, now);
    }
    const best = open[0];
    if (best && s.crafting.queue !== best.id) s = setCraftQueue(s, content, best.id);
    // With gear sets: give each top monster the best two different pieces of one set when the
    // set bonus (scored as SET_SCORE) beats what it wears.
    if (gearSetsUnlocked(s) && openGearSlots(s) === 2) {
      for (const m of core()) {
        const cur = s.roster.find((r) => r.uid === m.uid)!;
        const now2 = gearScore(cur.gear[0] ?? null) + gearScore(cur.gear[1] ?? null) + (setOf(cur.gear[0]) && setOf(cur.gear[0]) === setOf(cur.gear[1]) && cur.gear[0]!.item !== cur.gear[1]!.item ? SET_SCORE : 0);
        let best: { a: GearInstance; b: GearInstance; score: number } | null = null;
        const pool = [...s.gearBag, ...equippedGear(cur)].filter((g) => setOf(g));
        for (let x = 0; x < pool.length; x++) {
          for (let y = x + 1; y < pool.length; y++) {
            const a = pool[x]!;
            const b = pool[y]!;
            if (a.item === b.item || setOf(a) !== setOf(b)) continue;
            const score = gearScore(a) + gearScore(b) + SET_SCORE;
            if (score > now2 && (!best || score > best.score)) best = { a, b, score };
          }
        }
        if (!best) continue;
        s = equipGear(s, content, m.uid, null, 0);
        s = equipGear(s, content, m.uid, null, 1);
        s = equipGear(s, content, m.uid, best.a.id, 0);
        s = equipGear(s, content, m.uid, best.b.id, 1);
      }
    }
    // Fill every open slot (two once gear-slot-2 is in) with the best piece in the bag.
    for (let slot = 0; slot < openGearSlots(s); slot++) {
      for (const m of core()) {
        const bag = [...s.gearBag].sort((x, y) => gearScore(y) - gearScore(x))[0];
        const cur = s.roster.find((r) => r.uid === m.uid)!;
        // Don't break up a worn set for a slightly better single piece.
        const other = cur.gear[1 - slot];
        const keepsSet = gearSetsUnlocked(s) && cur.gear[slot] && other && setOf(cur.gear[slot]!) && setOf(cur.gear[slot]!) === setOf(other) && cur.gear[slot]!.item !== other.item;
        if (bag && gearScore(bag) > gearScore(cur.gear[slot] ?? null) + (keepsSet ? SET_SCORE : 0)) s = equipGear(s, content, m.uid, bag.id, slot);
      }
    }
    enhance();
  };

  /**
   * Once gear enhancement opens: craft stat charms with spare gold, slot the best charms into the
   * top team's sockets, and polish the top team's gear while keeping a gold cushion.
   */
  const enhance = () => {
    if (!enhanceUnlocked(s)) return;
    const charmScore = (id: string) => {
      const c = content.items.get(id)?.charm;
      return c ? Object.values(c.stats).reduce((a: number, v) => a + (v ?? 0), 0) + 6 * c.effects.length : 0;
    };
    for (const r of visibleRecipes(s, content)) {
      if (!content.items.get(r.output)?.charm || !recipeTierOpen(s, r)) continue;
      if (ownedCount(s, content, r.output) < 2 && s.gold >= 3 * r.gold && !craftProblem(s, content, r.id)) s = craftGear(s, content, r.id, now);
    }
    for (const m of core()) {
      for (const g of equippedGear(s.roster.find((r) => r.uid === m.uid)!)) {
        for (let slot = 0; slot < gearSockets(content, g); slot++) {
          if (g.charms[slot]) continue;
          const charm = Object.keys(s.inventory).filter((id) => content.items.get(id)?.charm).sort((x, y) => charmScore(y) - charmScore(x))[0];
          if (charm) s = socketCharm(s, content, g.id, slot, charm);
        }
      }
    }
    // In League 6 the team is at the level cap, so gold goes into polish with a thinner cushion.
    const cushion = s.unlocks.includes("league-6") ? 1.25 : 2;
    // In League 9, Gold Stars pile up faster than gold: save for the next star before polishing.
    if (savingForStar()) return;
    for (let pass = 0; pass < 10; pass++) {
      let did = false;
      for (const m of core()) {
        for (const g of equippedGear(s.roster.find((r) => r.uid === m.uid)!)) {
          const cost = enhanceCost(content, g);
          if (cost && s.gold >= cost.gold * cushion && !enhanceProblem(s, content, g.id)) {
            s = enhanceGear(s, content, g.id, now);
            did = true;
          }
        }
      }
      if (!did) break;
    }
  };

  /** Once expeditions open: send spare monsters (outside the parties) on the longest trip they can make worthwhile. */
  const expedition = () => {
    if (!expeditionsUnlocked(s)) return;
    const inParty = new Set(s.parties.flatMap((p) => p.members));
    // League 10: keep the next Liberty team home so it can enter the tourney.
    if (finals() && finalsLeft()) for (const m of eligible().slice(0, 6)) inParty.add(m.uid);
    while (s.expeditions.active.length < expeditionSlots(s)) {
      const spare = byPower().filter((m) => !inParty.has(m.uid)).slice(0, 3).map((m) => m.uid);
      if (spare.length === 0) return;
      const power = teamPower(s, content, spare);
      // With star ranks: Gold Stars are the bottleneck, so head for the trip that finds them.
      const starTrip = starRanksUnlocked(s) ? content.bundle.expeditions.find((d) => destinationOpen(s, d) && d.loot.some((l) => l.item === GOLD_STAR)) : undefined;
      const dest = starTrip ?? content.bundle.expeditions.filter((d) => destinationOpen(s, d) && d.power <= power).pop() ?? content.bundle.expeditions[0]!;
      const hours = EXPEDITION_HOURS[EXPEDITION_HOURS.length - 1]!;
      if (expeditionProblem(s, content, dest.id, spare, hours)) return;
      s = startExpedition(s, content, dest.id, spare, hours, now);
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

  /**
   * Star ranks (League 8): the level 99 cap stops mattering once stars open. Rank up the top
   * five (six in League 9), fewest stars first, whenever Gold Stars and gold allow (keeping a small gold cushion).
   */
  const rankUps = () => {
    if (!starRanksUnlocked(s)) return;
    for (let pass = 0; pass < 10; pass++) {
      const ready = core().filter((m) => !rankUpProblem(s, content, m.uid)).sort((a, b) => a.stars - b.stars);
      const pick = ready[0];
      if (!pick) return;
      const cost = rankUpCost(pick.stars)!;
      if (s.gold < cost.gold * 1.1) return;
      s = rankUp(s, content, pick.uid, now);
    }
  };

  /** League 9: a top monster could take its next star now if the gold were there. */
  const savingForStar = () => {
    if (!s.unlocks.includes("league-9") || !starRanksUnlocked(s)) return false;
    return core()
      .some((m) => {
        const cost = rankUpCost(m.stars);
        return cost !== null && m.level >= 99 && (s.inventory[GOLD_STAR] ?? 0) >= cost.goldStars && s.gold < cost.gold * 1.1;
      });
  };

  /** Legendary dens (League 8): once an hour, take the top five into every open den not yet won today. */
  const dens = () => {
    for (const den of activeDens(s, content, now)) {
      const team = byPower().slice(0, den.teamSize).map((m) => m.uid);
      if (denProblem(s, content, den.id, team, now)) continue;
      s = challengeDen(s, content, den.id, team, now).state;
    }
  };

  reassign();
  for (let minute = 0; minute < maxMinutes; minute += 10) {
    now += 10 * ENCOUNTER_MS;
    s = advance(s, content, now).state;
    tend();
    rankUps();
    workshop();
    expedition();
    if (minute % 60 === 0) {
      dens();
      fuseSpares(minute);
      arrangeGrids();
      recruitForFinals();
    }
    const next = nextMain();
    if (!next) break;
    // Its best monsters, or in League 10 its best six that haven't won an earlier Liberty round.
    const team = eligible()
      .slice(0, next.teamSize)
      .map((m) => m.uid);
    attempts[next.id] = (attempts[next.id] ?? 0) + 1;
    // With relics: bring the first one (the bot doesn't weigh relics against each other).
    const relic = usableRelics(s)[0] ?? null;
    // Liberty gauntlets punish stalling, so every other attempt goes all-out on attack.
    const tactic = next.restrict?.noRepeats && attempts[next.id]! % 2 === 0 ? "attack" : "balanced";
    const { state, run } = runTourney(s, content, next.id, team, now, tactic, relic);
    s = state;
    if (run.won) {
      clearedAt[next.id] = (now - start) / 60_000;
      goldAt[next.id] = s.gold;
      if (next.id === opts.stopAfter) break;
      if (next.restrict?.noRepeats) retireGear();
    }
    reassign();
  }
  return { clearedAt, attempts, fusions, goldAt, finalState: s };
}
