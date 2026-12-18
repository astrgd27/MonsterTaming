import type { BattleEvent } from "../engine/battle/types";
import { content } from "../content";

export interface ReplayCombatant {
  key: string;
  side: 0 | 1;
  name: string;
  species: string;
  level: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  active: boolean;
  fainted: boolean;
  statuses: string[];
  /** On its home terrain (+10% stats). */
  homeTerrain?: boolean;
}

export interface ReplayState {
  round: number;
  combatants: Map<string, ReplayCombatant>;
  lines: string[];
  winner: 0 | 1 | "draw" | null;
}

/** Folds the first `count` events into what the screen should show. */
export function replayTo(log: BattleEvent[], count: number): ReplayState {
  const state: ReplayState = { round: 0, combatants: new Map(), lines: [], winner: null };
  const name = (key: string) => state.combatants.get(key)?.name ?? key;
  const say = (line: string) => state.lines.push(line);

  for (const e of log.slice(0, count)) {
    const c = "target" in e ? state.combatants.get(e.target) : undefined;
    switch (e.t) {
      case "start":
        for (const m of e.combatants) state.combatants.set(m.key, { ...m, fainted: m.hp <= 0, statuses: [] });
        if (e.weather) say(`Weather: ${content.weather.get(e.weather)?.name ?? e.weather}.`);
        if (e.terrain) say(`Terrain: ${content.terrains.get(e.terrain)?.name ?? e.terrain}.`);
        break;
      case "round":
        state.round = e.round;
        say(`— Round ${e.round} —`);
        break;
      case "action":
        say(`${name(e.actor)} uses ${e.skillName}!`);
        break;
      case "damage":
        if (c) c.hp = e.hp;
        if (e.effect === "none") say(`It has no effect on ${name(e.target)}.`);
        else say(`${name(e.target)} takes ${e.amount}${e.crit ? " (critical!)" : ""}${e.effect === "strong" ? " — super effective" : e.effect === "weak" ? " — not very effective" : ""}.`);
        break;
      case "heal":
        if (c) c.hp = e.hp;
        say(`${name(e.target)} recovers ${e.amount} HP.`);
        break;
      case "mp":
        if (c) c.mp = e.mp;
        break;
      case "miss":
        say(`${name(e.actor)} misses ${name(e.target)}.`);
        break;
      case "status":
        if (c && !c.statuses.includes(e.status)) c.statuses.push(e.status);
        say(`${name(e.target)} is ${e.name}!`);
        break;
      case "status-blocked":
        say(`${name(e.target)} shrugs off ${content.statuses.get(e.status)?.name ?? e.status}.`);
        break;
      case "status-end":
        if (c) c.statuses = c.statuses.filter((s) => s !== e.status);
        say(`${name(e.target)} is no longer ${content.statuses.get(e.status)?.name ?? e.status}.`);
        break;
      case "skip":
        say(`${name(e.actor)} is ${content.statuses.get(e.status)?.name ?? e.status} and can't move.`);
        break;
      case "dot":
        if (c) c.hp = e.hp;
        say(`${name(e.target)} loses ${e.amount} HP from being ${content.statuses.get(e.status)?.name ?? e.status}.`);
        break;
      case "regen":
        if (c) c.hp = e.hp;
        say(`${name(e.target)} regains ${e.amount} HP.`);
        break;
      case "faint":
        if (c) {
          c.hp = 0;
          c.fainted = true;
          c.active = false;
          c.statuses = [];
        }
        say(`${name(e.target)} is knocked out!`);
        break;
      case "endure":
        say(`${name(e.target)} hangs on at 1 HP!`);
        break;
      case "switch-in":
        if (c) c.active = true;
        say(`${name(e.target)} jumps in from the bench!`);
        break;
      case "sudden-death":
        say("Sudden death! Every hit lands harder each round and healing is halved.");
        break;
      case "end":
        state.winner = e.winner;
        if (e.onHp) say("Time's up! The team with more HP left takes it.");
        break;
    }
  }
  return state;
}
