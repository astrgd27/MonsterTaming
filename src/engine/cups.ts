import type { ContentIndex } from "./data/load";
import { RANKS, type Species, type WeeklyCup } from "./data/schema";
import type { Tactic } from "./battle/types";
import { awayUids } from "./expeditions";
import { gainItem, mythicTeamProblem } from "./gear";
import { runGauntlet, type GauntletFight } from "./gauntlet";
import { POST_GAME_UNLOCK, postGameUnlocked } from "./liberty";
import { ownedMember } from "./member";
import { GRAND_ONE_FAMILY_PROBLEM } from "./tourney";
import { Rng } from "./rng";
import { dayNumber } from "./rotation";
import { GOLD_STAR } from "./stars";
import { addFeed, createMonster, findMonster, type GameState } from "./state";

/**
 * Weekly cups (post-game). One cup from cups.json runs each week; weeks turn over at local midnight
 * at the start of CUP_RESET_WEEKDAY (Monday). The cup is a pure function of the week number
 * (cups[week mod pool size]), so it is the same online, offline and in tests, and the pool cycles.
 * Each week's cup pays its rewards once, on the first win that week; entering again after a win
 * (or losing) pays nothing. The week used for rewards never rolls backward: a clock set back still
 * counts as the latest week entered, so an old week can't be won again.
 */
export const CUPS_UNLOCK = POST_GAME_UNLOCK;
/** 0 = Sunday ... 6 = Saturday: the local weekday each cup week starts. */
export const CUP_RESET_WEEKDAY = 1;
export const CUP_TEAM_SIZE = 6;
/** Paid once per cup week, on the first win. */
export const CUP_REWARD = { gold: 25_000, goldStars: 15, libertyMedals: 1, catalysts: 2 } as const;
export const LIBERTY_MEDAL = "liberty-medal";
/** Level of a cup's prize monster when it joins. */
export const CUP_PRIZE_LEVEL = 50;

/** Day number 4 (1970-01-05) was a Monday; weeks are counted from the CUP_RESET_WEEKDAY on or before it. */
const EPOCH_WEEK_START = 4 - ((1 - CUP_RESET_WEEKDAY + 7) % 7);

/** The cup week of a local date: weeks since the first reset weekday of 1970. */
export function cupWeekOf(date: Date): number {
  return Math.floor((dayNumber(date) - EPOCH_WEEK_START) / 7);
}

/** The cup week used at `now`: this week, or the latest week already entered if the clock went back. */
export function currentCupWeek(state: GameState, now: number): number {
  return Math.max(cupWeekOf(new Date(now)), state.postGame.cup.week);
}

/**
 * The cup for a week number: cycles through the cups already in the rotation that week, in content
 * order. A cup added later carries `sinceWeek`, so every week before it keeps the cup it always had.
 */
export function cupForWeek(content: ContentIndex, week: number): WeeklyCup {
  const pool = content.bundle.cups.filter((c) => c.sinceWeek === undefined || c.sinceWeek <= week);
  return pool[((week % pool.length) + pool.length) % pool.length]!;
}

/** The cup running at `now` for this save, or null before post-game. */
export function currentCup(state: GameState, content: ContentIndex, now: number): WeeklyCup | null {
  if (!postGameUnlocked(state)) return null;
  return cupForWeek(content, currentCupWeek(state, now));
}

/** True when this week's cup rewards have already been paid. */
export function cupWonThisWeek(state: GameState, now: number): boolean {
  return state.postGame.cup.wonWeek >= currentCupWeek(state, now);
}

/** The catalyst a week's cup pays (rotates through the catalysts in content order). */
export function cupCatalyst(content: ContentIndex, week: number): string {
  const cats = content.bundle.items.filter((i) => i.catalyst);
  return cats[((week % cats.length) + cats.length) % cats.length]!.id;
}

/** Why one monster can't enter a cup, or null if it can. */
export function cupEntryProblem(content: ContentIndex, cup: WeeklyCup, m: { species: string; origin: string }): string | null {
  const sp = content.species.get(m.species);
  if (!sp) return "Unknown monster.";
  const r = cup.restrict;
  if (r.maxRank && RANKS.indexOf(sp.rank) > RANKS.indexOf(r.maxRank)) return `Only rank ${r.maxRank} and below may enter.`;
  if (r.oneFamily && sp.grand) return GRAND_ONE_FAMILY_PROBLEM;
  if (r.noFused && m.origin === "fused") return "No fusions allowed: fused monsters can't enter.";
  if (r.noFused && m.origin === "summoned") return "No fusions allowed: only tamed or hatched monsters may enter, not re-summoned ones.";
  return null;
}

/** Why a team can't enter this week's cup, or null if it can. */
export function cupProblem(state: GameState, content: ContentIndex, uids: string[], now: number): string | null {
  const cup = currentCup(state, content, now);
  if (!cup) return "Weekly cups open after you win the Liberty League Finals.";
  if (uids.length === 0) return "Pick at least one monster.";
  if (uids.length > CUP_TEAM_SIZE) return `A cup allows ${CUP_TEAM_SIZE} monsters.`;
  if (new Set(uids).size !== uids.length) return "Each monster can only enter once.";
  const away = awayUids(state);
  const team: Species[] = [];
  for (const uid of uids) {
    const m = state.roster.find((r) => r.uid === uid);
    if (!m) return "Unknown monster.";
    if (away.has(uid)) return "That monster is away on an expedition.";
    const problem = cupEntryProblem(content, cup, m);
    if (problem) return problem;
    team.push(content.species.get(m.species)!);
  }
  if (cup.restrict.oneFamily && new Set(team.map((sp) => sp.family)).size > 1) return "One family only: every team member must share a family.";
  if (cup.restrict.oneElement && !team[0]!.elements.some((e) => team.every((sp) => sp.elements.includes(e)))) return "The whole team must share an element.";
  const min = cup.restrict.minFamily;
  if (min && team.filter((sp) => sp.family === min.family).length < min.count) {
    return `Bring at least ${min.count} ${content.families.get(min.family)?.name ?? min.family} monsters.`;
  }
  return cup.restrict.noMythicGear ? null : mythicTeamProblem(state, content, uids);
}

export interface CupRun {
  cup: string;
  week: number;
  won: boolean;
  /** True when this run paid the week's rewards. */
  paid: boolean;
  /** Uid of the cup's prize monster when this run awarded it (first win of that cup ever). */
  prize?: string;
  fights: GauntletFight[];
  gold: number;
  items: { item: string; count: number }[];
}

/**
 * Runs this week's cup. Always started by the player. No XP or gold except the once-a-week prize;
 * the level cap scales stronger monsters down for the fights, and a no-mythic-gear cup leaves every
 * mythic piece out of battle.
 */
export function runCup(state: GameState, content: ContentIndex, uids: string[], now: number, tactic: Tactic = "balanced"): { state: GameState; run: CupRun } {
  const problem = cupProblem(state, content, uids, now);
  if (problem) throw new Error(problem);
  const week = currentCupWeek(state, now);
  const cup = cupForWeek(content, week);
  const s = structuredClone(state);
  s.postGame.cup.week = week;
  const rng = new Rng(s.rng);
  const team = uids.map((uid) => {
    const member = ownedMember(s, content, findMonster(s, uid));
    if (cup.restrict.levelCap) member.level = Math.min(member.level, cup.restrict.levelCap);
    if (cup.restrict.noMythicGear) delete member.mythicGear;
    return member;
  });
  const seeds = cup.fights.map(() => rng.nextUint32());
  const { won, fights } = runGauntlet(content, s.unlocks, team, (i) => (i < cup.fights.length ? { fight: cup.fights[i]!, seed: seeds[i]! } : null), tactic);
  s.rng = rng.state();
  const run: CupRun = { cup: cup.id, week, won, paid: false, fights, gold: 0, items: [] };
  if (won && s.postGame.cup.wonWeek < week) {
    s.postGame.cup.wonWeek = week;
    run.paid = true;
    run.gold = CUP_REWARD.gold;
    s.gold += run.gold;
    run.items = [
      { item: GOLD_STAR, count: CUP_REWARD.goldStars },
      { item: LIBERTY_MEDAL, count: CUP_REWARD.libertyMedals },
      { item: cupCatalyst(content, week), count: CUP_REWARD.catalysts },
    ];
    for (const i of run.items) gainItem(s, content, i.item, i.count);
    addFeed(s, now, `${cup.emoji} Your team won the ${cup.name}! +${run.gold} gold, ${CUP_REWARD.goldStars} Gold Stars, a Liberty Medal and ${CUP_REWARD.catalysts} catalysts.`);
  } else if (won) {
    addFeed(s, now, `${cup.emoji} Your team won the ${cup.name} again. This week's prize was already claimed.`);
  } else {
    addFeed(s, now, `${cup.emoji} Your team fell in the ${cup.name} after ${fights.filter((f) => f.result.winner === 0).length} wins.`);
  }
  // The cup's prize monster comes once ever, on its first win (the unlock key records it). It joins
  // even when the barn is full, so the one chance at it is never lost.
  if (won && cup.prize && !s.unlocks.includes(cup.prize.unlock)) {
    const m = createMonster(s, content, cup.prize.species, CUP_PRIZE_LEVEL, rng, now);
    s.rng = rng.state();
    s.roster.push(m);
    s.unlocks.push(cup.prize.unlock);
    if (!s.discovered.includes(m.species)) s.discovered.push(m.species);
    run.prize = m.uid;
    addFeed(s, now, `${cup.emoji} The ${content.species.get(m.species)!.name} joined your ranch, belt and all!`);
  }
  return { state: s, run };
}
