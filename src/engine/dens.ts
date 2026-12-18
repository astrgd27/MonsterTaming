import type { ContentIndex } from "./data/load";
import type { Den } from "./data/schema";
import { runBattle } from "./battle/sim";
import type { BattleResult, Tactic } from "./battle/types";
import { rosterLimit } from "./buildings";
import { awayUids } from "./expeditions";
import { MAX_LEVEL } from "./leveling";
import { ownedMember } from "./member";
import { mythicTeamProblem } from "./gear";
import { perkGoldMult } from "./perks";
import { Rng } from "./rng";
import { dayNumber } from "./rotation";
import { GOLD_STAR } from "./stars";
import { addFeed, addItem, createMonster, findMonster, type GameState } from "./state";
import { areaConditions, areaWeather } from "./weather";
import { isAreaOpen } from "./world";

/**
 * Legendary dens (Hollywood Showdown tier 2). Each rank S legendary has one den (dens.json) in one
 * area that opens on certain weekdays and/or when that area's daily weather matches. The player
 * enters a den by hand, like a tourney: one boss fight against the legendary at level 99 with
 * stars and a bigger HP pool, flanked by two escorts. A win pays Gold Stars and gold and rolls a seeded tame chance;
 * the fourth win (or any later one) always tames it if luck hasn't yet. With a full barn there's no roll. One win per den per local day, and the day
 * never rolls back (a clock set backward can't reopen a den already won).
 */
export const DENS_UNLOCK = "legendary-dens";
/** Chance to tame the legendary on a win, while the player owns none. */
export const DEN_TAME_CHANCE = 0.25;
/** The win that always tames it, if it hasn't joined yet. */
export const DEN_GUARANTEED_WIN = 4;
/** Gold Stars per den win, plus a bonus the first time each den is beaten. */
export const DEN_GOLD_STARS = 3;
export const DEN_FIRST_WIN_GOLD_STARS = 5;
export const DEN_GOLD = 8000;

export function densUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return state.unlocks.includes(DENS_UNLOCK);
}

/** True when a den opens on a date (ignoring unlocks): its weekday and its area's weather that day. */
export function denOpensOn(content: ContentIndex, den: Den, date: Date): boolean {
  if (den.days?.length && !den.days.includes(date.getDay())) return false;
  if (den.weather?.length && !den.weather.includes(areaWeather(content, den.area, date))) return false;
  return true;
}

/** Dens open to the player at a time: none before the unlock, and only in open areas. */
export function activeDens(state: GameState, content: ContentIndex, now: number): Den[] {
  if (!densUnlocked(state)) return [];
  const date = new Date(now);
  return content.bundle.dens.filter((d) => isAreaOpen(state, content, d.area) && denOpensOn(content, d, date));
}

/** True when the den was already won today (or on a "later" day, if the clock went backward). */
export function denWonToday(state: GameState, denId: string, now: number): boolean {
  const last = state.dens.lastWin[denId];
  return last !== undefined && last >= dayNumber(new Date(now));
}

/** Why a team can't challenge a den right now, or null if it can. */
export function denProblem(state: GameState, content: ContentIndex, denId: string, uids: string[], now: number): string | null {
  if (!densUnlocked(state)) return "Legendary dens open with the Hollywood Showdown: Backlot Brawl.";
  const den = content.dens.get(denId);
  if (!den) return "Unknown den.";
  if (!activeDens(state, content, now).includes(den)) return `${den.name} isn't open today.`;
  if (denWonToday(state, denId, now)) return "Already won today. The den is quiet until tomorrow.";
  if (uids.length === 0) return "Pick at least one monster.";
  if (uids.length > den.teamSize) return `A den allows ${den.teamSize} monsters.`;
  if (new Set(uids).size !== uids.length) return "Each monster can only enter once.";
  const away = awayUids(state);
  for (const uid of uids) {
    if (!state.roster.some((m) => m.uid === uid)) return "Unknown monster.";
    if (away.has(uid)) return "That monster is away on an expedition.";
  }
  return mythicTeamProblem(state, content, uids);
}

export interface DenRun {
  den: string;
  won: boolean;
  result: BattleResult;
  weather?: string;
  terrain?: string;
  goldStars: number;
  gold: number;
  /** All-time wins at this den after this run. */
  wins: number;
  /** The legendary that joined, if it did. */
  tamed?: string;
  /** The barn was full, so the legendary couldn't join this time (no tame roll). */
  barnFull?: boolean;
}

/** Fights a den's boss. Always started by the player; nothing in the idle loop calls this. */
export function challengeDen(state: GameState, content: ContentIndex, denId: string, uids: string[], now: number, tactic: Tactic = "balanced"): { state: GameState; run: DenRun } {
  const problem = denProblem(state, content, denId, uids, now);
  if (problem) throw new Error(problem);
  const den = content.dens.get(denId)!;
  const s = structuredClone(state);
  const rng = new Rng(s.rng);
  const team = uids.map((uid) => findMonster(s, uid));
  const conditions = areaConditions(s, content, den.area, now);
  const result = runBattle(content, {
    seed: rng.nextUint32(),
    ...conditions,
    teams: [
      { name: "You", tactic, members: team.map((m) => ownedMember(s, content, m)) },
      { name: den.name, members: [{ species: den.species, level: den.level, stars: den.stars, hpMult: den.hpMult }, ...den.escorts.map((e) => ({ species: e.species, level: e.level, stars: e.stars }))] },
    ],
  });
  const won = result.winner === 0;
  const name = content.species.get(den.species)!.name;
  const run: DenRun = { den: denId, won, result, ...conditions, goldStars: 0, gold: 0, wins: s.dens.wins[denId] ?? 0 };
  if (won) {
    for (const m of team) m.battlesWon++;
    run.wins = (s.dens.wins[denId] ?? 0) + 1;
    s.dens.wins[denId] = run.wins;
    s.dens.lastWin[denId] = dayNumber(new Date(now));
    if (!s.season.densBeaten.includes(denId)) s.season.densBeaten.push(denId);
    run.goldStars = DEN_GOLD_STARS + (run.wins === 1 ? DEN_FIRST_WIN_GOLD_STARS : 0);
    addItem(s, GOLD_STAR, run.goldStars);
    run.gold = Math.round(DEN_GOLD * perkGoldMult(s));
    s.gold += run.gold;
    run.barnFull = s.roster.length >= rosterLimit(s);
    // Only while the player doesn't own one (a released legendary can be won back).
    const owned = s.roster.some((m) => m.species === den.species);
    if (!owned && !run.barnFull) {
      // Roll first so the RNG stream is the same whether or not the guarantee kicks in.
      const lucky = rng.chance(DEN_TAME_CHANCE);
      if (lucky || run.wins >= DEN_GUARANTEED_WIN) {
        const m = createMonster(s, content, den.species, MAX_LEVEL, rng, now);
        m.origin = "legendary";
        s.roster.push(m);
        if (!s.discovered.includes(den.species)) s.discovered.push(den.species);
        if (!s.dens.tamed.includes(denId)) s.dens.tamed.push(denId);
        run.tamed = m.uid;
      }
    }
    const note = run.tamed ? ` ${name} joined your ranch!` : run.barnFull && !owned ? ` ${name} looked your way, but the barn is full.` : "";
    addFeed(s, now, `Your team beat ${name} in ${den.name}! +${run.goldStars} Gold Stars.${note}`);
  } else {
    addFeed(s, now, `${name} held its ground in ${den.name}.`);
  }
  s.rng = rng.state();
  return { state: s, run };
}
