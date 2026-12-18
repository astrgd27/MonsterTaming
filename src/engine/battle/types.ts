import type { MythicEffect, Skill, StatKey, Stats, TraitEffect } from "../data/schema";
import type { Temperament } from "../state";

/** The one battle control the player sets: how each monster prioritizes its skills. */
export const TACTICS = ["balanced", "attack", "support", "conserve"] as const;
export type Tactic = (typeof TACTICS)[number];

/** One monster entering a battle. Everything but species and level has defaults. */
export interface MemberInput {
  species: string;
  level: number;
  name?: string;
  /** Owned monster id, so results can be written back to the roster. */
  uid?: string;
  plus?: number;
  /** Star tier 0-5 (star ranks): +5% to every stat per star. */
  stars?: number;
  /** Ascended stars 0-5 past the fifth (Ascension): +4% to every stat each. */
  ascended?: number;
  /** Multiplies max HP only (legendary den bosses). Defaults to 1. */
  hpMult?: number;
  potentials?: Partial<Record<StatKey, number>>;
  temperament?: Temperament;
  /** Skills to use; defaults to everything learned by this level (last 6). */
  skills?: string[];
  traits?: string[];
  gear?: string | null;
  /** Gear enhancement level: each level adds ENHANCE_STEP of the gear's stats. */
  gearLevel?: number;
  /** Charm items slotted into the gear's sockets. */
  charms?: string[];
  /** A second piece of gear (gear slot 2, Big Apple Invitational final), with its own level and charms. */
  gear2?: { item: string; level?: number; charms?: string[] };
  /** A piece of mythic gear (mythic-gear unlock): its effect changes how the battle runs. */
  mythicGear?: string;
  /** A mutation (mutation fusion or a mutated opponent): these elements, +10% to every stat and this trait. */
  mutation?: { elements: string[]; trait: string };
  /** Multiplies every stat (care bonus or hunger penalty). Defaults to 1. */
  statMult?: number;
  /** Per-stat multipliers applied after traits (trait grid bingos). */
  statBonus?: Partial<Record<StatKey, number>>;
  /** Extra flat stats added with gear (gear set bonuses). */
  extraStats?: Partial<Record<StatKey, number>>;
  /** Extra passives in trait effect shapes (gear set bonuses, relics), applied after gear. */
  extraEffects?: TraitEffect[];
  /** This monster's skills ignore weather dampening (a relic). */
  weatherShield?: boolean;
  tactic?: Tactic;
  /** Starting HP/MP for gauntlets (carry-over). Defaults to full. */
  hp?: number;
  mp?: number;
}

export interface TeamInput {
  name: string;
  members: MemberInput[];
  tactic?: Tactic;
}

export interface BattleInput {
  teams: [TeamInput, TeamInput];
  seed: string | number;
  /** Monsters fighting at once per side; the rest wait on the bench. */
  activeSlots?: number;
  maxRounds?: number;
  /** Skip building the event log (faster for bulk/offline simulation). */
  log?: boolean;
  /** Weather (weather.json): boosts and dampens skill elements. Omit or "clear" for none. */
  weather?: string;
  /** Terrain (terrains.json): monsters whose species terrain matches get +10% stats. */
  terrain?: string;
}

export type Side = 0 | 1;

export interface ActiveStatus {
  id: string;
  /** Counts down at the end of each of the holder's own turns. */
  turnsLeft: number;
  /** Set when the holder put it on itself this turn, so that turn doesn't count. */
  fresh?: boolean;
}

export interface Combatant {
  key: string;
  side: Side;
  slot: number;
  uid?: string;
  species: string;
  name: string;
  level: number;
  base: Stats;
  maxHp: number;
  maxMp: number;
  hp: number;
  mp: number;
  skills: Skill[];
  tactic: Tactic;
  statuses: ActiveStatus[];
  regen: { hp: number; mp: number };
  resist: Record<string, number>;
  immune: Set<string>;
  active: boolean;
  /** Has been on the field this battle (bench monsters enter once). */
  entered: boolean;
  /** Ignores weather dampening on its own skills. */
  weatherShield?: boolean;
  /** Its species terrain matches the battle's terrain. */
  onHomeTerrain?: boolean;
  /** Elements it defends with: its species' elements, or its mutation's. */
  elements: string[];
  /** Its mythic gear's effect, if any. */
  mythic?: MythicEffect;
  /** Endure (mythic gear) already used this battle. */
  endured?: boolean;
}

export type BattleEvent =
  | {
      t: "start";
      combatants: { key: string; side: Side; name: string; species: string; level: number; hp: number; maxHp: number; mp: number; maxMp: number; active: boolean; homeTerrain?: boolean }[];
      weather?: string;
      terrain?: string;
    }
  | { t: "round"; round: number }
  | { t: "action"; actor: string; skill: string; skillName: string; targets: string[] }
  | { t: "damage"; target: string; amount: number; hp: number; crit: boolean; effect: "normal" | "strong" | "weak" | "none" }
  | { t: "heal"; target: string; amount: number; hp: number }
  | { t: "mp"; target: string; mp: number }
  | { t: "miss"; actor: string; target: string }
  | { t: "status"; target: string; status: string; name: string }
  | { t: "status-blocked"; target: string; status: string }
  | { t: "status-end"; target: string; status: string }
  | { t: "skip"; actor: string; status: string }
  | { t: "dot"; target: string; status: string; amount: number; hp: number }
  | { t: "regen"; target: string; amount: number; hp: number }
  | { t: "faint"; target: string }
  /** Mythic gear: endure kept it standing at 1 HP. */
  | { t: "endure"; target: string }
  | { t: "switch-in"; target: string }
  /** Sudden death starts (damage up, healing halved from here on). */
  | { t: "sudden-death"; round: number }
  /** onHp: the round cap was reached and the winner had more of its total HP left. */
  | { t: "end"; winner: Side | "draw"; rounds: number; onHp?: boolean };

export interface MemberResult {
  key: string;
  uid?: string;
  species: string;
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
  fainted: boolean;
}

export interface BattleResult {
  winner: Side | "draw";
  rounds: number;
  teams: [MemberResult[], MemberResult[]];
  log: BattleEvent[];
}
