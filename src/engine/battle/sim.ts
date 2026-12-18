import { NEUTRAL_ELEMENT, type ContentIndex } from "../data/load";
import type { Skill, StatKey, Stats, TraitEffect } from "../data/schema";
import { Rng } from "../rng";
import { computeStats } from "../stats";
import { enhancedStat } from "../gearMath";
import { chooseAction } from "./ai";
import type { BattleEvent, BattleInput, BattleResult, Combatant, MemberInput, MemberResult, Side } from "./types";

export const DEFAULT_ACTIVE_SLOTS = 3;
export const DEFAULT_MAX_ROUNDS = 40;
const MAX_EQUIPPED_SKILLS = 6;
const CRIT_CHANCE = 0.06;
const CRIT_MULT = 1.5;
const STRONG_MULT = 1.5;
const RESISTED_MULT = 0.75;
/** Tunes how many hits a fight lasts. ~4-6 even hits to knock out a same-level foe. */
const DAMAGE_SCALE = 0.4;
/** Damage multiplier for a skill element the weather boosts. */
export const WEATHER_BOOST = 1.2;
/** Damage multiplier for a skill element the weather dampens. */
export const WEATHER_DAMPEN = 0.8;
/** Every stat multiplier for a monster on its home terrain. */
export const TERRAIN_BONUS = 1.1;
/** Turn-heal mythic gear: share of max HP healed at the end of each of the wearer's own turns. */
export const MYTHIC_TURN_HEAL = 0.05;
/** Reflect mythic gear: share of each hit's damage sent back at the attacker. */
export const MYTHIC_REFLECT = 0.15;
/**
 * Sudden death: from this round on, damage grows and healing shrinks so long fights end.
 * Damage is x SUDDEN_DEATH_STEP compounding per round from round 30 (x1.10 in round 30, x1.21 in
 * 31, ... x2.85 in round 40); every heal (skills, regen, turn heal) is halved.
 */
export const SUDDEN_DEATH_ROUND = 30;
export const SUDDEN_DEATH_STEP = 1.1;
export const SUDDEN_DEATH_HEAL = 0.5;

/** Damage multiplier in a given round: 1 before sudden death, then 1.1^(round - 29). */
export function suddenDeathDamage(round: number): number {
  return round < SUDDEN_DEATH_ROUND ? 1 : Math.pow(SUDDEN_DEATH_STEP, round - SUDDEN_DEATH_ROUND + 1);
}

/** Healing multiplier in a given round: 1 before sudden death, then halved. */
export function suddenDeathHeal(round: number): number {
  return round < SUDDEN_DEATH_ROUND ? 1 : SUDDEN_DEATH_HEAL;
}

/** Used when a monster has no MP for any of its skills. */
export const SCUFFLE: Skill = {
  id: "scuffle",
  name: "Scuffle",
  element: NEUTRAL_ELEMENT,
  kind: "attack",
  target: "enemy",
  power: 25,
  mpCost: 0,
  accuracy: 1,
  description: "Out of tricks, it just flails.",
};

export interface BattleContext {
  content: ContentIndex;
  rng: Rng;
  combatants: Combatant[];
  log: BattleEvent[] | null;
  /** Battle weather, if any (undefined = clear). */
  weather?: { boost: readonly string[]; dampen: readonly string[] };
  /** Current round (0 before the first), for sudden death. */
  round?: number;
}

function buildCombatant(content: ContentIndex, m: MemberInput, side: Side, slot: number, teamTactic: BattleInput["teams"][0]["tactic"], terrain?: string): Combatant {
  const species = content.species.get(m.species);
  if (!species) throw new Error(`Battle: unknown species ${m.species}`);
  const potentials = { hp: 15, mp: 15, atk: 15, def: 15, wis: 15, agi: 15, ...m.potentials } as Record<StatKey, number>;
  const stats = computeStats(species, { level: m.level, plus: m.plus ?? 0, temperament: m.temperament ?? "steady", potentials, stars: m.stars, ascended: m.ascended, mutation: m.mutation });
  if (m.statMult !== undefined && m.statMult !== 1) {
    for (const k of Object.keys(stats) as StatKey[]) stats[k] = Math.max(k === "hp" ? 1 : 0, Math.round(stats[k] * m.statMult));
  }

  const gearEffects: TraitEffect[] = [];
  const pieces = [
    ...(m.gear ? [{ item: m.gear, level: m.gearLevel, charms: m.charms }] : []),
    ...(m.gear2 ? [m.gear2] : []),
  ];
  for (const piece of pieces) {
    const gear = content.items.get(piece.item)?.gear;
    if (!gear) throw new Error(`Battle: ${piece.item} is not gear`);
    for (const [k, v] of Object.entries(gear.stats)) stats[k as StatKey] += enhancedStat(v ?? 0, piece.level ?? 0);
    gearEffects.push(...(gear.effects ?? []));
    // Charms in the gear's sockets: flat stats plus trait-shaped effects.
    for (const cid of (piece.charms ?? []).slice(0, gear.sockets ?? 0)) {
      const charm = content.items.get(cid)?.charm;
      if (!charm) throw new Error(`Battle: ${cid} is not a charm`);
      for (const [k, v] of Object.entries(charm.stats)) stats[k as StatKey] += v ?? 0;
      gearEffects.push(...charm.effects);
    }
  }

  for (const [k, v] of Object.entries(m.extraStats ?? {})) stats[k as StatKey] += v ?? 0;

  const regen = { hp: 0, mp: 0 };
  const resist: Record<string, number> = {};
  const immune = new Set<string>();
  const applyEffect = (eff: TraitEffect) => {
    if (eff.type === "stat-mult") stats[eff.stat] = Math.round(stats[eff.stat] * eff.mult);
    else if (eff.type === "regen") regen[eff.resource] += eff.percentPerTurn / 100;
    else if (eff.type === "element-resist") resist[eff.element] = (resist[eff.element] ?? 1) * eff.mult;
    else if (eff.type === "status-immune") immune.add(eff.status);
  };
  const traitIds = m.traits ?? species.innateTraits;
  for (const tid of traitIds) {
    const trait = content.traits.get(tid);
    if (!trait) throw new Error(`Battle: unknown trait ${tid}`);
    trait.effects.forEach(applyEffect);
  }
  // A mutation's trait sits on top of the grid.
  if (m.mutation) {
    const trait = content.traits.get(m.mutation.trait);
    if (!trait) throw new Error(`Battle: unknown trait ${m.mutation.trait}`);
    trait.effects.forEach(applyEffect);
  }
  // Gear passives use the same effect shapes as traits; then set bonuses and relics.
  gearEffects.forEach(applyEffect);
  m.extraEffects?.forEach(applyEffect);

  if (m.statBonus) {
    for (const [k, mult] of Object.entries(m.statBonus)) stats[k as StatKey] = Math.round(stats[k as StatKey] * (mult ?? 1));
  }
  // Home terrain: +10% to every stat.
  const onHomeTerrain = !!terrain && species.terrain === terrain;
  if (onHomeTerrain) for (const k of Object.keys(stats) as StatKey[]) stats[k] = Math.round(stats[k] * TERRAIN_BONUS);
  if (m.hpMult && m.hpMult !== 1) stats.hp = Math.round(stats.hp * m.hpMult);

  const skillIds = m.skills ?? species.learnset.filter((l) => l.level <= m.level).map((l) => l.skill).slice(-MAX_EQUIPPED_SKILLS);
  const skills = skillIds.map((id) => {
    const s = content.skills.get(id);
    if (!s) throw new Error(`Battle: unknown skill ${id}`);
    return s;
  });

  const mythic = m.mythicGear ? content.items.get(m.mythicGear)?.gear?.mythic : undefined;
  if (m.mythicGear && !mythic) throw new Error(`Battle: ${m.mythicGear} is not mythic gear`);

  const maxHp = stats.hp;
  const maxMp = stats.mp;
  return {
    key: `${side}-${slot}`,
    side,
    slot,
    uid: m.uid,
    species: species.id,
    name: m.name ?? species.name,
    level: m.level,
    base: stats,
    maxHp,
    maxMp,
    hp: clamp(Math.round(m.hp ?? maxHp), 0, maxHp),
    mp: clamp(Math.round(m.mp ?? maxMp), 0, maxMp),
    skills,
    tactic: m.tactic ?? teamTactic ?? "balanced",
    statuses: [],
    regen,
    resist,
    immune,
    active: false,
    entered: false,
    weatherShield: m.weatherShield || undefined,
    onHomeTerrain: onHomeTerrain || undefined,
    elements: m.mutation?.elements ?? species.elements,
    mythic,
  };
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

/** Current value of a stat, including status modifiers. */
export function statOf(ctx: BattleContext, c: Combatant, stat: Exclude<keyof Stats, "hp" | "mp">): number {
  let v = c.base[stat];
  for (const s of c.statuses) {
    const def = ctx.content.statuses.get(s.id);
    for (const mod of def?.mods ?? []) if (mod.type === "stat-mult" && mod.stat === stat) v *= mod.mult;
  }
  return Math.max(1, v);
}

export function elementMultiplier(ctx: BattleContext, attackElement: string, defender: Combatant): { mult: number; effect: "normal" | "strong" | "weak" | "none" } {
  const atk = ctx.content.elements.get(attackElement);
  let mult = 1;
  if (atk) {
    for (const de of defender.elements ?? ctx.content.species.get(defender.species)!.elements) {
      if (atk.noEffectOn.includes(de)) mult *= 0;
      else if (atk.strongAgainst.includes(de)) mult *= STRONG_MULT;
      else if (ctx.content.elements.get(de)?.strongAgainst.includes(attackElement)) mult *= RESISTED_MULT;
    }
  }
  mult *= defender.resist[attackElement] ?? 1;
  const effect = mult === 0 ? "none" : mult > 1 ? "strong" : mult < 1 ? "weak" : "normal";
  return { mult, effect };
}

/** Damage before variance and crits; the AI uses this to estimate. */
export function expectedDamage(ctx: BattleContext, attacker: Combatant, skill: Skill, defender: Combatant, targetCount?: number): number {
  if (skill.kind !== "attack" && skill.kind !== "magic") return 0;
  const a = skill.kind === "attack" ? statOf(ctx, attacker, "atk") : statOf(ctx, attacker, "wis");
  const d = skill.kind === "attack" ? statOf(ctx, defender, "def") : statOf(ctx, defender, "wis");
  const levelFactor = 1 + attacker.level / 10;
  // Hitting several foes at once costs some power per target.
  // Fixed per action (targetCount), so knocking out one target doesn't power up the rest.
  const foes = targetCount ?? ctx.combatants.filter((c) => c.side !== attacker.side && c.active && c.hp > 0).length;
  // The no-spread mythic gear skips that cost.
  const spread = skill.target === "all-enemies" && foes > 1 && attacker.mythic !== "no-spread" ? 0.75 : 1;
  return skill.power * (a / (a + d)) * levelFactor * spread * DAMAGE_SCALE * elementMultiplier(ctx, skill.element, defender).mult * weatherMultiplier(ctx, attacker, skill.element);
}

/** Weather on a skill element: x1.2 when boosted, x0.8 when dampened (unless the attacker is shielded). */
export function weatherMultiplier(ctx: BattleContext, attacker: Combatant, element: string): number {
  const w = ctx.weather;
  if (!w) return 1;
  if (w.boost.includes(element)) return WEATHER_BOOST;
  if (w.dampen.includes(element) && !attacker.weatherShield) return WEATHER_DAMPEN;
  return 1;
}

/**
 * Healing restores a share of the target's max HP: `power`% scaled 0.8x-1.2x by the
 * healer's Wisdom relative to its level, so heals stay useful but never trivialize fights.
 */
export function healAmount(ctx: BattleContext, healer: Combatant, skill: Skill, target: Combatant): number {
  const wisFactor = 0.8 + 0.4 * Math.min(1, statOf(ctx, healer, "wis") / (10 + healer.level * 2.5));
  return target.maxHp * (skill.power / 100) * wisFactor;
}

function emit(ctx: BattleContext, e: BattleEvent) {
  ctx.log?.push(e);
}

export function applyStatus(ctx: BattleContext, target: Combatant, statusId: string, selfApplied: boolean) {
  const def = ctx.content.statuses.get(statusId)!;
  if (target.immune.has(statusId) || (target.mythic === "status-immune" && !def.helpful)) {
    emit(ctx, { t: "status-blocked", target: target.key, status: statusId });
    return;
  }
  const existing = target.statuses.find((s) => s.id === statusId);
  if (existing) {
    existing.turnsLeft = def.durationTurns;
    existing.fresh = selfApplied;
  } else target.statuses.push({ id: statusId, turnsLeft: def.durationTurns, fresh: selfApplied });
  emit(ctx, { t: "status", target: target.key, status: statusId, name: def.name });
}

function dealDamage(ctx: BattleContext, target: Combatant, amount: number, crit: boolean, effect: "normal" | "strong" | "weak" | "none") {
  // Endure (mythic gear): the first lethal hit of the battle leaves it at 1 HP.
  const endure = target.mythic === "endure" && !target.endured && amount > 0 && amount >= target.hp;
  if (endure) {
    amount = target.hp - 1;
    target.endured = true;
  }
  target.hp = Math.max(0, target.hp - amount);
  emit(ctx, { t: "damage", target: target.key, amount, hp: target.hp, crit, effect });
  if (endure) emit(ctx, { t: "endure", target: target.key });
  if (target.hp === 0) {
    target.statuses = [];
    emit(ctx, { t: "faint", target: target.key });
    return;
  }
  if (amount > 0) {
    // Statuses like Snoozing end when hit.
    const kept = target.statuses.filter((s) => !ctx.content.statuses.get(s.id)?.breaksOnHit);
    if (kept.length !== target.statuses.length) {
      for (const s of target.statuses) if (!kept.includes(s)) emit(ctx, { t: "status-end", target: target.key, status: s.id });
      target.statuses = kept;
    }
  }
}

function useSkill(ctx: BattleContext, actor: Combatant, skill: Skill, targets: Combatant[]) {
  actor.mp -= skill.mpCost;
  emit(ctx, { t: "action", actor: actor.key, skill: skill.id, skillName: skill.name, targets: targets.map((t) => t.key) });
  if (skill.mpCost > 0) emit(ctx, { t: "mp", target: actor.key, mp: actor.mp });

  let accuracyMult = 1;
  for (const s of actor.statuses) {
    for (const mod of ctx.content.statuses.get(s.id)?.mods ?? []) if (mod.type === "accuracy-mult") accuracyMult *= mod.mult;
  }

  for (const target of targets) {
    if (target.hp <= 0) continue;
    const hostile = skill.kind === "attack" || skill.kind === "magic" || skill.kind === "debuff";
    if (hostile && !ctx.rng.chance(skill.accuracy * accuracyMult)) {
      emit(ctx, { t: "miss", actor: actor.key, target: target.key });
      continue;
    }
    if (skill.kind === "attack" || skill.kind === "magic") {
      const { effect } = elementMultiplier(ctx, skill.element, target);
      const crit = effect !== "none" && ctx.rng.chance(CRIT_CHANCE);
      const variance = 0.9 + ctx.rng.next() * 0.2;
      let amount = expectedDamage(ctx, actor, skill, target, targets.length) * variance * (crit ? CRIT_MULT : 1) * suddenDeathDamage(ctx.round ?? 0);
      amount = effect === "none" ? 0 : Math.max(1, Math.round(amount));
      dealDamage(ctx, target, amount, crit, effect);
      // Reflect (mythic gear): a share of the hit goes back at the attacker.
      if (target.mythic === "reflect" && amount > 0 && target !== actor && actor.hp > 0) {
        dealDamage(ctx, actor, Math.max(1, Math.round(amount * MYTHIC_REFLECT)), false, "normal");
        // A fainted attacker's skill stops here: no more targets, no status from this hit.
        if (actor.hp <= 0) break;
      }
    } else if (skill.kind === "heal") {
      const amount = Math.min(target.maxHp - target.hp, Math.round(healAmount(ctx, actor, skill, target) * suddenDeathHeal(ctx.round ?? 0)));
      target.hp += amount;
      emit(ctx, { t: "heal", target: target.key, amount, hp: target.hp });
    }
    const damaging = skill.kind === "attack" || skill.kind === "magic";
    // A hit that has no effect can't carry a status either.
    if (damaging && elementMultiplier(ctx, skill.element, target).mult === 0) continue;
    if (skill.status && target.hp > 0 && ctx.rng.chance(skill.status.chance)) applyStatus(ctx, target, skill.status.id, target === actor);
  }
}

export function resolveTargets(ctx: BattleContext, actor: Combatant, skill: Skill, chosen: Combatant | undefined): Combatant[] {
  const allies = ctx.combatants.filter((c) => c.side === actor.side && c.active && c.hp > 0);
  const enemies = ctx.combatants.filter((c) => c.side !== actor.side && c.active && c.hp > 0);
  switch (skill.target) {
    case "self":
      return [actor];
    case "all-allies":
      return allies;
    case "all-enemies":
      return enemies;
    case "ally":
      return chosen && chosen.hp > 0 ? [chosen] : [actor];
    case "enemy":
      return chosen && chosen.hp > 0 ? [chosen] : enemies.slice(0, 1);
  }
}

function fillActiveSlots(ctx: BattleContext, side: Side, activeSlots: number) {
  const team = ctx.combatants.filter((c) => c.side === side);
  for (const c of team) if (c.active && c.hp <= 0) c.active = false;
  let active = team.filter((c) => c.active).length;
  for (const c of team) {
    if (active >= activeSlots) break;
    // Bench monsters enter in order; fainted ones never return.
    if (!c.entered && c.hp > 0) {
      c.active = true;
      c.entered = true;
      active++;
      emit(ctx, { t: "switch-in", target: c.key });
    }
  }
}

function sideAlive(ctx: BattleContext, side: Side) {
  return ctx.combatants.some((c) => c.side === side && c.hp > 0);
}

/** Statuses count down at the end of the holder's own turn, so a duration means that many of its turns. */
export function tickStatuses(ctx: BattleContext, c: Combatant) {
  for (const s of c.statuses) {
    if (s.fresh) s.fresh = false;
    else s.turnsLeft--;
  }
  for (const s of c.statuses) if (s.turnsLeft <= 0) emit(ctx, { t: "status-end", target: c.key, status: s.id });
  c.statuses = c.statuses.filter((s) => s.turnsLeft > 0);
}

/** Turn heal (mythic gear): MYTHIC_TURN_HEAL of max HP at the end of each of the wearer's own turns. */
function turnHeal(ctx: BattleContext, c: Combatant) {
  if (c.mythic !== "turn-heal" || c.hp <= 0 || c.hp >= c.maxHp) return;
  const amount = Math.min(c.maxHp - c.hp, Math.max(1, Math.round(c.maxHp * MYTHIC_TURN_HEAL * suddenDeathHeal(ctx.round ?? 0))));
  c.hp += amount;
  emit(ctx, { t: "regen", target: c.key, amount, hp: c.hp });
}

function endOfRound(ctx: BattleContext) {
  for (const c of ctx.combatants) {
    if (!c.active || c.hp <= 0) continue;
    for (const s of [...c.statuses]) {
      const def = ctx.content.statuses.get(s.id)!;
      for (const mod of def.mods) {
        if (mod.type === "dot" && c.hp > 0) {
          const amount = Math.max(1, Math.round(c.maxHp * mod.percent * suddenDeathDamage(ctx.round ?? 0)));
          c.hp = Math.max(0, c.hp - amount);
          emit(ctx, { t: "dot", target: c.key, status: s.id, amount, hp: c.hp });
          if (c.hp === 0) {
            c.statuses = [];
            emit(ctx, { t: "faint", target: c.key });
          }
        }
      }
    }
    if (c.hp <= 0) continue;
    if (c.regen.hp > 0 && c.hp < c.maxHp) {
      const amount = Math.min(c.maxHp - c.hp, Math.max(1, Math.round(c.maxHp * c.regen.hp * suddenDeathHeal(ctx.round ?? 0))));
      c.hp += amount;
      emit(ctx, { t: "regen", target: c.key, amount, hp: c.hp });
    }
    if (c.regen.mp > 0 && c.mp < c.maxMp) {
      c.mp = Math.min(c.maxMp, c.mp + Math.max(1, Math.round(c.maxMp * c.regen.mp)));
      emit(ctx, { t: "mp", target: c.key, mp: c.mp });
    }
  }
}

/**
 * Runs a full automatic battle. Pure and deterministic: the same input and seed
 * always give the same result. Monsters enter at the HP/MP given (for gauntlet
 * carry-over) and the result reports what they end with.
 */
export function runBattle(content: ContentIndex, input: BattleInput): BattleResult {
  const activeSlots = input.activeSlots ?? DEFAULT_ACTIVE_SLOTS;
  const maxRounds = input.maxRounds ?? DEFAULT_MAX_ROUNDS;
  const ctx: BattleContext = {
    content,
    rng: Rng.fromSeed(input.seed),
    combatants: [],
    log: input.log === false ? null : [],
  };
  const weather = input.weather && input.weather !== "clear" ? content.weather.get(input.weather) : undefined;
  if (input.weather && !content.weather.get(input.weather) && input.weather !== "clear") throw new Error(`Battle: unknown weather ${input.weather}`);
  if (input.terrain && !content.terrains.get(input.terrain)) throw new Error(`Battle: unknown terrain ${input.terrain}`);
  if (weather && (weather.boost.length || weather.dampen.length)) ctx.weather = { boost: weather.boost, dampen: weather.dampen };
  input.teams.forEach((team, side) => {
    team.members.forEach((m, slot) => ctx.combatants.push(buildCombatant(content, m, side as Side, slot, team.tactic, input.terrain)));
  });

  // Fill opening slots silently so the start event shows the line-up.
  for (const side of [0, 1] as const) {
    let n = 0;
    for (const c of ctx.combatants) {
      if (c.side === side && c.hp > 0 && n < activeSlots) {
        c.active = true;
        c.entered = true;
        n++;
      }
    }
  }
  emit(ctx, {
    t: "start",
    combatants: ctx.combatants.map((c) => ({
      key: c.key, side: c.side, name: c.name, species: c.species, level: c.level, hp: c.hp, maxHp: c.maxHp, mp: c.mp, maxMp: c.maxMp, active: c.active,
      ...(c.onHomeTerrain ? { homeTerrain: true } : {}),
    })),
    ...(input.weather && input.weather !== "clear" ? { weather: input.weather } : {}),
    ...(input.terrain ? { terrain: input.terrain } : {}),
  });

  let round = 0;
  let winner: Side | "draw" = "draw";
  while (round < maxRounds) {
    if (!sideAlive(ctx, 0) || !sideAlive(ctx, 1)) break;
    round++;
    ctx.round = round;
    emit(ctx, { t: "round", round });
    if (round === SUDDEN_DEATH_ROUND) emit(ctx, { t: "sudden-death", round });

    // First strike (mythic gear): in round 1 its wearers act before everyone else.
    const first = (c: Combatant) => (round === 1 && c.mythic === "first-strike" ? 1 : 0);
    const order = ctx.combatants
      .filter((c) => c.active && c.hp > 0)
      .map((c) => ({ c, speed: statOf(ctx, c, "agi") * (0.9 + ctx.rng.next() * 0.2) }))
      .sort((x, y) => first(y.c) - first(x.c) || y.speed - x.speed || x.c.key.localeCompare(y.c.key))
      .map((x) => x.c);

    for (const actor of order) {
      if (actor.hp <= 0 || !actor.active) continue;
      if (!sideAlive(ctx, actor.side === 0 ? 1 : 0)) break;
      const skipped = actor.statuses.find((s) =>
        ctx.content.statuses.get(s.id)!.mods.some((m) => m.type === "skip" && ctx.rng.chance(m.chance)),
      );
      if (skipped) {
        emit(ctx, { t: "skip", actor: actor.key, status: skipped.id });
        tickStatuses(ctx, actor);
        turnHeal(ctx, actor);
        continue;
      }
      const { skill, target } = chooseAction(ctx, actor);
      useSkill(ctx, actor, skill, resolveTargets(ctx, actor, skill, target));
      if (actor.hp > 0) tickStatuses(ctx, actor);
      turnHeal(ctx, actor);
      // Replace fallen monsters immediately so the next actor has targets.
      fillActiveSlots(ctx, 0, activeSlots);
      fillActiveSlots(ctx, 1, activeSlots);
    }

    endOfRound(ctx);
    fillActiveSlots(ctx, 0, activeSlots);
    fillActiveSlots(ctx, 1, activeSlots);
  }

  const alive0 = sideAlive(ctx, 0);
  const alive1 = sideAlive(ctx, 1);
  let onHp = false;
  if (alive0 && !alive1) winner = 0;
  else if (alive1 && !alive0) winner = 1;
  else if (!alive0 && !alive1) winner = 1; // both wiped out on the same hit (reflect): the defender holds
  else {
    // Round cap reached with both sides standing: the higher share of total HP left wins, and a
    // tie goes to the defender (side 1, the opponent). Battles never end in a draw.
    const share = (side: Side) => {
      const team = ctx.combatants.filter((c) => c.side === side);
      return team.reduce((a, c) => a + c.hp, 0) / Math.max(1, team.reduce((a, c) => a + c.maxHp, 0));
    };
    winner = share(0) > share(1) ? 0 : 1;
    onHp = true;
  }
  emit(ctx, { t: "end", winner, rounds: round, ...(onHp ? { onHp: true } : {}) });

  const results = (side: Side): MemberResult[] =>
    ctx.combatants
      .filter((c) => c.side === side)
      .map((c) => ({ key: c.key, uid: c.uid, species: c.species, hp: c.hp, mp: c.mp, maxHp: c.maxHp, maxMp: c.maxMp, fainted: c.hp <= 0 }));

  return { winner, rounds: round, teams: [results(0), results(1)], log: ctx.log ?? [] };
}
