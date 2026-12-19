import type { ContentIndex } from "./data/load";
import type { Rank, TourneyFight } from "./data/schema";
import type { Tactic } from "./battle/types";
import { LIBERTY_MEDAL } from "./cups";
import { awayUids } from "./expeditions";
import { gainItem, mythicTeamProblem } from "./gear";
import { runGauntlet, type GauntletFight } from "./gauntlet";
import { POST_GAME_UNLOCK, postGameUnlocked } from "./liberty";
import { ownedMember } from "./member";
import { Rng } from "./rng";
import { dayNumber } from "./rotation";
import { GOLD_STAR } from "./stars";
import { addFeed, findMonster, type GameState } from "./state";

/**
 * Marathon mode (post-game): an endless gauntlet. A team of six fights one opponent team after
 * another with no healing; opponents are level 99 and get tougher each fight (more of them, then
 * star tiers, mutations, mythic gear, higher ranks and finally bigger HP pools). Score = fights won.
 * The run ends at the first loss or draw (each fight has the usual round limit) or after
 * MARATHON_MAX_FIGHTS, so it can never loop forever.
 *
 * Opponents and battle seeds are a pure function of the local day and the fight number, so every
 * run on a day meets the same fights (the save's RNG is never used). The first run of a day that
 * isn't marked practice is the scored run: it sets the day's best, the personal best, and pays the
 * milestones it reached. Every other run is practice and changes nothing. The scored day never
 * rolls back: with the clock set backward, the last scored day still counts as today.
 */
export const MARATHON_UNLOCK = POST_GAME_UNLOCK;
export const MARATHON_TEAM_SIZE = 6;
export const MARATHON_MAX_FIGHTS = 200;
/** Paid by the day's scored run, for each milestone it reaches. */
export const MARATHON_MILESTONES: readonly { wins: number; gold: number; goldStars: number; libertyMedals: number; catalysts: number }[] = [
  { wins: 10, gold: 20_000, goldStars: 3, libertyMedals: 0, catalysts: 0 },
  { wins: 20, gold: 0, goldStars: 8, libertyMedals: 1, catalysts: 0 },
  { wins: 30, gold: 0, goldStars: 0, libertyMedals: 1, catalysts: 1 },
];
/** Battle logs kept for the replay of the last few fights (earlier ones are dropped from the run). */
const KEEP_LOGS = 3;

export function marathonUnlocked(state: GameState | { unlocks: readonly string[] }) {
  return postGameUnlocked(state);
}

/** The Marathon day used at `now`: today, or the last scored day if the clock went backward. */
export function marathonDay(state: GameState, now: number): number {
  return Math.max(dayNumber(new Date(now)), state.postGame.marathon.day);
}

/** True when today's scored run is still open. */
export function scoredRunOpen(state: GameState, now: number): boolean {
  return state.postGame.marathon.day < marathonDay(state, now);
}

/** Opponent pool for a rank band: no event species and no Grand monsters. */
function pool(content: ContentIndex, ranks: readonly Rank[]): string[] {
  return content.bundle.species.filter((s) => ranks.includes(s.rank) && !s.event && !s.grand).map((s) => s.id);
}

/** How fight i (0-based) scales: foes, stars, ranks, mutation and mythic gear chance, HP. */
export function marathonScaling(i: number) {
  return {
    foes: i < 15 ? 3 : i < 35 ? 4 : i < 60 ? 5 : 6,
    stars: Math.min(5, Math.floor(i / 8)),
    ranks: (i < 15 ? ["C", "B"] : i < 35 ? ["B", "A"] : i < 70 ? ["A", "S"] : ["A", "S", "X"]) as Rank[],
    mutationChance: Math.min(0.8, i / 60),
    mythicChance: i < 50 ? 0 : Math.min(0.6, (i - 50) / 50),
    hpMult: i < 80 ? 1 : 1 + (i - 79) * 0.05,
  };
}

/** Fight i of a day's Marathon and its battle seed (pure: day and fight number only). */
export function marathonFight(content: ContentIndex, day: number, i: number): { fight: TourneyFight; seed: number; hpMult: number } {
  const rng = Rng.fromSeed(`marathon-${day}-${i}`);
  const sc = marathonScaling(i);
  const species = pool(content, sc.ranks);
  const catalysts = content.bundle.items.filter((it) => it.catalyst);
  const gear = content.bundle.items.filter((it) => it.gear?.mythic).map((it) => it.id);
  const team: TourneyFight["team"] = [];
  for (let k = 0; k < sc.foes; k++) {
    const member: TourneyFight["team"][number] = { species: rng.pick(species), level: 99, stars: sc.stars };
    if (rng.chance(sc.mutationChance)) {
      const cat = rng.pick(catalysts);
      member.mutation = { catalyst: cat.id, trait: rng.pick(cat.catalyst!.traits) };
    }
    if (rng.chance(sc.mythicChance)) {
      const free = gear.filter((g) => !team.some((t) => t.mythicGear === g));
      if (free.length) member.mythicGear = rng.pick(free);
    }
    team.push(member);
  }
  const weather = rng.pick(content.bundle.weather).id;
  const terrain = content.bundle.terrains.length ? rng.pick(content.bundle.terrains).id : undefined;
  return { fight: { name: `Leg ${i + 1}`, team, weather, ...(terrain ? { terrain } : {}) }, seed: rng.nextUint32(), hpMult: sc.hpMult };
}

/** Why a team can't start a Marathon run, or null if it can. */
export function marathonProblem(state: GameState, content: ContentIndex, uids: string[]): string | null {
  if (!marathonUnlocked(state)) return "Marathon mode opens after you win the Liberty League Finals.";
  if (uids.length === 0) return "Pick at least one monster.";
  if (uids.length > MARATHON_TEAM_SIZE) return `A Marathon team has up to ${MARATHON_TEAM_SIZE} monsters.`;
  if (new Set(uids).size !== uids.length) return "Each monster can only enter once.";
  const away = awayUids(state);
  for (const uid of uids) {
    if (!state.roster.some((m) => m.uid === uid)) return "Unknown monster.";
    if (away.has(uid)) return "That monster is away on an expedition.";
  }
  return mythicTeamProblem(state, content, uids);
}

export interface MarathonRun {
  day: number;
  wins: number;
  scored: boolean;
  /** Ended by the fight cap rather than a loss. */
  capped: boolean;
  newPersonalBest: boolean;
  /** Milestones (wins) this run paid. */
  milestones: number[];
  gold: number;
  items: { item: string; count: number }[];
  /** The last few fights, with battle logs for replay. */
  fights: GauntletFight[];
  /** How many fights were fought in all. */
  fought: number;
}

/** The catalyst a day's 30-win milestone pays (rotates through the catalysts in content order). */
export function marathonCatalyst(content: ContentIndex, day: number): string {
  const cats = content.bundle.items.filter((i) => i.catalyst);
  return cats[day % cats.length]!.id;
}

/**
 * Runs a Marathon. Always started by the player. A practice run (or any run after the day's scored
 * one) returns the original state untouched.
 */
export function runMarathon(
  state: GameState,
  content: ContentIndex,
  uids: string[],
  now: number,
  opts: { practice?: boolean; tactic?: Tactic; maxFights?: number } = {},
): { state: GameState; run: MarathonRun } {
  const problem = marathonProblem(state, content, uids);
  if (problem) throw new Error(problem);
  const day = marathonDay(state, now);
  const scored = !opts.practice && scoredRunOpen(state, now);
  const team = uids.map((uid) => ownedMember(state, content, findMonster(state, uid)));
  // A shorter cap may be asked for (tests); never a longer one.
  const cap = Math.min(MARATHON_MAX_FIGHTS, Math.max(1, Math.floor(opts.maxFights ?? MARATHON_MAX_FIGHTS)));
  const { won, fights } = runGauntlet(content, state.unlocks, team, (i) => (i < cap ? marathonFight(content, day, i) : null), opts.tactic ?? "balanced");
  const wins = fights.filter((f) => f.result.winner === 0).length;
  const run: MarathonRun = {
    day,
    wins,
    scored,
    capped: won,
    newPersonalBest: false,
    milestones: [],
    gold: 0,
    items: [],
    fights: fights.slice(-KEEP_LOGS),
    fought: fights.length,
  };
  if (!scored) return { state, run };
  const s = structuredClone(state);
  const m = s.postGame.marathon;
  m.day = day;
  m.best = wins;
  if (wins > m.personalBest) {
    m.personalBest = wins;
    run.newPersonalBest = true;
  }
  const items = new Map<string, number>();
  for (const ms of MARATHON_MILESTONES) {
    if (wins < ms.wins) continue;
    run.milestones.push(ms.wins);
    run.gold += ms.gold;
    if (ms.goldStars) items.set(GOLD_STAR, (items.get(GOLD_STAR) ?? 0) + ms.goldStars);
    if (ms.libertyMedals) items.set(LIBERTY_MEDAL, (items.get(LIBERTY_MEDAL) ?? 0) + ms.libertyMedals);
    if (ms.catalysts) items.set(marathonCatalyst(content, day), (items.get(marathonCatalyst(content, day)) ?? 0) + ms.catalysts);
  }
  s.gold += run.gold;
  run.items = [...items].map(([item, count]) => ({ item, count }));
  for (const i of run.items) gainItem(s, content, i.item, i.count);
  addFeed(
    s,
    now,
    `🏃 Marathon: ${wins} fight${wins === 1 ? "" : "s"} won${run.newPersonalBest ? " (a new personal best!)" : ""}.${run.milestones.length ? ` Milestones: ${run.milestones.join(", ")}.` : ""}`,
  );
  return { state: s, run };
}

