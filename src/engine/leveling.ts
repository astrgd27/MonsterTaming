import type { ContentIndex } from "./data/load";
import type { MonsterInstance } from "./state";

export const MAX_LEVEL = 99;
const RANK_XP = { F: 6, E: 8, D: 11, C: 15, B: 20, A: 26, S: 34, X: 44 } as const;

/** XP needed to go from `level` to `level + 1`. */
export function xpToNext(level: number): number {
  return Math.round(10 * Math.pow(level, 1.5));
}

/** XP a defeated monster is worth. */
export function xpValue(content: ContentIndex, species: string, level: number): number {
  const rank = content.species.get(species)?.rank ?? "F";
  return Math.round(RANK_XP[rank] * level * (1 + level / 25));
}

export interface LevelUp {
  uid: string;
  level: number;
  learned: string[];
}

/** Adds XP, levels up and learns new skills. Returns what happened. */
export function grantXp(content: ContentIndex, m: MonsterInstance, xp: number): LevelUp | null {
  if (m.level >= MAX_LEVEL) return null;
  const sp = content.species.get(m.species);
  m.xp += Math.max(0, Math.round(xp));
  const startLevel = m.level;
  const learned: string[] = [];
  while (m.level < MAX_LEVEL && m.xp >= xpToNext(m.level)) {
    m.xp -= xpToNext(m.level);
    m.level++;
    for (const l of sp?.learnset ?? []) {
      if (l.level === m.level && !m.skills.includes(l.skill)) {
        m.skills.push(l.skill);
        learned.push(l.skill);
      }
    }
  }
  if (m.level >= MAX_LEVEL) m.xp = 0;
  return m.level > startLevel ? { uid: m.uid, level: m.level, learned } : null;
}
