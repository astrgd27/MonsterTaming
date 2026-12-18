import type { Skill } from "../data/schema";
import type { BattleContext } from "./sim";
import { SCUFFLE, elementMultiplier, expectedDamage, healAmount, suddenDeathDamage, suddenDeathHeal } from "./sim";
import type { Combatant, Tactic } from "./types";

/** How much each tactic values each kind of action. */
const WEIGHTS: Record<Tactic, { damage: number; heal: number; buff: number; debuff: number; mpPenalty: number }> = {
  balanced: { damage: 1, heal: 1, buff: 1, debuff: 1, mpPenalty: 0.5 },
  attack: { damage: 1.4, heal: 0.6, buff: 0.8, debuff: 0.7, mpPenalty: 0.2 },
  support: { damage: 0.7, heal: 1.6, buff: 1.4, debuff: 1.3, mpPenalty: 0.4 },
  conserve: { damage: 1, heal: 1, buff: 0.6, debuff: 0.6, mpPenalty: 3 },
};

/** A status worth about this much damage, as a share of the target's max HP. */
const STATUS_VALUE = 0.18;
const KO_BONUS = 1.5;

export interface Choice {
  skill: Skill;
  target?: Combatant;
}

/**
 * Picks the action with the best score for the actor's tactic. Scores are in
 * "fraction of an enemy's max HP" units so damage, healing and statuses compare.
 * Small random noise keeps identical monsters from acting identically.
 */
export function chooseAction(ctx: BattleContext, actor: Combatant): Choice {
  const w = WEIGHTS[actor.tactic];
  const allies = ctx.combatants.filter((c) => c.side === actor.side && c.active && c.hp > 0);
  const enemies = ctx.combatants.filter((c) => c.side !== actor.side && c.active && c.hp > 0);
  const usable = actor.skills.filter((s) => s.mpCost <= actor.mp);
  const mpShare = (s: Skill) => (actor.maxMp > 0 ? s.mpCost / actor.maxMp : 0);

  let best: Choice = { skill: SCUFFLE, target: enemies[0] };
  let bestScore = enemies[0] ? damageScore(ctx, actor, SCUFFLE, enemies[0]) * w.damage : -Infinity;

  for (const skill of usable) {
    const candidates: { target?: Combatant; score: number }[] = [];
    switch (skill.kind) {
      case "attack":
      case "magic": {
        if (skill.target === "all-enemies") {
          candidates.push({ score: enemies.reduce((sum, e) => sum + damageScore(ctx, actor, skill, e), 0) * w.damage });
        } else {
          for (const e of enemies) candidates.push({ target: e, score: damageScore(ctx, actor, skill, e) * w.damage });
        }
        break;
      }
      case "heal": {
        const pool = skill.target === "self" ? [actor] : skill.target === "ally" ? allies : allies;
        const missing = pool.map((a) => ({ a, missing: (a.maxHp - a.hp) / a.maxHp }));
        if (skill.target === "all-allies") {
          const total = missing.reduce((s, m) => s + Math.min(m.missing, healAmount(ctx, actor, skill, m.a) * suddenDeathHeal(ctx.round ?? 0) / m.a.maxHp), 0);
          // Healing only matters once someone is actually hurt.
          if (missing.some((m) => m.missing > 0.3)) candidates.push({ score: total * w.heal });
        } else {
          for (const m of missing) {
            if (m.missing < 0.3) continue;
            candidates.push({ target: m.a, score: Math.min(m.missing, healAmount(ctx, actor, skill, m.a) * suddenDeathHeal(ctx.round ?? 0) / m.a.maxHp) * 1.2 * w.heal });
          }
        }
        break;
      }
      case "buff": {
        const statusId = skill.status?.id;
        if (!statusId) break;
        const pool = skill.target === "self" ? [actor] : allies;
        const lacking = pool.filter((a) => !a.statuses.some((s) => s.id === statusId));
        if (lacking.length === 0) break;
        const value = STATUS_VALUE * (skill.target === "all-allies" ? lacking.length * 0.7 : 1) * (skill.status?.chance ?? 1);
        candidates.push({ target: lacking[0], score: value * w.buff });
        break;
      }
      case "debuff": {
        const statusId = skill.status?.id;
        if (!statusId) break;
        // Space Blanket (status-immune mythic gear) blocks every harmful status.
        const lacking = enemies.filter((e) => !e.statuses.some((s) => s.id === statusId) && !e.immune.has(statusId) && e.mythic !== "status-immune");
        if (lacking.length === 0) break;
        const odds = (skill.status?.chance ?? 1) * skill.accuracy;
        if (skill.target === "all-enemies") candidates.push({ score: STATUS_VALUE * lacking.length * 0.7 * odds * w.debuff });
        else {
          // Prefer the healthiest enemy: statuses are wasted on someone about to fall.
          const target = [...lacking].sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp)[0];
          candidates.push({ target, score: STATUS_VALUE * odds * w.debuff });
        }
        break;
      }
    }
    for (const cand of candidates) {
      const score = (cand.score - mpShare(skill) * w.mpPenalty * 0.2) * (0.92 + ctx.rng.next() * 0.16);
      if (score > bestScore) {
        bestScore = score;
        best = { skill, target: cand.target };
      }
    }
  }
  return best;
}

function damageScore(ctx: BattleContext, actor: Combatant, skill: Skill, target: Combatant): number {
  if (elementMultiplier(ctx, skill.element, target).mult === 0) return 0;
  // Score what the hit will really do, sudden death included, so the AI sees late KOs.
  const dmg = expectedDamage(ctx, actor, skill, target) * suddenDeathDamage(ctx.round ?? 0) * skill.accuracy;
  const share = Math.min(dmg, target.hp) / target.maxHp;
  return dmg >= target.hp ? share * KO_BONUS + 0.1 : share;
}
