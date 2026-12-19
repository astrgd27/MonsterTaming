import type { ContentIndex } from "./data/load";
import type { Tourney } from "./data/schema";
import { runBattle } from "./battle/sim";
import type { BattleResult, Tactic } from "./battle/types";
import { grantXp, xpGapMultiplier, xpValue, type LevelUp } from "./leveling";
import { Rng } from "./rng";
import { CARE_TICK_MS, CARE_UNLOCK } from "./care";
import { tryEvolve, type Evolution } from "./evolution";
import { ownedMember } from "./member";
import { addFeed, findMonster, type GameState, type MonsterInstance } from "./state";
import { gainItem, mythicTeamProblem } from "./gear";
import { opponentMutation } from "./mutation";
import { awayUids } from "./expeditions";
import { relicFightHeal, relicProblem } from "./relics";
import { syncGridSize } from "./traitgrid";
import { fightConditions } from "./weather";
import { perkGoldMult, perkXpMult } from "./perks";
import { recordLibertyClear, repeatProblem } from "./liberty";

export type TourneyStatus = "locked" | "open" | "cleared";

/**
 * Content updates can add grants to tourneys a save already cleared (a new family joining an old
 * tier). On load, every tourney cleared this Season or an earlier one hands over any grant the save
 * is missing. Pure: returns the same state when nothing is missing.
 */
export function syncTourneyGrants(state: GameState, content: ContentIndex, now: number): GameState {
  const cleared = new Set([...state.clearedTourneys, ...state.season.pastClears]);
  const missing = content.bundle.tourneys.filter((t) => cleared.has(t.id)).flatMap((t) => t.grants).filter((g, i, all) => !state.unlocks.includes(g) && all.indexOf(g) === i);
  if (!missing.length) return state;
  const s = structuredClone(state);
  s.unlocks.push(...missing);
  if (missing.includes(CARE_UNLOCK)) s.careTickAt = now + CARE_TICK_MS;
  syncGridSize(s);
  addFeed(s, now, `New in this version: ${missing.map((g) => content.unlocks.get(g)?.name ?? g).join(", ")}.`);
  return s;
}

export function tourneyStatus(state: GameState, t: Tourney): TourneyStatus {
  if (state.clearedTourneys.includes(t.id)) return "cleared";
  if (t.requires && !state.unlocks.includes(t.requires)) return "locked";
  return "open";
}

export interface TourneyFightResult {
  name: string;
  result: BattleResult;
  weather?: string;
  terrain?: string;
}

export interface TourneyRun {
  tourney: string;
  won: boolean;
  firstClear: boolean;
  fights: TourneyFightResult[];
  gold: number;
  granted: string[];
  /** Items given on first clear. */
  items: { item: string; count: number }[];
  levelUps: LevelUp[];
  evolutions: Evolution[];
  /** The relic the team brought, if any. */
  relic?: string;
}

/** Why a monster can't enter under a tourney's restrictions, or null if it can. */
export function entryProblem(content: ContentIndex, t: Tourney, speciesId: string): string | null {
  const sp = content.species.get(speciesId);
  if (!sp) return "Unknown monster.";
  const r = t.restrict;
  if (!r) return null;
  const problems: string[] = [];
  if (r.sizes && !r.sizes.includes(sp.size)) problems.push(`Only ${r.sizes.join(" or ")} monsters may enter.`);
  if (r.families && !r.families.includes(sp.family)) {
    problems.push(`Only ${r.families.map((f) => content.families.get(f)?.name ?? f).join(" or ")} monsters may enter.`);
  }
  if (r.elements && !sp.elements.some((e) => r.elements!.includes(e))) {
    problems.push(`Only ${r.elements.map((e) => content.elements.get(e)?.name ?? e).join(", ").replace(/, ([^,]*)$/, " or $1")} monsters may enter.`);
  }
  if (r.match === "any") {
    const listed = [r.sizes, r.families, r.elements].filter((x) => x).length;
    if (listed === 0 || problems.length < listed) return null;
    return t.rules[0] ? `${t.rules[0]}.` : problems.join(" ");
  }
  return problems[0] ?? null;
}

/** Checks a tourney's special rules against a team. Returns a problem or null. */
export function teamProblem(state: GameState, content: ContentIndex, t: Tourney, uids: string[]): string | null {
  if (uids.length === 0) return "Pick at least one monster.";
  if (uids.length > t.teamSize) return `This tourney allows ${t.teamSize} monsters.`;
  if (new Set(uids).size !== uids.length) return "Each monster can only enter once.";
  // Party members may enter: a tourney resolves instantly, then they go back to their area.
  // Monsters away on an expedition can't.
  const away = awayUids(state);
  for (const uid of uids) {
    const m = state.roster.find((r) => r.uid === uid);
    if (!m) return "Unknown monster.";
    if (away.has(uid)) return "That monster is away on an expedition.";
    const problem = entryProblem(content, t, m.species) ?? originProblem(t, m) ?? repeatProblem(state, content, t, uid);
    if (problem) return problem;
  }
  return oneFamilyProblem(content, t, uids.map((uid) => state.roster.find((r) => r.uid === uid)!.species)) ?? mythicTeamProblem(state, content, uids);
}

/** Grand monsters would make a one-family team on their own, so one-family rules leave them out. */
export const GRAND_ONE_FAMILY_PROBLEM = "Grand Americana monsters can't enter one-family events.";

/** The one-family rule (restrict.oneFamily): every team member shares a family (and none is a Grand monster). */
export function oneFamilyProblem(content: ContentIndex, t: Tourney, species: readonly string[]): string | null {
  if (!t.restrict?.oneFamily) return null;
  if (species.some((id) => content.species.get(id)?.grand)) return GRAND_ONE_FAMILY_PROBLEM;
  const families = new Set(species.map((id) => content.species.get(id)?.family));
  return families.size > 1 ? "One family only: every team member must share a family." : null;
}

/**
 * The no-fusions rule (restrict.noFused): only monsters that were tamed or hatched may enter.
 * Fused and re-summoned monsters can't. The starter, tamed legendaries and monsters from saves
 * older than v9 whose origin is unknown count as allowed.
 */
export function originProblem(t: Tourney, m: Pick<MonsterInstance, "origin">): string | null {
  if (!t.restrict?.noFused) return null;
  if (m.origin === "fused") return "No fusions allowed: fused monsters can't enter.";
  if (m.origin === "summoned") return "No fusions allowed: only tamed or hatched monsters may enter, not re-summoned ones.";
  return null;
}

/**
 * Runs a tourney gauntlet: every fight in order, no healing between fights. Monsters that
 * faint stay down. Always started by the player; nothing in the idle loop calls this.
 */
export function runTourney(
  state: GameState,
  content: ContentIndex,
  tourneyId: string,
  uids: string[],
  now: number,
  tactic: Tactic = "balanced",
  relic: string | null = null,
): { state: GameState; run: TourneyRun } {
  const t = content.tourneys.get(tourneyId);
  if (!t) throw new Error("Unknown tourney.");
  const status = tourneyStatus(state, t);
  if (status === "locked") throw new Error("This tourney is still locked.");
  const problem = teamProblem(state, content, t, uids);
  if (problem) throw new Error(problem);
  const relicIssue = relicProblem(state, content, relic);
  if (relicIssue) throw new Error(relicIssue);
  const heal = relicFightHeal(content, relic);

  const s = structuredClone(state);
  const rng = new Rng(s.rng);
  const team = uids.map((uid) => findMonster(s, uid));
  const health = new Map(team.map((m) => [m.uid, { hp: undefined as number | undefined, mp: undefined as number | undefined }]));
  const fights: TourneyFightResult[] = [];
  const levelUps: LevelUp[] = [];
  let won = true;

  /** Max HP/MP from the last fight, for relic heals between fights. */
  const maxes = new Map<string, { hp: number; mp: number }>();
  for (const fight of t.fights) {
    // A fight-heal relic restores a share of max HP/MP to standing monsters before each fight.
    for (const [uid, h] of health) {
      const max = maxes.get(uid);
      if (!max || h.hp === 0) continue;
      if (heal.hp && h.hp !== undefined) h.hp = Math.min(max.hp, h.hp + Math.round(max.hp * heal.hp));
      if (heal.mp && h.mp !== undefined) h.mp = Math.min(max.mp, h.mp + Math.round(max.mp * heal.mp));
    }
    const entering = team.filter((m) => health.get(m.uid)!.hp !== 0);
    const conditions = fightConditions(s, fight);
    const result = runBattle(content, {
      seed: rng.nextUint32(),
      ...conditions,
      teams: [
        { name: "You", tactic, members: entering.map((m) => ({ ...ownedMember(s, content, m, relic), hp: health.get(m.uid)!.hp, mp: health.get(m.uid)!.mp })) },
        {
          name: fight.name,
          members: fight.team.map((f) => ({
            species: f.species,
            level: f.level,
            stars: f.stars,
            mutation: f.mutation ? opponentMutation(content, f.species, f.mutation) : undefined,
            mythicGear: f.mythicGear,
          })),
        },
      ],
    });
    fights.push({ name: fight.name, result, ...conditions });
    for (const r of result.teams[0]) {
      health.set(r.uid!, { hp: r.hp, mp: r.mp });
      maxes.set(r.uid!, { hp: r.maxHp, mp: r.maxMp });
    }
    if (result.winner !== 0) {
      won = false;
      break;
    }
    for (const m of entering) m.battlesWon++;
    // Re-runs of a cleared tourney give no XP, so training stays in the idle loop.
    if (status === "cleared") continue;
    const standing = result.teams[0].filter((r) => !r.fainted);
    for (const r of standing) {
      const m = findMonster(s, r.uid!);
      const xp = fight.team.reduce((sum, f) => sum + xpValue(content, f.species, f.level) * xpGapMultiplier(m.level, f.level), 0) * 1.5 * perkXpMult(s);
      const up = grantXp(content, m, xp / standing.length);
      if (up) levelUps.push(up);
    }
  }

  const fightsWon = fights.filter((f) => f.result.winner === 0).length;
  const firstClear = won && status !== "cleared";
  const prize = 40 * t.league * t.tier;
  // Re-clears pay a small token so they can't replace idle play as a gold source.
  const gold = Math.round((status === "cleared" ? (won ? Math.round(prize * 0.1) : 0) : fightsWon * 10 * t.league + (won ? prize * 2 : 0)) * perkGoldMult(s));
  s.gold += gold;
  const granted: string[] = [];
  const items: { item: string; count: number }[] = [];
  if (firstClear) {
    s.clearedTourneys.push(t.id);
    for (const g of t.grants) {
      if (!s.unlocks.includes(g)) {
        s.unlocks.push(g);
        granted.push(g);
        // Care was frozen until now: start its clock fresh instead of back-charging decay.
        if (g === CARE_UNLOCK) s.careTickAt = now + CARE_TICK_MS;
      }
    }
    // The 4x4 trait grid: every grid grows, keeping traits in their rows and columns.
    syncGridSize(s);
    // First-clear items come once ever: a re-clear in a later Season (seasons.ts) skips them.
    if (!s.season.pastClears.includes(t.id)) {
      for (const i of t.items) {
        gainItem(s, content, i.item, i.count);
        items.push({ ...i });
      }
    }
  }
  // Evolution waits until the gauntlet is over so no form changes mid-tourney.
  const evolutions = team.map((m) => tryEvolve(s, content, m, now)).filter((e) => e !== null);
  s.rng = rng.state();
  addFeed(
    s,
    now,
    won
      ? `Your team won ${t.name}!${granted.length ? ` Unlocked: ${granted.map((g) => content.unlocks.get(g)?.name ?? g).join(", ")}.` : ""}${
          items.length ? ` Prizes: ${items.map((i) => `${content.items.get(i.item)?.name ?? i.item}${i.count > 1 ? ` × ${i.count}` : ""}`).join(", ")}.` : ""
        }`
      : `Your team fell in ${t.name} after ${fightsWon} win${fightsWon === 1 ? "" : "s"}.`,
  );
  // League 10: the winning team sits out later rounds, and the final crowns the champion.
  if (firstClear) recordLibertyClear(s, t, uids, now);
  return { state: s, run: { tourney: t.id, won, firstClear, fights, gold, granted, items, levelUps, evolutions, ...(relic ? { relic } : {}) } };
}
