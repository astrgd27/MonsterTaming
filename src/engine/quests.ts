import type { ContentIndex } from "./data/load";
import { RANKS, type QuestTemplate, type Rank } from "./data/schema";
import { activeEventIds } from "./events";
import { Rng } from "./rng";
import { dayNumber } from "./rotation";
import { gainItem } from "./gear";
import { addFeed, type GameState, type QuestInstance } from "./state";

/**
 * Side quest board (Bayou Bash tier 3). Each local calendar day the board draws 3-5 requests
 * from the templates in src/content/quests.json, at most one per kind. The draw is a pure
 * function of the save's questSeed, the day number and the open areas, so it is the same
 * online, offline and in tests. Progress comes from game events (idle wins, hatches, fusions,
 * crafts) reported with questEvent; "deliver" quests only inspect the roster when claimed.
 * Claim by hand, or turn on auto-claim to collect finished quests from the idle loop.
 */
export const QUESTS_UNLOCK = "side-quests";
export const BOARD_MIN = 3;
export const BOARD_MAX = 5;

export function questsUnlocked(state: GameState) {
  return state.unlocks.includes(QUESTS_UNLOCK);
}

export type QuestEvent = { type: "win"; area: string } | { type: "hatch" } | { type: "fuse"; family: string; rank?: Rank } | { type: "craft" } | { type: "enhance" };

function openAreaIds(state: GameState, content: ContentIndex): string[] {
  return content.bundle.areas.filter((a) => !a.unlock || state.unlocks.includes(a.unlock)).map((a) => a.id);
}

/** Draws the board for a date. Pure: the same save, date and open areas always give the same board. */
export function drawBoard(state: GameState, content: ContentIndex, date: Date): QuestInstance[] {
  const day = dayNumber(date);
  const rng = Rng.fromSeed(`quests-${state.questSeed}-${day}`);
  const size = rng.int(BOARD_MIN, BOARD_MAX);
  // Event quests are drawn separately below; a family that isn't open yet can't be asked for.
  const familyOpen = (f?: string) => {
    const fam = f ? content.families.get(f) : undefined;
    return !fam?.unlock || state.unlocks.includes(fam.unlock);
  };
  const pool = content.bundle.quests.filter((t) => !t.event && familyOpen(t.family));
  const areas = openAreaIds(state, content);
  const kinds = new Set<string>();
  const out: QuestInstance[] = [];
  while (out.length < size && pool.length) {
    const t = pool.splice(rng.int(0, pool.length - 1), 1)[0]!;
    if (kinds.has(t.kind)) continue;
    if (t.kind === "area-wins" && !areas.length) continue;
    kinds.add(t.kind);
    const q: QuestInstance = { template: t.id, progress: 0, claimed: false };
    if (t.kind === "area-wins") q.area = rng.pick(areas);
    out.push(q);
  }
  // Seasonal events add their quests on top of the usual draw while they run.
  const events = activeEventIds(state, content, date.getTime());
  for (const t of content.bundle.quests) {
    if (!t.event || !events.includes(t.event)) continue;
    const q: QuestInstance = { template: t.id, progress: 0, claimed: false };
    if (t.kind === "area-wins") {
      if (!areas.length) continue;
      q.area = rng.pick(areas);
    }
    out.push(q);
  }
  return out;
}

/** Puts up a fresh board when the calendar day has changed (mutates `s`). Auto-claim runs first. */
export function syncQuestDay(s: GameState, content: ContentIndex, at: number) {
  if (!questsUnlocked(s)) return;
  const date = new Date(at);
  const day = dayNumber(date);
  // Only move forward: events stamped earlier (offline catch-up, a clock moved back) never redraw an older board.
  if (day <= s.quests.day) return;
  if (s.quests.autoClaim) autoClaim(s, content, at);
  s.quests.day = day;
  s.quests.board = drawBoard(s, content, date);
}

/** Counts an event toward matching unclaimed quests (mutates `s`). Does nothing before the unlock. */
export function questEvent(s: GameState, content: ContentIndex, ev: QuestEvent) {
  if (!questsUnlocked(s) || !s.quests) return;
  for (const q of s.quests.board) {
    if (q.claimed) continue;
    const t = content.quests.get(q.template);
    if (!t) continue;
    const hit =
      (ev.type === "win" && t.kind === "area-wins" && q.area === ev.area) ||
      (ev.type === "hatch" && t.kind === "hatch") ||
      (ev.type === "fuse" && t.kind === "fuse-family" && t.family === ev.family) ||
      (ev.type === "craft" && t.kind === "craft") ||
      (ev.type === "fuse" && t.kind === "fuse-rank" && !!ev.rank && RANKS.indexOf(ev.rank) >= RANKS.indexOf(t.rank!)) ||
      (ev.type === "enhance" && t.kind === "enhance");
    if (hit && q.progress < t.count) q.progress++;
  }
}

/** For deliver quests: the first monster on the ranch that fits (they are only shown, not handed over). */
export function deliverable(s: GameState, content: ContentIndex, t: QuestTemplate): string | null {
  const m = s.roster.find((r) => {
    const sp = content.species.get(r.species);
    if (!sp) return false;
    if (t.minLevel && r.level < t.minLevel) return false;
    if (t.element && !sp.elements.includes(t.element)) return false;
    if (t.family && sp.family !== t.family) return false;
    return true;
  });
  return m?.uid ?? null;
}

export function questProgress(s: GameState, content: ContentIndex, q: QuestInstance): { have: number; need: number } {
  const t = content.quests.get(q.template)!;
  if (t.kind === "deliver") return { have: deliverable(s, content, t) ? 1 : 0, need: 1 };
  return { have: Math.min(q.progress, t.count), need: t.count };
}

export function questDone(s: GameState, content: ContentIndex, q: QuestInstance): boolean {
  const p = questProgress(s, content, q);
  return !q.claimed && p.have >= p.need;
}

/** The reward a quest pays now: its recipe only while that recipe is still hidden. */
export function questReward(s: GameState, content: ContentIndex, q: QuestInstance) {
  const t = content.quests.get(q.template)!;
  const recipe = t.reward.recipe && !s.crafting.known.includes(t.reward.recipe) ? t.reward.recipe : undefined;
  return { gold: t.reward.gold, items: t.reward.items, recipe };
}

/** Player-facing text for a quest. */
export function describeQuest(content: ContentIndex, q: QuestInstance): string {
  const t = content.quests.get(q.template)!;
  switch (t.kind) {
    case "deliver": {
      const what = t.element ? `${content.elements.get(t.element)?.name ?? t.element} monster` : `${content.families.get(t.family!)?.name ?? t.family} monster`;
      return `Show me a level ${t.minLevel ?? 1}+ ${what}.`;
    }
    case "area-wins":
      return `Win ${t.count} battles in ${content.areas.get(q.area ?? "")?.name ?? "an area"}.`;
    case "hatch":
      return `Hatch ${t.count} egg${t.count === 1 ? "" : "s"}.`;
    case "fuse-family":
      return `Fuse a ${content.families.get(t.family!)?.name ?? t.family} monster.`;
    case "craft":
      return `Craft ${t.count} piece${t.count === 1 ? "" : "s"} of gear.`;
    case "fuse-rank":
      return `Fuse ${t.count === 1 ? "a" : t.count} rank ${t.rank}+ monster${t.count === 1 ? "" : "s"}.`;
    case "enhance":
      return `Polish gear ${t.count} time${t.count === 1 ? "" : "s"} at the Gear bench.`;
  }
}

function payOut(s: GameState, content: ContentIndex, index: number, at: number) {
  const q = s.quests.board[index]!;
  const reward = questReward(s, content, q);
  q.claimed = true;
  s.gold += reward.gold;
  for (const i of reward.items) gainItem(s, content, i.item, i.count);
  if (reward.recipe) s.crafting.known.push(reward.recipe);
  const parts = [
    reward.gold ? `${reward.gold} gold` : "",
    ...reward.items.map((i) => `${content.items.get(i.item)?.name ?? i.item}${i.count > 1 ? ` × ${i.count}` : ""}`),
    reward.recipe ? `the secret recipe for ${content.items.get(content.crafting.get(reward.recipe)!.output)?.name ?? reward.recipe}` : "",
  ].filter((x) => x);
  addFeed(s, at, `Quest done: ${describeQuest(content, q)} Reward: ${parts.join(", ")}.`);
}

export function claimQuest(state: GameState, content: ContentIndex, index: number, now: number): GameState {
  if (!questsUnlocked(state)) throw new Error("The quest board opens with the Bayou Bash final.");
  const q = state.quests.board[index];
  if (!q) throw new Error("No such quest.");
  if (q.claimed) throw new Error("Already claimed.");
  if (!questDone(state, content, q)) throw new Error("That quest isn't finished yet.");
  const s = structuredClone(state);
  payOut(s, content, index, now);
  return s;
}

/** Claims every finished quest (mutates `s`). Returns how many. */
export function autoClaim(s: GameState, content: ContentIndex, at: number): number {
  if (!questsUnlocked(s)) return 0;
  let n = 0;
  s.quests.board.forEach((q, i) => {
    if (questDone(s, content, q)) {
      payOut(s, content, i, at);
      n++;
    }
  });
  return n;
}

export function setAutoClaim(state: GameState, on: boolean): GameState {
  if (!questsUnlocked(state)) throw new Error("The quest board opens with the Bayou Bash final.");
  const s = structuredClone(state);
  s.quests.autoClaim = on;
  return s;
}
