import type { ContentIndex } from "./data/load";
import { careUnlocked } from "./care";
import { mythicGearUnlocked, setBonus } from "./gear";
import { relicMemberMods, relicsUnlocked } from "./relics";
import { BATTLE_SKILLS, toMember, type GameState, type MonsterInstance } from "./state";
import { bingoMultipliers, traitGridUnlocked } from "./traitgrid";
import { POST_GAME_UNLOCK } from "./liberty";

/** With plus levels, owned monsters bring this many skills into battle (up from BATTLE_SKILLS). */
export const PLUS_BATTLE_SKILLS = 8;

/**
 * Battle entry for an owned monster with every unlocked bonus applied (care, trait grid bingos,
 * plus-level skill room, gear set bonus) and, for tourneys, the team's relic.
 */
export function ownedMember(state: GameState, content: ContentIndex, m: MonsterInstance, relic?: string | null) {
  const skills = state.unlocks.includes("plus-levels") ? PLUS_BATTLE_SKILLS : BATTLE_SKILLS;
  const member: ReturnType<typeof toMember> & Pick<import("./battle/types").MemberInput, "extraStats" | "extraEffects" | "weatherShield"> = toMember(
    m,
    careUnlocked(state),
    traitGridUnlocked(state) ? bingoMultipliers(content, m.traits) : undefined,
    skills,
  );
  // Mythic gear only counts once its slot is open; ascended stars only once Ascension is.
  if (!mythicGearUnlocked(state)) delete member.mythicGear;
  if (!state.unlocks.includes(POST_GAME_UNLOCK)) delete member.ascended;
  const set = setBonus(state, content, m);
  const effects = [...(set?.effects ?? [])];
  if (set && Object.keys(set.stats).length) member.extraStats = { ...set.stats };
  if (relic && relicsUnlocked(state)) {
    const mods = relicMemberMods(content, relic, m.species);
    effects.push(...mods.effects);
    if (mods.weatherShield) member.weatherShield = true;
  }
  if (effects.length) member.extraEffects = effects;
  return member;
}
