import { content } from "../content";
import { RANKS } from "../engine/data/schema";

/** Glossary terms behind every Term/Info popover and the Help & Glossary tab. */
export interface GlossaryEntry {
  id: string;
  term: string;
  text: string;
  category: GlossaryCategory;
}

export const GLOSSARY_CATEGORIES = ["Stats", "Ranks and badges", "Elements", "Statuses", "Care", "Battles", "Systems"] as const;
export type GlossaryCategory = (typeof GLOSSARY_CATEGORIES)[number];

/** An icon per element so color is never the only signal. */
export const ELEMENT_ICONS: Record<string, string> = {
  heat: "🔥",
  splash: "💧",
  frost: "❄️",
  gust: "🌀",
  dirt: "🪨",
  spark: "⚡",
  leaf: "🍃",
  metal: "⚙️",
  glow: "✨",
  spook: "👻",
  fizz: "🫧",
  grime: "🦠",
};

const add = (category: GlossaryCategory, entries: [string, string, string][]) =>
  entries.map(([id, term, text]) => ({ id, term, text, category }) satisfies GlossaryEntry);

const RANK_TEXT: Record<string, string> = {
  F: "the weakest, common in the first areas",
  E: "a step up from F",
  D: "solid early-league monsters",
  C: "strong; most fused children reach C early on",
  B: "first appear in League 3",
  A: "first appear in League 5",
  S: "the six Roadside Legends from legendary dens and triple fusion",
  X: "rank X mythics, made only by triple fusion",
};

function build(): GlossaryEntry[] {
  const elementNames = (ids: string[] | undefined) => (ids ?? []).map((id) => content.elements.get(id)?.name ?? id).join(", ");
  const entries: GlossaryEntry[] = [
    ...add("Stats", [
      ["hp", "HP", "Hit points. A monster faints at 0. Tourneys carry HP from one fight to the next with no healing."],
      ["mp", "MP", "Magic points, spent by skills. Out of MP, a monster falls back on basic attacks."],
      ["atk", "ATK", "Attack. Raises the damage of physical skills; compared against the target's DEF."],
      ["def", "DEF", "Defense. Lowers the damage taken from physical skills."],
      ["wis", "WIS", "Wisdom. Raises magic damage and healing, and lowers magic damage taken (WIS against WIS)."],
      ["agi", "AGI", "Agility. Higher agility acts earlier in each round, with a little randomness."],
      ["lv", "Lv", "Level, 1 to 99. Levels come from XP won in battles and expeditions."],
      ["xp", "XP", "Experience. Wild monsters far below a monster's level give less XP."],
      ["temperament", "Temperament", "A monster's nature (steady, brave, sturdy, clever, speedy, hardy, jittery, lazy). It nudges which stats grow faster."],
      ["potentials", "Potentials", "Hidden 0-31 per stat that make two monsters of one species grow differently. Fusion and hatching give better potentials."],
    ]),
    ...add("Ranks and badges", [
      ["rank", "Rank", `Letter grade of a species, from F up to X (${RANKS.join(", ")}). Fusion makes a child one rank above its higher parent.`],
      ...RANKS.map((r): [string, string, string] => [`rank-${r}`, `Rank ${r}`, `Rank ${r}: ${RANK_TEXT[r]}.`]),
      ["stars", "★ Stars", "Star ranks (League 8): a level 99 monster can rank up for Gold Stars and gold, up to 5 stars. Each star is +5% to every stat."],
      ["ascended", "✪ Ascended stars", "Ascension (post-game): stars 6 to 10 past the fifth, each +4% to every stat, paid with Liberty Medals and Gold Stars. Fusing resets it."],
      ["plus", "+ Plus level", "Plus levels come from fusion. Each plus is +2% to every stat, and more plus carries more skills into the child."],
      ["mutation", "🧬 Mutation", "A fusion with a catalyst mutates the child: the catalyst's element joins its elements, +10% to every stat and one strange trait. Mutations never stack or pass down."],
      ["legendary", "👑 Legendary", "Rank S Roadside Legends from legendary dens and triple recipes. They can't go into two-parent fusions or be re-summoned."],
      ["mythic", "🌌 Mythic", "Rank X mythics, made only by triple fusion. They can't be fused again."],
      ["locked", "🔒 Locked", "A locked monster can't be released or used as a fusion parent. Tap the lock button on its card to toggle."],
      ["enhance", "Polish level", "Gear enhancement +1 to +10. Each level adds 8% of the gear's stats."],
    ]),
    ...content.bundle.elements.map((el) => ({
      id: `element-${el.id}`,
      term: `${ELEMENT_ICONS[el.id] ?? ""} ${el.name}`.trim(),
      text: `${el.name} element. Strong against (1.5x): ${elementNames(el.strongAgainst) || "nothing"}.${el.noEffectOn?.length ? ` No effect on: ${elementNames(el.noEffectOn)}.` : ""} Resisted hits do 0.75x.`,
      category: "Elements" as const,
    })),
    ...content.bundle.statuses.map((st) => ({ id: `status-${st.id}`, term: st.name, text: st.description, category: "Statuses" as const })),
    ...add("Care", [
      ["care-food", "🍽️ Food", "Drops 4 an hour (6 out in a party). Under 20 the monster is hungry: -10% stats in battle. Auto-feed gives Ranch Kibble at 30 or lower."],
      ["care-mood", "😊 Mood", "Drops 2 an hour. Play raises it."],
      ["care-discipline", "📏 Discipline", "Holds steady. Training raises it; some evolutions need it."],
      ["care-fitness", "💪 Fitness", "Drops 1 an hour (rises out in a party). Training raises it."],
      ["care-average", "Care average", "The average of the four care stats. 70 or more gives +5% stats in battle."],
      ["evolution", "Evolution", "Branched: the first branch whose conditions all hold wins, checked on level-up, care changes and every hour. Hold evolution keeps a monster in its form."],
    ]),
    ...add("Battles", [
      ["tactic", "Tactic", "Your only battle control: balanced, attack (hit hard), support (heal and buff more) or conserve (save MP). Monsters still pick their own skills."],
      ["gauntlet", "No healing", "Tourneys, cups and the Marathon are gauntlets: the same team fights every round back to back, keeping its HP and MP."],
      ["bench", "Bench", "Three monsters fight at once; the rest wait on the bench and step in, in order, as others faint."],
      ["sudden-death", "Sudden death", "From round 30 every hit grows 10% stronger each round and heals are halved. At round 40 the side with more of its total HP left wins."],
      ["weather", "Weather", "Areas roll a daily weather (once Weather and Terrain unlocks). It boosts some elements' skills (x1.2) and dampens others (x0.8)."],
      ["terrain", "Terrain", "Each area has a terrain. A monster on its home terrain gets +10% to every stat."],
      ["relic", "Relic", "A team-wide passive you bring into one tourney: stat bonuses, resists, regen or a heal at the start of each fight."],
    ]),
    ...add("Systems", [
      ["party", "Scouting party", "Up to a few monsters stationed in an area. They battle a wild group about once a minute, online or offline, earning XP, gold and items."],
      ["taming", "Taming", "After a win, a wild monster sometimes asks to join. It joins if the barn has room."],
      ["offline", "Offline progress", "Parties keep battling while the game is closed, up to 8 hours (more with the Late Show perk). Eggs and expeditions finish on real time."],
      ["tourney", "Tourney", "Hand-entered gauntlets. Clearing a tier pays gold and XP and unlocks new systems, areas and leagues."],
      ["fusion", "Fusion", "Two monsters (level 10+) become one higher-rank child at level 1 with a plus level, better potentials, some parent skills and traits. Parents are used up."],
      ["cross-family", "Cross-family fusion", "Parents from two families make a child of the family on the fusion chart."],
      ["special-recipe", "Special recipe", "Named parent pairs that always make one particular monster. The Field Guide keeps clues and found recipes."],
      ["triple-fusion", "Triple fusion", "Three particular monsters (level 50+) fuse into a legendary or a rank X mythic, by secret recipe."],
      ["grand-fusion", "Grand Fusion", "Post-game: four particular monsters (level 50+) fuse into a rank X Grand monster, by secret grand recipe. Some recipes also need a plus level, a mutation, held gear, stars or a holiday."],
      ["recipe-chain", "Recipe chain", "Special recipes whose child is a parent in the next recipe, ending in a rank A or recipe-only monster. Recipe-only monsters never appear in the wild or on the chart."],
      ["catalyst", "Catalyst", "An item used up in a fusion to mutate the child."],
      ["trait-grid", "Trait grid / bingo", "Traits sit on a 3x3 (later 4x4) grid. Traits sharing a tag in a full row, column or diagonal score a bingo: a stat bonus."],
      ["gear", "Gear", "Items a monster wears for extra stats or passives. Polish raises them, sockets take charms, and two pieces of one set give a set bonus."],
      ["charm", "Charm", "Small items socketed into gear: a flat stat, a stat multiplier, a resist or a status immunity."],
      ["gear-set", "Gear set", "Two different pieces of the same set in the two gear slots give the set's bonus."],
      ["mythic-gear", "Mythic gear", "A third gear slot for one fight-changing mythic piece, crafted at the Workshop. One of each piece per tourney team."],
      ["eggs", "Eggs and incubator", "Warm an egg in a free incubator slot and it hatches on real time, offline too, if the barn has room."],
      ["expedition", "Expedition", "Send 1 to 3 monsters away for 2, 8 or 24 hours. Rewards scale with party power against the destination's recommended power."],
      ["power", "Power", "A rough strength score from a monster's stats, used by expeditions."],
      ["craft-queue", "Craft queue", "The Workshop keeps crafting one chosen recipe from the idle loop whenever materials and gold allow."],
      ["quest", "Side quest", "A few daily requests from the neighbors for gold, materials, rare eggs and secret recipes. Auto-claim collects finished ones for you."],
      ["featured", "Featured area", "One open area a day: rarer spawns show up more, +25% XP and double drop chances."],
      ["den", "Legendary den", "A rank S legend shows up in one area on certain days or weather. Beat it for Gold Stars and a chance to tame it, once a day."],
      ["gold-stars", "Gold Stars", "A currency for star ranks, Ascension and mythic gear, from late tourneys, dens, cups and some expeditions."],
      ["season", "Season", "Closing the Season resets leagues 1-8, gold and levels for Season Tokens, which buy permanent perks."],
      ["medal", "Liberty Medal", "Post-game currency for Ascension, from League 10 first clears, weekly cups and Marathon milestones."],
      ["weekly-cup", "Weekly cup", "A post-game cup with a new rule set each Monday. The prize pays once a week."],
      ["marathon", "Marathon", "An endless post-game gauntlet. The first run each day is scored; later runs are practice."],
      ["field-guide", "Field Guide", "Every species you've owned. Family rewards pay at 50% and 100%, and re-summon brings any of them back at level 1 for gold."],
      ["barn", "Barn", "Holds your roster. Build it bigger in Shop & Upgrades; when it's full, recruits and hatchlings wait."],
    ]),
  ];
  return entries;
}

let cache: GlossaryEntry[] | null = null;
let byId: Map<string, GlossaryEntry> | null = null;

export function glossary(): GlossaryEntry[] {
  if (!cache) {
    cache = build();
    byId = new Map(cache.map((e) => [e.id, e]));
  }
  return cache;
}

export function glossaryEntry(id: string): GlossaryEntry | undefined {
  glossary();
  return byId!.get(id);
}

/** Stat keys to glossary ids. */
export const STAT_TERMS: [key: "hp" | "mp" | "atk" | "def" | "wis" | "agi", label: string][] = [
  ["hp", "HP"],
  ["mp", "MP"],
  ["atk", "ATK"],
  ["def", "DEF"],
  ["wis", "WIS"],
  ["agi", "AGI"],
];

/** Black or white text, whichever reads better on a background color (WCAG relative luminance). */
export function readableText(bg: string): "#111" | "#fff" {
  const hex = bg.replace("#", "");
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  // Contrast with #111 (L 0.0056) vs with white (L 1).
  return (lum + 0.05) / 0.0556 >= 1.05 / (lum + 0.05) ? "#111" : "#fff";
}
