import { z } from "zod";

/**
 * Content schemas. All game content (monsters, skills, areas, tourneys...) lives in
 * JSON under src/content and is validated against these at build/test time.
 * Adding a monster is a data change, never a code change.
 */

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "ids are kebab-case");

export const RANKS = ["F", "E", "D", "C", "B", "A", "S", "X"] as const;
export const Rank = z.enum(RANKS);
export const Tone = z.enum(["cute", "cool", "funny"]);

export const Stats = z.object({
  hp: z.number().int().positive(),
  mp: z.number().int().nonnegative(),
  atk: z.number().int().nonnegative(),
  def: z.number().int().nonnegative(),
  wis: z.number().int().nonnegative(),
  agi: z.number().int().nonnegative(),
});
export const STAT_KEYS = ["hp", "mp", "atk", "def", "wis", "agi"] as const;
export type StatKey = (typeof STAT_KEYS)[number];

export const Element = z.object({
  id,
  name: z.string(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  /** Elements this one deals 1.5x damage to. */
  strongAgainst: z.array(id),
  /** Elements this one deals 0 damage to. */
  noEffectOn: z.array(id).default([]),
});

export const Family = z.object({
  id,
  name: z.string(),
  description: z.string(),
  /** Unlock key needed before this family shows up anywhere; omit for always available. */
  unlock: id.optional(),
  /**
   * Crafting materials dropped by defeated wild monsters of this family, rolled per monster
   * after each won idle battle once gear crafting is unlocked. Table shape: [{ item, chance }].
   */
  drops: z.array(z.object({ item: id, chance: z.number().min(0).max(1) })).default([]),
  /**
   * Legendary family (Hollywood Showdown tier 2): holds only rank S legendaries from legendary dens.
   * It stays out of the fusion chart, and its monsters are never fusion parents or children.
   */
  legendary: z.boolean().default(false),
  /**
   * Mythic family (Space Coast Grand Prix tier 2): holds only rank X mythics made by triple fusion.
   * Like a legendary family it stays out of the fusion chart.
   */
  mythic: z.boolean().default(false),
  /**
   * Grand family (Grand Fusion, post-game): holds only the rank X Grand monsters made by a grand
   * recipe. Always also a mythic family, so it stays off the fusion chart.
   */
  grand: z.boolean().default(false),
});

export const StatusMod = z.discriminatedUnion("type", [
  /** Multiplies a stat while active. */
  z.object({ type: z.literal("stat-mult"), stat: z.enum(["atk", "def", "wis", "agi"]), mult: z.number().positive() }),
  /** Loses this fraction of max HP at the end of each round. */
  z.object({ type: z.literal("dot"), percent: z.number().positive() }),
  /** Chance to lose the turn. */
  z.object({ type: z.literal("skip"), chance: z.number().min(0).max(1) }),
  /** Multiplies the accuracy of this monster's skills. */
  z.object({ type: z.literal("accuracy-mult"), mult: z.number().positive() }),
]);

export const StatusEffect = z.object({
  id,
  name: z.string(),
  description: z.string(),
  durationTurns: z.number().int().positive(),
  /** Helpful statuses are treated as buffs by the AI. */
  helpful: z.boolean().default(false),
  /** Ends early when the monster takes damage (like sleep). */
  breaksOnHit: z.boolean().default(false),
  mods: z.array(StatusMod).min(1),
});

export const Skill = z.object({
  id,
  name: z.string(),
  element: id,
  kind: z.enum(["attack", "magic", "heal", "buff", "debuff"]),
  target: z.enum(["enemy", "all-enemies", "self", "ally", "all-allies"]),
  power: z.number().nonnegative(),
  mpCost: z.number().int().nonnegative(),
  accuracy: z.number().min(0).max(1).default(1),
  status: z.object({ id, chance: z.number().min(0).max(1) }).optional(),
  description: z.string(),
});

export const TraitEffect = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stat-mult"), stat: z.enum(STAT_KEYS), mult: z.number().positive() }),
  z.object({ type: z.literal("regen"), resource: z.enum(["hp", "mp"]), percentPerTurn: z.number().positive() }),
  z.object({ type: z.literal("element-resist"), element: id, mult: z.number().nonnegative() }),
  z.object({ type: z.literal("status-immune"), status: id }),
]);

export const Trait = z.object({
  id,
  name: z.string(),
  /** Tags line up on the trait grid for bingo bonuses. */
  tags: z.array(z.string()).min(1),
  effects: z.array(TraitEffect),
  description: z.string(),
});

export const CARE_KEYS = ["food", "mood", "discipline", "fitness"] as const;
export type CareKey = (typeof CARE_KEYS)[number];

/** A relic's team-wide passive. Optional family/element filters limit stat-mult to matching monsters. */
export const RelicEffect = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stat-mult"), stat: z.enum(STAT_KEYS), mult: z.number().positive(), family: id.optional(), element: id.optional() }),
  z.object({ type: z.literal("regen"), resource: z.enum(["hp", "mp"]), percentPerTurn: z.number().positive() }),
  z.object({ type: z.literal("element-resist"), element: id, mult: z.number().nonnegative() }),
  /** Restores this share of max HP or MP to every standing team member at the start of each tourney fight. */
  z.object({ type: z.literal("fight-heal"), resource: z.enum(["hp", "mp"]), percent: z.number().positive().max(0.5) }),
  /** The team's skills ignore weather dampening. */
  z.object({ type: z.literal("weather-shield") }),
]);

/**
 * Mythic gear effects (Space Coast Grand Prix final), resolved in the battle sim:
 * - first-strike: always acts before anything without it in round 1.
 * - endure: survives the first lethal hit of each battle at 1 HP.
 * - no-spread: skills that hit every foe take no spread penalty.
 * - turn-heal: heals MYTHIC_TURN_HEAL of max HP at the end of each of its own turns.
 * - reflect: sends MYTHIC_REFLECT of the damage each hit deals it back to the attacker.
 * - status-immune: immune to every harmful status.
 */
export const MYTHIC_EFFECTS = ["first-strike", "endure", "no-spread", "turn-heal", "reflect", "status-immune"] as const;
export const MythicEffect = z.enum(MYTHIC_EFFECTS);

export const Item = z.object({
  id,
  name: z.string(),
  kind: z.enum(["bait", "food", "material", "gear", "key", "catalyst", "egg", "charm", "relic"]),
  description: z.string(),
  gear: z
    .object({
      stats: Stats.partial(),
      /** Passive effects, in the same shapes as trait effects. */
      effects: z.array(TraitEffect).default([]),
      /** Charm sockets (used once gear enhancement unlocks). */
      sockets: z.number().int().min(0).max(2).default(0),
      /** Gear set this piece belongs to (gear-sets.json); two different pieces of a set worn together give its bonus. */
      set: id.optional(),
      /** Mythic gear (mythic-gear unlock): goes only in the mythic slot, one per monster, and has this effect. */
      mythic: MythicEffect.optional(),
    })
    .optional(),
  /**
   * Fusion catalyst (mutation fusion, Space Coast Grand Prix tier 1): added to a fusion, it makes the
   * child mutated with this element and one trait from this pool (see mutation.ts).
   */
  catalyst: z.object({ element: id, traits: z.array(id).min(1) }).optional(),
  /** A relic's team-wide passives (relic items, Tornado Alley Classic final). */
  relic: z.object({ effects: z.array(RelicEffect).min(1) }).optional(),
  /** What a charm adds when slotted into a gear socket (charm items). */
  charm: z
    .object({
      stats: Stats.partial().default({}),
      effects: z.array(TraitEffect).default([]),
    })
    .optional(),
  /** Gold price in the Shop; omit for items the Shop doesn't sell. */
  price: z.number().int().positive().optional(),
  /** Care change when fed to a monster (food items). */
  food: z.object({ food: z.number(), mood: z.number(), discipline: z.number(), fitness: z.number() }).partial().optional(),
  /** What can hatch from this egg (egg items). */
  egg: z
    .object({
      hatchMinutes: z.number().positive(),
      pool: z.array(z.object({ species: id, weight: z.number().positive() })).min(1),
    })
    .optional(),
});

/** Conditions are shared by evolutions, unlocks and area gates. */
export const Condition = z.discriminatedUnion("type", [
  z.object({ type: z.literal("level"), min: z.number().int().positive() }),
  z.object({ type: z.literal("care"), stat: z.enum(["food", "mood", "discipline", "fitness"]), min: z.number(), max: z.number().optional() }),
  z.object({ type: z.literal("wins"), min: z.number().int().positive() }),
  z.object({ type: z.literal("holding"), item: id }),
  z.object({ type: z.literal("time-of-day"), fromHour: z.number().int().min(0).max(23), toHour: z.number().int().min(0).max(23) }),
  z.object({ type: z.literal("unlocked"), key: id }),
]);

export const Species = z.object({
  id,
  name: z.string(),
  family: id,
  elements: z.array(id).min(1).max(2),
  rank: Rank,
  tone: Tone,
  size: z.enum(["tiny", "small", "medium", "large", "huge"]),
  baseStats: Stats,
  /** Stat gained per level, before potentials and temperament. */
  growth: Stats,
  learnset: z.array(z.object({ skill: id, level: z.number().int().positive() })).min(1),
  innateTraits: z.array(id).default([]),
  evolutions: z.array(z.object({ to: id, conditions: z.array(Condition).min(1) })).default([]),
  art: z.object({ emoji: z.string(), color: z.string().regex(/^#[0-9a-f]{6}$/i) }),
  flavor: z.string(),
  /** Unlock key needed before this species shows up in the wild or as a fusion child (on top of its family's). */
  unlock: id.optional(),
  /** Home terrain (terrains.json): +10% stats when a battle's terrain matches, once weather-affinities is owned. */
  terrain: id.optional(),
  /** Seasonal event species (events.json): only spawns during its event and is never a fusion child. */
  event: id.optional(),
  /**
   * Rank S legendary (legendary dens, Hollywood Showdown tier 2): only tamed from its den. Never a
   * fusion parent or child, never re-summoned, never in the wild or in eggs. Lives in a legendary family.
   */
  legendary: z.boolean().default(false),
  /**
   * Rank X mythic (triple fusion, Space Coast Grand Prix tier 2): only made by a triple fusion recipe.
   * Never a fusion parent or child, never in the wild or in eggs. Lives in a mythic family.
   */
  mythic: z.boolean().default(false),
  /**
   * Weekly cup prize (cups.json `prize`): only awarded once, by winning that cup for the first time.
   * Never in the wild, in eggs, from evolution or as a fusion child (it can still be a parent).
   */
  cupPrize: z.boolean().default(false),
  /**
   * Recipe-only species (recipe chains): only made by a special recipe naming it. Never in the
   * wild, in eggs, from evolution or as a chart child; re-summonable once owned like anything else.
   */
  recipeOnly: z.boolean().default(false),
  /**
   * Grand monster (Grand Fusion, post-game): a rank X mythic made only by a four-parent grand recipe
   * (grand-recipes.json). Never fused again; re-summon opens once one has been made.
   */
  grand: z.boolean().default(false),
});

export const Schedule = z.object({
  /** 0 = Sunday ... 6 = Saturday, player's local time. Omit for every day. */
  days: z.array(z.number().int().min(0).max(6)).optional(),
  /** Local hours, inclusive start, exclusive end; may wrap past midnight. */
  hours: z.tuple([z.number().int().min(0).max(23), z.number().int().min(0).max(24)]).optional(),
});

export const Area = z.object({
  id,
  name: z.string(),
  region: z.string(),
  description: z.string(),
  unlock: id.optional(),
  encounters: z
    .array(
      z.object({
        species: id,
        weight: z.number().positive(),
        levels: z.tuple([z.number().int().positive(), z.number().int().positive()]),
        schedule: Schedule.optional(),
        /** Named event spawn: shown on the rotation board and only rolled once area rotation unlocks. */
        event: z.string().optional(),
      }),
    )
    .min(1),
  drops: z.array(z.object({ item: id, chance: z.number().min(0).max(1) })).default([]),
  /** Rolled after each win once eggs are unlocked; for eggs and other den finds. */
  den: z.array(z.object({ item: id, chance: z.number().min(0).max(1) })).default([]),
  /** Daily weather table (one weighted pick per area per local day, see weather.ts). Omit for always clear. */
  weather: z.array(z.object({ weather: id, weight: z.number().positive() })).optional(),
  /** The area's terrain (terrains.json). */
  terrain: id.optional(),
});

/**
 * One gauntlet fight (tourneys, weekly cups). Opponents may declare star tiers, a mutation and a
 * piece of mythic gear (Liberty League Finals).
 */
export const TourneyFight = z.object({
  name: z.string(),
  /** Opponents may declare star tiers (0-5, +5% stats each, see stars.ts). */
  team: z
    .array(
      z.object({
        species: id,
        level: z.number().int().positive(),
        stars: z.number().int().min(0).max(5).optional(),
        /** A mutated opponent: the catalyst's element rule, +10% stats and this trait from its pool (mutation.ts). */
        mutation: z.object({ catalyst: id, trait: id }).optional(),
        /** A piece of mythic gear the opponent wears (always active for opponents). */
        mythicGear: id.optional(),
      }),
    )
    .min(1),
  /** Declared weather: always applies to this fight (weather.json). */
  weather: id.optional(),
  /** Declared terrain: applies once weather-affinities is owned (terrains.json). */
  terrain: id.optional(),
});

export const Tourney = z.object({
  id,
  name: z.string(),
  /** "main" tourneys gate progress; "side" tourneys are optional. */
  track: z.enum(["main", "side"]),
  league: z.number().int().positive(),
  tier: z.number().int().positive(),
  requires: id.optional(),
  teamSize: z.number().int().min(1).max(6),
  /** Rule text shown to the player. */
  rules: z.array(z.string()).default([]),
  /** Machine-checked entry limits behind the rule text. Every listed limit must pass. */
  restrict: z
    .object({
      sizes: z.array(z.enum(["tiny", "small", "medium", "large", "huge"])).optional(),
      families: z.array(id).optional(),
      /** The monster must have at least one of these elements. */
      elements: z.array(id).optional(),
      /** "all" (default): every listed limit must pass. "any": passing one listed limit is enough. */
      match: z.enum(["all", "any"]).default("all"),
      /** No fusions allowed: only monsters that were tamed or hatched (never fused or re-summoned) may enter. Checked on top of the rest. */
      noFused: z.boolean().optional(),
      /** One family only: every team member must share a family. Checked on top of the rest. */
      oneFamily: z.boolean().optional(),
      /**
       * No repeats from earlier rounds (Liberty League Finals): a monster on the first-clear winning
       * team of an earlier tier of the same league can't enter (see liberty.ts).
       */
      noRepeats: z.boolean().optional(),
    })
    .optional(),
  fights: z.array(TourneyFight).min(1),
  /** Unlock keys granted on first clear. */
  grants: z.array(id).default([]),
  /** Items granted on first clear. */
  items: z.array(z.object({ item: id, count: z.number().int().positive() })).default([]),
});

export const Recipe = z.object({
  id,
  /** Each parent is a species id or "family:<id>". */
  parents: z.array(z.string()).min(2).max(3),
  child: id,
  hint: z.string().optional(),
});

/**
 * Special recipe (fusion layer 5, Big Apple Invitational tier 1): a named pair of parents that
 * fuses into one specific species, overriding the chart. Each parent is a species id, or one of
 * them may be "family:<id>". Order doesn't matter. Inert until special-recipes is owned.
 */
export const SpecialRecipe = z.object({
  id,
  name: z.string(),
  parents: z.tuple([z.string(), z.string()]),
  child: id,
  /** Vague clue shown in the Field Guide before the recipe is found. */
  hint: z.string().min(1),
  /**
   * Recipe chain this recipe belongs to (DQM style: one step's child is a parent of the next).
   * A chain recipe only hits once both parents' own unlocks (family and species) are owned.
   */
  chain: id.optional(),
});

/**
 * Triple fusion recipe (Space Coast Grand Prix tier 2): three specific parents, in any order, fuse
 * into a rank S legendary or a rank X mythic. One parent may be "family:<id>". Secret until made once.
 */
export const TripleRecipe = z.object({
  id,
  name: z.string(),
  parents: z.tuple([z.string(), z.string(), z.string()]),
  child: id,
  /** Vague clue shown in the Field Guide before the recipe is found. */
  hint: z.string().min(1),
});

/**
 * A condition a grand recipe checks at fusion time, on top of its four parents:
 * - plus: the named parent has at least this plus level;
 * - mutation: the named parent is mutated with this catalyst;
 * - holding: the named parent wears this gear item (either gear slot);
 * - stars: the named parent (or, with no parent, the four together) has at least this many stars;
 * - event: the fusion happens while this seasonal event runs (by the game clock).
 * `parent` names one of the recipe's species parents.
 */
export const GrandCondition = z.discriminatedUnion("type", [
  z.object({ type: z.literal("plus"), parent: id, min: z.number().int().positive() }),
  z.object({ type: z.literal("mutation"), parent: id, catalyst: id }),
  z.object({ type: z.literal("holding"), parent: id, item: id }),
  z.object({ type: z.literal("stars"), parent: id.optional(), min: z.number().int().positive() }),
  z.object({ type: z.literal("event"), event: id }),
]);

/**
 * Grand recipe (Grand Fusion, post-game): exactly four parents, in any order (at most one
 * "family:<id>" slot), plus optional conditions, fuse into a rank X Grand monster. Secret until made.
 */
export const GrandRecipe = z.object({
  id,
  name: z.string(),
  parents: z.tuple([z.string(), z.string(), z.string(), z.string()]),
  child: id,
  conditions: z.array(GrandCondition).default([]),
  /** Clue shown in the Field Guide before the recipe is made. */
  hint: z.string().min(1),
});

/** Cross-family fusion chart: an unordered pair of families and the family their child comes from. */
export const FusionChartEntry = z.object({
  families: z.tuple([id, id]),
  result: id,
});

/** Trait grid bingo: three traits sharing this tag in a line give this stat bonus. */
export const BingoBonus = z.object({
  tag: z.string(),
  name: z.string(),
  stat: z.enum(STAT_KEYS),
  /** Added to the stat multiplier per completed line (0.08 = +8%). */
  bonus: z.number().positive().max(0.5),
});

/** Gear crafting recipe: materials and gold make one piece of gear (or a charm), instantly, at the Workshop. */
export const CraftRecipe = z.object({
  id,
  /** The gear or charm item made. */
  output: id,
  /** 1-3: tier t needs Workshop level t - 1. */
  tier: z.number().int().min(1).max(3),
  gold: z.number().int().nonnegative(),
  materials: z.array(z.object({ item: id, count: z.number().int().positive() })).min(1),
  /** Hidden recipes stay off the list until a side quest reveals them. */
  hidden: z.boolean().default(false),
  /** Unlock key needed before the recipe shows up at all (charm recipes need gear enhancement). */
  unlock: id.optional(),
});

/** An expedition destination: a far-off place a small party visits for hours (see expeditions.ts). */
export const Destination = z.object({
  id,
  name: z.string(),
  description: z.string(),
  /** Unlock key needed before the destination can be picked; omit for always open. */
  unlock: id.optional(),
  /** Team power (sum of members' stat totals) that earns full rewards. */
  power: z.number().positive(),
  /** Gold per hour at full power. */
  gold: z.number().nonnegative(),
  /** XP per hour at full power, shared by the party. */
  xp: z.number().nonnegative(),
  /** Item finds per hour at full power, each a weighted pick from loot. */
  finds: z.number().nonnegative(),
  loot: z.array(z.object({ item: id, weight: z.number().positive() })).min(1),
});

/** Side quest board templates. The board draws a few each day; see quests.ts. */
export const QuestTemplate = z.object({
  id,
  kind: z.enum(["deliver", "area-wins", "hatch", "fuse-family", "craft", "fuse-rank", "enhance"]),
  /** fuse-rank: the child must be this rank or higher. */
  rank: Rank.optional(),
  /** Seasonal event quest: only goes up on the board while this event runs (events.json). */
  event: id.optional(),
  /** deliver: monster must have this element (and level). */
  element: id.optional(),
  family: id.optional(),
  minLevel: z.number().int().positive().optional(),
  /** How many (wins, hatches, fusions, crafts). Deliver quests use 1. */
  count: z.number().int().positive().default(1),
  reward: z.object({
    gold: z.number().int().nonnegative().default(0),
    items: z.array(z.object({ item: id, count: z.number().int().positive() })).default([]),
    /** A hidden crafting recipe this quest reveals (only offered while it is still hidden). */
    recipe: id.optional(),
  }),
});

/** Battle weather (weather.json): boosts some elements' damage and dampens others'. */
export const Weather = z.object({
  id,
  name: z.string(),
  emoji: z.string(),
  description: z.string(),
  /** Attack and magic skills of these elements deal WEATHER_BOOST (x1.2) damage. */
  boost: z.array(id).default([]),
  /** Attack and magic skills of these elements deal WEATHER_DAMPEN (x0.8) damage. */
  dampen: z.array(id).default([]),
});

/** Battle terrain (terrains.json): monsters whose species terrain matches get +10% stats. */
export const Terrain = z.object({
  id,
  name: z.string(),
  emoji: z.string(),
  description: z.string(),
});

/** Gear set (gear-sets.json): two different pieces of the set worn together give the bonus. */
export const GearSet = z.object({
  id,
  name: z.string(),
  description: z.string(),
  bonus: z.object({
    stats: Stats.partial().default({}),
    effects: z.array(TraitEffect).default([]),
  }),
});

/**
 * Legendary den (dens.json, Hollywood Showdown tier 2): a single boss fight against a rank S
 * legendary (with a couple of escorts) that appears in one area on certain weekdays and/or in certain weather (see dens.ts).
 * At least one of days or weather must be set.
 */
export const Den = z.object({
  id,
  name: z.string(),
  description: z.string(),
  area: id,
  /** The legendary boss (a species marked legendary). */
  species: id,
  /** 0 = Sunday ... 6 = Saturday, local time. Omit for any day. */
  days: z.array(z.number().int().min(0).max(6)).optional(),
  /** The area's weather that day must be one of these (weather.json). Omit for any weather. */
  weather: z.array(id).optional(),
  level: z.number().int().positive(),
  stars: z.number().int().min(0).max(5),
  /** Boss max HP multiplier. */
  hpMult: z.number().min(1).max(20),
  /** Monsters that fight beside the boss (never tamed). */
  escorts: z.array(z.object({ species: id, level: z.number().int().positive(), stars: z.number().int().min(0).max(5).optional() })).max(4).default([]),
  teamSize: z.number().int().min(1).max(6),
});

const MonthDay = z.tuple([z.number().int().min(1).max(12), z.number().int().min(1).max(31)]);

/** When a seasonal event runs, in the player's local time, every year. */
export const EventWindow = z.discriminatedUnion("type", [
  /** From month/day to month/day inclusive; may wrap past New Year (Dec 15 - Jan 5). */
  z.object({ type: z.literal("dates"), from: MonthDay, to: MonthDay }),
  /** The nth weekday of a month (0 = Sunday) plus days before and after, e.g. the fourth Thursday of November. */
  z.object({
    type: z.literal("nth-weekday"),
    month: z.number().int().min(1).max(12),
    weekday: z.number().int().min(0).max(6),
    n: z.number().int().min(1).max(5),
    daysBefore: z.number().int().min(0).max(14).default(0),
    daysAfter: z.number().int().min(0).max(14).default(0),
  }),
]);

/** A yearly seasonal event (events.json): banner, bonus spawns, a shop and board quests. */
export const GameEvent = z.object({
  id,
  name: z.string(),
  emoji: z.string(),
  banner: z.string(),
  window: EventWindow,
  /** Bonus spawns added to every open area while the event runs, at that area's levels. */
  spawns: z.array(z.object({ species: id, weight: z.number().positive() })).min(1),
  /** Event shop: items sold for gold only during the event. */
  shop: z.array(z.object({ item: id, price: z.number().int().positive() })).default([]),
});

/**
 * Weekly cup (cups.json, post-game): one rule set from the pool runs each week (see cups.ts). Every
 * listed limit must pass. Opponents are declared like tourney fights.
 */
export const WeeklyCup = z.object({
  id,
  /** First cup week this cup joins the rotation (a cup added later can't reshuffle weeks already shown). */
  sinceWeek: z.number().int().optional(),
  name: z.string(),
  emoji: z.string(),
  description: z.string(),
  /** Rule text shown to the player. */
  rules: z.array(z.string()).min(1),
  restrict: z.object({
    /** One family only: every team member shares a family. */
    oneFamily: z.boolean().optional(),
    /** Every team member is this rank or lower. */
    maxRank: Rank.optional(),
    /** No mythic gear on the team (and none counts in battle). */
    noMythicGear: z.boolean().optional(),
    /** Every team member shares at least one element. */
    oneElement: z.boolean().optional(),
    /** Monsters above this level fight at this level. */
    levelCap: z.number().int().positive().max(98).optional(),
    /** Tamed or hatched monsters only (no fused or re-summoned ones). */
    noFused: z.boolean().optional(),
    /** At least `count` team members come from this family. */
    minFamily: z.object({ family: id, count: z.number().int().min(1).max(6) }).optional(),
  }),
  /**
   * A monster awarded once ever, on the first win of this cup (see cups.ts). The unlock key is
   * granted with it and records that it was paid. The species must be marked cupPrize.
   */
  prize: z.object({ species: id, unlock: id }).optional(),
  fights: z.array(TourneyFight).min(1),
});

export const Unlock = z.object({
  id,
  name: z.string(),
  system: z.enum(["taming", "raising", "fusion", "traits", "gear", "upgrades", "world", "tourney", "automation", "side"]),
  layer: z.number().int().positive(),
  description: z.string(),
});

export const ContentBundle = z.object({
  elements: z.array(Element),
  families: z.array(Family),
  statuses: z.array(StatusEffect),
  skills: z.array(Skill),
  traits: z.array(Trait),
  items: z.array(Item),
  species: z.array(Species),
  areas: z.array(Area),
  tourneys: z.array(Tourney),
  recipes: z.array(Recipe),
  specialRecipes: z.array(SpecialRecipe),
  tripleRecipes: z.array(TripleRecipe),
  grandRecipes: z.array(GrandRecipe),
  unlocks: z.array(Unlock),
  fusionChart: z.array(FusionChartEntry),
  bingo: z.array(BingoBonus),
  crafting: z.array(CraftRecipe),
  quests: z.array(QuestTemplate),
  expeditions: z.array(Destination),
  weather: z.array(Weather),
  terrains: z.array(Terrain),
  gearSets: z.array(GearSet),
  events: z.array(GameEvent),
  dens: z.array(Den),
  cups: z.array(WeeklyCup),
});

export type Element = z.infer<typeof Element>;
export type Family = z.infer<typeof Family>;
export type StatusEffect = z.infer<typeof StatusEffect>;
export type StatusMod = z.infer<typeof StatusMod>;
export type Skill = z.infer<typeof Skill>;
export type Trait = z.infer<typeof Trait>;
export type Item = z.infer<typeof Item>;
export type Condition = z.infer<typeof Condition>;
export type Species = z.infer<typeof Species>;
export type Area = z.infer<typeof Area>;
export type Tourney = z.infer<typeof Tourney>;
export type Recipe = z.infer<typeof Recipe>;
export type SpecialRecipe = z.infer<typeof SpecialRecipe>;
export type TripleRecipe = z.infer<typeof TripleRecipe>;
export type GrandRecipe = z.infer<typeof GrandRecipe>;
export type GrandCondition = z.infer<typeof GrandCondition>;
export type MythicEffect = z.infer<typeof MythicEffect>;
export type Unlock = z.infer<typeof Unlock>;
export type FusionChartEntry = z.infer<typeof FusionChartEntry>;
export type BingoBonus = z.infer<typeof BingoBonus>;
export type CraftRecipe = z.infer<typeof CraftRecipe>;
export type QuestTemplate = z.infer<typeof QuestTemplate>;
export type Destination = z.infer<typeof Destination>;
export type TraitEffect = z.infer<typeof TraitEffect>;
export type Weather = z.infer<typeof Weather>;
export type Terrain = z.infer<typeof Terrain>;
export type GearSet = z.infer<typeof GearSet>;
export type RelicEffect = z.infer<typeof RelicEffect>;
export type EventWindow = z.infer<typeof EventWindow>;
export type GameEvent = z.infer<typeof GameEvent>;
export type Den = z.infer<typeof Den>;
export type WeeklyCup = z.infer<typeof WeeklyCup>;
export type TourneyFight = z.infer<typeof TourneyFight>;
export type Stats = z.infer<typeof Stats>;
export type Rank = z.infer<typeof Rank>;
export type ContentBundle = z.infer<typeof ContentBundle>;
