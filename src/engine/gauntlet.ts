import type { ContentIndex } from "./data/load";
import type { TourneyFight } from "./data/schema";
import { runBattle } from "./battle/sim";
import type { BattleResult, MemberInput, Tactic } from "./battle/types";
import { opponentMutation } from "./mutation";
import { fightConditions } from "./weather";

/** One fight of a post-game gauntlet (weekly cup or Marathon). */
export interface GauntletFight {
  name: string;
  result: BattleResult;
  weather?: string;
  terrain?: string;
}

/** A declared fight's opponents as battle input. */
export function opponentMembers(content: ContentIndex, fight: TourneyFight): MemberInput[] {
  return fight.team.map((f) => ({
    species: f.species,
    level: f.level,
    stars: f.stars,
    mutation: f.mutation ? opponentMutation(content, f.species, f.mutation) : undefined,
    mythicGear: f.mythicGear,
  }));
}

/**
 * Runs fights back to back with no healing, like a tourney: HP and MP carry over, fainted monsters
 * stay down (they never enter a later fight), and the run stops at the first loss or draw, or when
 * every team member is down. `next(i)` gives fight i (0-based) and its battle seed, or null when
 * there are no more fights. Pure: reads nothing but its arguments.
 */
export function runGauntlet(
  content: ContentIndex,
  unlocks: readonly string[],
  team: readonly MemberInput[],
  next: (i: number) => { fight: TourneyFight; seed: number; hpMult?: number } | null,
  tactic: Tactic = "balanced",
  opts: { log?: (i: number) => boolean } = {},
): { won: boolean; fights: GauntletFight[] } {
  const health = new Map(team.map((m) => [m.uid!, { hp: undefined as number | undefined, mp: undefined as number | undefined }]));
  const fights: GauntletFight[] = [];
  for (let i = 0; ; i++) {
    const step = next(i);
    if (!step) return { won: true, fights };
    const entering = team.filter((m) => health.get(m.uid!)!.hp !== 0);
    if (!entering.length) return { won: false, fights };
    const conditions = fightConditions({ unlocks }, step.fight);
    const foes = opponentMembers(content, step.fight).map((f) => (step.hpMult && step.hpMult !== 1 ? { ...f, hpMult: step.hpMult } : f));
    const result = runBattle(content, {
      seed: step.seed,
      log: opts.log ? opts.log(i) : true,
      ...conditions,
      teams: [
        { name: "You", tactic, members: entering.map((m) => ({ ...m, hp: health.get(m.uid!)!.hp, mp: health.get(m.uid!)!.mp })) },
        { name: step.fight.name, members: foes },
      ],
    });
    fights.push({ name: step.fight.name, result, ...conditions });
    for (const r of result.teams[0]) health.set(r.uid!, { hp: r.hp, mp: r.mp });
    if (result.winner !== 0) return { won: false, fights };
  }
}
