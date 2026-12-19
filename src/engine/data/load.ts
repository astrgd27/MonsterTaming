import { ContentBundle, type ContentBundle as Bundle, type Condition } from "./schema";

/** Skills with this element ignore matchups. */
export const NEUTRAL_ELEMENT = "none";

export interface ContentIndex {
  bundle: Bundle;
  elements: Map<string, Bundle["elements"][number]>;
  families: Map<string, Bundle["families"][number]>;
  statuses: Map<string, Bundle["statuses"][number]>;
  skills: Map<string, Bundle["skills"][number]>;
  traits: Map<string, Bundle["traits"][number]>;
  items: Map<string, Bundle["items"][number]>;
  species: Map<string, Bundle["species"][number]>;
  areas: Map<string, Bundle["areas"][number]>;
  tourneys: Map<string, Bundle["tourneys"][number]>;
  recipes: Map<string, Bundle["recipes"][number]>;
  specialRecipes: Map<string, Bundle["specialRecipes"][number]>;
  tripleRecipes: Map<string, Bundle["tripleRecipes"][number]>;
  grandRecipes: Map<string, Bundle["grandRecipes"][number]>;
  unlocks: Map<string, Bundle["unlocks"][number]>;
  /** Cross-family fusion chart keyed by chartKey(a, b). */
  fusionChart: Map<string, string>;
  bingo: Map<string, Bundle["bingo"][number]>;
  crafting: Map<string, Bundle["crafting"][number]>;
  quests: Map<string, Bundle["quests"][number]>;
  expeditions: Map<string, Bundle["expeditions"][number]>;
  weather: Map<string, Bundle["weather"][number]>;
  terrains: Map<string, Bundle["terrains"][number]>;
  gearSets: Map<string, Bundle["gearSets"][number]>;
  events: Map<string, Bundle["events"][number]>;
  dens: Map<string, Bundle["dens"][number]>;
  cups: Map<string, Bundle["cups"][number]>;
}

/** Key for an unordered family pair in the fusion chart. */
export function chartKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export class ContentError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Content has ${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  }
}

function indexById<T extends { id: string }>(kind: string, list: T[], problems: string[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const entry of list) {
    if (map.has(entry.id)) problems.push(`duplicate ${kind} id "${entry.id}"`);
    map.set(entry.id, entry);
  }
  return map;
}

/**
 * Parse raw content, then check every cross-reference (species -> family, skill -> element, ...).
 * Throws ContentError listing every problem found, so content authors fix them in one pass.
 */
export function loadContent(raw: unknown): ContentIndex {
  const parsed = ContentBundle.safeParse(raw);
  if (!parsed.success) {
    throw new ContentError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  }
  const b = parsed.data;
  const problems: string[] = [];
  const idx: ContentIndex = {
    bundle: b,
    elements: indexById("element", b.elements, problems),
    families: indexById("family", b.families, problems),
    statuses: indexById("status", b.statuses, problems),
    skills: indexById("skill", b.skills, problems),
    traits: indexById("trait", b.traits, problems),
    items: indexById("item", b.items, problems),
    species: indexById("species", b.species, problems),
    areas: indexById("area", b.areas, problems),
    tourneys: indexById("tourney", b.tourneys, problems),
    recipes: indexById("recipe", b.recipes, problems),
    specialRecipes: indexById("special recipe", b.specialRecipes, problems),
    tripleRecipes: indexById("triple recipe", b.tripleRecipes, problems),
    grandRecipes: indexById("grand recipe", b.grandRecipes, problems),
    unlocks: indexById("unlock", b.unlocks, problems),
    fusionChart: new Map(),
    bingo: new Map(),
    crafting: indexById("crafting recipe", b.crafting, problems),
    quests: indexById("quest", b.quests, problems),
    expeditions: indexById("expedition destination", b.expeditions, problems),
    weather: indexById("weather", b.weather, problems),
    terrains: indexById("terrain", b.terrains, problems),
    gearSets: indexById("gear set", b.gearSets, problems),
    events: indexById("event", b.events, problems),
    dens: indexById("den", b.dens, problems),
    cups: indexById("weekly cup", b.cups, problems),
  };

  const ref = (map: Map<string, unknown>, kind: string, value: string | undefined, where: string) => {
    if (value !== undefined && !map.has(value)) problems.push(`${where}: unknown ${kind} "${value}"`);
  };
  const checkConditions = (conds: Condition[], where: string) => {
    for (const c of conds) {
      if (c.type === "holding") ref(idx.items, "item", c.item, where);
      if (c.type === "unlocked") ref(idx.unlocks, "unlock", c.key, where);
    }
  };

  for (const e of b.elements) {
    for (const t of [...e.strongAgainst, ...e.noEffectOn]) ref(idx.elements, "element", t, `element ${e.id}`);
  }
  for (const f of b.families) {
    ref(idx.unlocks, "unlock", f.unlock, `family ${f.id}`);
    if (f.legendary && f.mythic) problems.push(`family ${f.id}: can't be both legendary and mythic`);
    if (f.grand && !f.mythic) problems.push(`family ${f.id}: a grand family is also a mythic family`);
    for (const d of f.drops) {
      ref(idx.items, "item", d.item, `family ${f.id}`);
      if (idx.items.get(d.item) && idx.items.get(d.item)!.kind !== "material") problems.push(`family ${f.id}: drop "${d.item}" must be a material`);
    }
  }
  for (const s of b.skills) {
    // "none" is the neutral element: no strengths, no weaknesses.
    if (s.element !== NEUTRAL_ELEMENT) ref(idx.elements, "element", s.element, `skill ${s.id}`);
    ref(idx.statuses, "status", s.status?.id, `skill ${s.id}`);
  }
  for (const t of b.traits) {
    for (const eff of t.effects) {
      if (eff.type === "element-resist") ref(idx.elements, "element", eff.element, `trait ${t.id}`);
      if (eff.type === "status-immune") ref(idx.statuses, "status", eff.status, `trait ${t.id}`);
    }
  }
  for (const sp of b.species) {
    const w = `species ${sp.id}`;
    ref(idx.families, "family", sp.family, w);
    sp.elements.forEach((e) => ref(idx.elements, "element", e, w));
    sp.learnset.forEach((l) => ref(idx.skills, "skill", l.skill, w));
    sp.innateTraits.forEach((t) => ref(idx.traits, "trait", t, w));
    ref(idx.unlocks, "unlock", sp.unlock, w);
    ref(idx.terrains, "terrain", sp.terrain, w);
    ref(idx.events, "event", sp.event, w);
    const fam = idx.families.get(sp.family);
    if (sp.legendary && sp.rank !== "S") problems.push(`${w}: legendaries are rank S`);
    if (fam && sp.legendary !== fam.legendary) problems.push(`${w}: legendary species and legendary families go together`);
    if (sp.legendary && sp.evolutions.length) problems.push(`${w}: legendaries don't evolve`);
    if (sp.mythic !== (sp.rank === "X")) problems.push(`${w}: mythics are rank X, and rank X is only for mythics`);
    if (fam && sp.mythic !== fam.mythic) problems.push(`${w}: mythic species and mythic families go together`);
    if (sp.mythic && sp.evolutions.length) problems.push(`${w}: mythics don't evolve`);
    if (sp.mythic && (sp.event || sp.legendary)) problems.push(`${w}: mythics aren't event species or legendaries`);
    if (sp.grand && !sp.mythic) problems.push(`${w}: grand monsters are rank X mythics`);
    if (fam && sp.grand !== fam.grand) problems.push(`${w}: grand species and grand families go together`);
    if (sp.recipeOnly && (sp.legendary || sp.mythic || sp.event || sp.cupPrize)) problems.push(`${w}: a recipe-only species can't be a legendary, mythic, event species or cup prize`);
    if (sp.recipeOnly && !b.specialRecipes.some((r) => r.child === sp.id)) problems.push(`${w}: recipe-only species needs a special recipe that makes it`);
    for (const evo of sp.evolutions) {
      ref(idx.species, "species", evo.to, w);
      if (idx.species.get(evo.to)?.legendary) problems.push(`${w}: can't evolve into a legendary`);
      if (idx.species.get(evo.to)?.mythic) problems.push(`${w}: can't evolve into a mythic`);
      if (idx.species.get(evo.to)?.recipeOnly) problems.push(`${w}: can't evolve into a recipe-only species`);
      if (evo.to === sp.id) problems.push(`${w}: evolves into itself`);
      checkConditions(evo.conditions, w);
    }
  }
  for (const a of b.areas) {
    const w = `area ${a.id}`;
    ref(idx.unlocks, "unlock", a.unlock, w);
    for (const enc of a.encounters) {
      ref(idx.species, "species", enc.species, w);
      if (idx.species.get(enc.species)?.legendary) problems.push(`${w}: legendary ${enc.species} can't be a wild encounter (use a den)`);
      if (idx.species.get(enc.species)?.mythic) problems.push(`${w}: mythic ${enc.species} can't be a wild encounter (use triple fusion)`);
      if (idx.species.get(enc.species)?.recipeOnly) problems.push(`${w}: recipe-only ${enc.species} can't be a wild encounter`);
      if (enc.levels[0] > enc.levels[1]) problems.push(`${w}: ${enc.species} level range is backwards`);
      if (enc.event && !enc.schedule) problems.push(`${w}: event spawn "${enc.event}" needs a schedule`);
    }
    a.drops.forEach((d) => ref(idx.items, "item", d.item, w));
    a.den.forEach((d) => ref(idx.items, "item", d.item, w));
    a.weather?.forEach((x) => ref(idx.weather, "weather", x.weather, w));
    ref(idx.terrains, "terrain", a.terrain, w);
  }
  for (const it of b.items) {
    const w = `item ${it.id}`;
    if (it.kind === "egg" && !it.egg) problems.push(`${w}: egg items need an egg pool`);
    if (it.kind !== "egg" && it.egg) problems.push(`${w}: only egg items can have an egg pool`);
    if (it.kind === "food" && !it.food) problems.push(`${w}: food items need care effects`);
    if (it.kind === "gear" && !it.gear) problems.push(`${w}: gear items need stats`);
    if (it.kind !== "gear" && it.gear) problems.push(`${w}: only gear items can have gear stats`);
    if (it.kind === "charm" && !it.charm) problems.push(`${w}: charm items need a charm bonus`);
    if (it.kind !== "charm" && it.charm) problems.push(`${w}: only charm items can have a charm bonus`);
    if (it.kind === "relic" && !it.relic) problems.push(`${w}: relic items need relic effects`);
    if (it.kind !== "relic" && it.relic) problems.push(`${w}: only relic items can have relic effects`);
    if (it.kind === "catalyst" && !it.catalyst) problems.push(`${w}: catalyst items need a catalyst element and trait pool`);
    if (it.kind !== "catalyst" && it.catalyst) problems.push(`${w}: only catalyst items can have a catalyst element and trait pool`);
    if (it.catalyst) {
      ref(idx.elements, "element", it.catalyst.element, w);
      it.catalyst.traits.forEach((t) => ref(idx.traits, "trait", t, w));
    }
    if (it.gear?.mythic && (it.gear.sockets || it.gear.set)) problems.push(`${w}: mythic gear has no sockets and no set`);
    ref(idx.gearSets, "gear set", it.gear?.set, w);
    for (const eff of it.relic?.effects ?? []) {
      if (eff.type === "stat-mult") {
        ref(idx.families, "family", eff.family, w);
        ref(idx.elements, "element", eff.element, w);
      }
      if (eff.type === "element-resist") ref(idx.elements, "element", eff.element, w);
    }
    it.egg?.pool.forEach((p) => ref(idx.species, "species", p.species, w));
    if (it.egg?.pool.some((p) => idx.species.get(p.species)?.legendary)) problems.push(`${w}: legendaries don't hatch from eggs`);
    if (it.egg?.pool.some((p) => idx.species.get(p.species)?.mythic)) problems.push(`${w}: mythics don't hatch from eggs`);
    if (it.egg?.pool.some((p) => idx.species.get(p.species)?.recipeOnly)) problems.push(`${w}: recipe-only species don't hatch from eggs`);
    for (const eff of [...(it.gear?.effects ?? []), ...(it.charm?.effects ?? [])]) {
      if (eff.type === "element-resist") ref(idx.elements, "element", eff.element, w);
      if (eff.type === "status-immune") ref(idx.statuses, "status", eff.status, w);
    }
  }
  for (const r of b.crafting) {
    const w = `crafting recipe ${r.id}`;
    ref(idx.items, "item", r.output, w);
    const out = idx.items.get(r.output);
    if (out && !out.gear && !out.charm && !out.relic) problems.push(`${w}: output "${r.output}" isn't gear or a charm (or a relic)`);
    ref(idx.unlocks, "unlock", r.unlock, w);
    for (const m of r.materials) {
      ref(idx.items, "item", m.item, w);
      if (idx.items.get(m.item) && idx.items.get(m.item)!.kind !== "material") problems.push(`${w}: "${m.item}" isn't a material`);
    }
  }
  for (const q of b.quests) {
    const w = `quest ${q.id}`;
    ref(idx.elements, "element", q.element, w);
    ref(idx.families, "family", q.family, w);
    q.reward.items.forEach((i) => ref(idx.items, "item", i.item, w));
    ref(idx.crafting, "crafting recipe", q.reward.recipe, w);
    if (q.reward.recipe && !idx.crafting.get(q.reward.recipe)?.hidden) problems.push(`${w}: reward recipe "${q.reward.recipe}" isn't hidden`);
    if (q.kind === "deliver" && !q.element && !q.family) problems.push(`${w}: deliver quests need an element or family`);
    if (q.kind === "fuse-family" && !q.family) problems.push(`${w}: fuse-family quests need a family`);
    if (q.kind === "fuse-rank" && !q.rank) problems.push(`${w}: fuse-rank quests need a rank`);
    ref(idx.events, "event", q.event, w);
  }
  // Every hidden recipe must be revealable by some quest.
  for (const r of b.crafting) {
    if (r.hidden && !b.quests.some((q) => q.reward.recipe === r.id)) problems.push(`crafting recipe ${r.id}: hidden but no quest reveals it`);
  }
  for (const d of b.expeditions) {
    const w = `expedition ${d.id}`;
    ref(idx.unlocks, "unlock", d.unlock, w);
    d.loot.forEach((l) => ref(idx.items, "item", l.item, w));
  }
  /** Gauntlet fights (tourneys and weekly cups): species, conditions, mutations and mythic gear. */
  const checkFights = (fights: Bundle["tourneys"][number]["fights"], w: string) => {
    for (const f of fights) {
      ref(idx.weather, "weather", f.weather, `${w} / ${f.name}`);
      ref(idx.terrains, "terrain", f.terrain, `${w} / ${f.name}`);
      for (const m of f.team) {
        ref(idx.species, "species", m.species, `${w} / ${f.name}`);
        if (m.mythicGear && !idx.items.get(m.mythicGear)?.gear?.mythic) problems.push(`${w} / ${f.name}: "${m.mythicGear}" isn't mythic gear`);
        if (!m.mutation) continue;
        const cat = idx.items.get(m.mutation.catalyst)?.catalyst;
        if (!cat) problems.push(`${w} / ${f.name}: "${m.mutation.catalyst}" isn't a catalyst`);
        else if (!cat.traits.includes(m.mutation.trait)) problems.push(`${w} / ${f.name}: trait "${m.mutation.trait}" isn't in the ${m.mutation.catalyst} pool`);
      }
    }
  };
  for (const t of b.tourneys) {
    const w = `tourney ${t.id}`;
    ref(idx.unlocks, "unlock", t.requires, w);
    t.grants.forEach((g) => ref(idx.unlocks, "unlock", g, w));
    t.items.forEach((i) => ref(idx.items, "item", i.item, w));
    t.restrict?.families?.forEach((f) => ref(idx.families, "family", f, w));
    t.restrict?.elements?.forEach((e) => ref(idx.elements, "element", e, w));
    checkFights(t.fights, w);
  }
  for (const c of b.cups) {
    const w = `weekly cup ${c.id}`;
    if (!Object.values(c.restrict).some((v) => v !== undefined && v !== false)) problems.push(`${w}: needs at least one rule`);
    ref(idx.families, "family", c.restrict.minFamily?.family, w);
    if (c.prize) {
      ref(idx.species, "species", c.prize.species, w);
      ref(idx.unlocks, "unlock", c.prize.unlock, w);
      if (idx.species.get(c.prize.species) && !idx.species.get(c.prize.species)!.cupPrize) problems.push(`${w}: prize "${c.prize.species}" isn't marked cupPrize`);
      if (b.cups.some((o) => o !== c && o.prize && (o.prize.species === c.prize!.species || o.prize.unlock === c.prize!.unlock))) problems.push(`${w}: each cup prize belongs to one cup`);
    }
    checkFights(c.fights, w);
  }
  // Cup prizes only come from their cup: never wild, hatched, evolved into or made by a recipe.
  for (const sp of b.species.filter((x) => x.cupPrize)) {
    const w = `species ${sp.id}`;
    if (!b.cups.some((c) => c.prize?.species === sp.id)) problems.push(`${w}: cup prize that no cup awards`);
    if (sp.legendary || sp.mythic || sp.event) problems.push(`${w}: a cup prize can't be a legendary, mythic or event species`);
    if (b.areas.some((a) => a.encounters.some((e) => e.species === sp.id))) problems.push(`${w}: cup prizes can't be wild encounters`);
    if (b.items.some((it) => it.egg?.pool.some((p) => p.species === sp.id))) problems.push(`${w}: cup prizes don't hatch from eggs`);
    if (b.species.some((o) => o.evolutions.some((e) => e.to === sp.id))) problems.push(`${w}: nothing evolves into a cup prize`);
    if ([...b.recipes, ...b.specialRecipes, ...b.tripleRecipes].some((r) => r.child === sp.id)) problems.push(`${w}: recipes can't make a cup prize`);
  }
  for (const wx of b.weather) {
    for (const e of [...wx.boost, ...wx.dampen]) ref(idx.elements, "element", e, `weather ${wx.id}`);
    if (wx.boost.some((e) => wx.dampen.includes(e))) problems.push(`weather ${wx.id}: an element can't be both boosted and dampened`);
  }
  if (b.weather.length && !idx.weather.has("clear")) problems.push(`weather: needs a "clear" weather`);
  // Gear sets: every set needs at least two different pieces so its bonus can be worn.
  for (const set of b.gearSets) {
    const pieces = b.items.filter((i) => i.gear?.set === set.id).length;
    if (pieces < 2) problems.push(`gear set ${set.id}: has ${pieces} piece(s); a set bonus needs 2`);
    for (const eff of set.bonus.effects) {
      if (eff.type === "element-resist") ref(idx.elements, "element", eff.element, `gear set ${set.id}`);
      if (eff.type === "status-immune") ref(idx.statuses, "status", eff.status, `gear set ${set.id}`);
    }
  }
  for (const ev of b.events) {
    const w = `event ${ev.id}`;
    for (const sp of ev.spawns) {
      ref(idx.species, "species", sp.species, w);
      const def = idx.species.get(sp.species);
      if (def && def.event !== ev.id) problems.push(`${w}: spawn "${sp.species}" isn't marked as this event's species`);
    }
    ev.shop.forEach((x) => ref(idx.items, "item", x.item, w));
    if (ev.window.type === "dates") {
      for (const [m, d] of [ev.window.from, ev.window.to]) if (d > new Date(2024, m, 0).getDate()) problems.push(`${w}: ${m}/${d} isn't a date`);
    }
  }
  for (const sp of b.species) {
    if (sp.event && !b.events.some((ev) => ev.spawns.some((x) => x.species === sp.id))) problems.push(`species ${sp.id}: event species never spawns in its event`);
  }
  for (const d of b.dens) {
    const w = `den ${d.id}`;
    ref(idx.areas, "area", d.area, w);
    ref(idx.species, "species", d.species, w);
    d.escorts.forEach((e) => {
      ref(idx.species, "species", e.species, w);
      if (idx.species.get(e.species)?.legendary) problems.push(`${w}: escort "${e.species}" can't be a legendary`);
      if (idx.species.get(e.species)?.mythic) problems.push(`${w}: escort "${e.species}" can't be a mythic`);
    });
    if (idx.species.get(d.species) && !idx.species.get(d.species)!.legendary) problems.push(`${w}: boss "${d.species}" isn't a legendary`);
    d.weather?.forEach((x) => ref(idx.weather, "weather", x, w));
    if (!d.days?.length && !d.weather?.length) problems.push(`${w}: needs days or weather`);
    if (b.dens.some((o) => o !== d && o.species === d.species)) problems.push(`${w}: each legendary has one den`);
  }
  for (const sp of b.species) {
    if (sp.legendary && !b.dens.some((d) => d.species === sp.id)) problems.push(`species ${sp.id}: legendary has no den`);
  }
  for (const r of b.recipes) {
    const w = `recipe ${r.id}`;
    ref(idx.species, "species", r.child, w);
    if ([r.child, ...r.parents].some((x) => idx.species.get(x)?.legendary)) problems.push(`${w}: legendaries can't be in recipes`);
    if ([r.child, ...r.parents].some((x) => idx.species.get(x)?.mythic)) problems.push(`${w}: mythics can't be in recipes`);
    for (const p of r.parents) {
      if (p.startsWith("family:")) ref(idx.families, "family", p.slice("family:".length), w);
      else ref(idx.species, "species", p, w);
    }
  }

  // Special recipes: real parents and child, at most one family parent, no same-species pair,
  // and each unordered pair used once.
  const specialPairs = new Set<string>();
  for (const r of b.specialRecipes) {
    const w = `special recipe ${r.id}`;
    ref(idx.species, "species", r.child, w);
    for (const p of r.parents) {
      if (p.startsWith("family:")) ref(idx.families, "family", p.slice("family:".length), w);
      else ref(idx.species, "species", p, w);
    }
    if (r.parents.every((p) => p.startsWith("family:"))) problems.push(`${w}: at least one parent must be a species`);
    if (r.parents[0] === r.parents[1]) problems.push(`${w}: parents must differ`);
    if ([r.child, ...r.parents].some((x) => idx.species.get(x)?.legendary || (x.startsWith("family:") && idx.families.get(x.slice(7))?.legendary))) {
      problems.push(`${w}: legendaries can't be in special recipes`);
    }
    if ([r.child, ...r.parents].some((x) => idx.species.get(x)?.mythic || (x.startsWith("family:") && idx.families.get(x.slice(7))?.mythic))) {
      problems.push(`${w}: mythics can't be in special recipes`);
    }
    const key = chartKey(r.parents[0], r.parents[1]);
    if (specialPairs.has(key)) problems.push(`${w}: duplicate parent pair`);
    specialPairs.add(key);
  }

  // Triple recipes: real parents and child, at most one family parent, no repeated parent, a rank S
  // legendary or rank X mythic child that isn't one of its own parents, no mythic parents, ids
  // that don't clash with special recipes (both live in recipesFound), and each parent set used once.
  const tripleSets = new Set<string>();
  for (const r of b.tripleRecipes) {
    const w = `triple recipe ${r.id}`;
    ref(idx.species, "species", r.child, w);
    const child = idx.species.get(r.child);
    if (child && !child.legendary && !child.mythic) problems.push(`${w}: the child must be a legendary or a mythic`);
    for (const p of r.parents) {
      if (p.startsWith("family:")) {
        ref(idx.families, "family", p.slice(7), w);
        const fam = idx.families.get(p.slice(7));
        if (fam?.mythic || fam?.legendary) problems.push(`${w}: family parents can't be legendary or mythic families`);
      } else {
        ref(idx.species, "species", p, w);
        if (idx.species.get(p)?.mythic) problems.push(`${w}: mythics can't be triple fusion parents`);
        if (p === r.child) problems.push(`${w}: the child can't be one of its own parents`);
        if (idx.species.get(p)?.event) problems.push(`${w}: event species can't be triple fusion parents`);
      }
    }
    if (r.parents.filter((p) => p.startsWith("family:")).length > 1) problems.push(`${w}: at most one family parent`);
    if (new Set(r.parents).size !== 3) problems.push(`${w}: parents must differ`);
    if (idx.specialRecipes.has(r.id)) problems.push(`${w}: id clashes with a special recipe`);
    const key = [...r.parents].sort().join("|");
    if (tripleSets.has(key)) problems.push(`${w}: duplicate parent set`);
    tripleSets.add(key);
  }
  for (const sp of b.species) {
    if (sp.grand) {
      if (b.grandRecipes.filter((r) => r.child === sp.id).length !== 1) problems.push(`species ${sp.id}: a grand monster needs exactly one grand recipe`);
    } else if (sp.mythic && !b.tripleRecipes.some((r) => r.child === sp.id)) problems.push(`species ${sp.id}: mythic has no triple recipe`);
  }

  // Grand recipes: four distinct parents (species or at most one "family:" slot), a grand child that
  // isn't one of its parents, no grand, event or locked-out parents, conditions that name a species
  // parent and real items and events, ids that don't clash with other recipes (all live in
  // recipesFound), and each parent set used once.
  const grandSets = new Set<string>();
  for (const r of b.grandRecipes) {
    const w = `grand recipe ${r.id}`;
    ref(idx.species, "species", r.child, w);
    if (idx.species.get(r.child) && !idx.species.get(r.child)!.grand) problems.push(`${w}: the child must be a grand monster`);
    for (const p of r.parents) {
      if (p.startsWith("family:")) {
        ref(idx.families, "family", p.slice(7), w);
        const fam = idx.families.get(p.slice(7));
        if (fam?.mythic || fam?.legendary) problems.push(`${w}: family parents can't be legendary or mythic families`);
      } else {
        ref(idx.species, "species", p, w);
        const sp = idx.species.get(p);
        if (sp?.grand) problems.push(`${w}: grand monsters can't be grand fusion parents`);
        if (sp?.event) problems.push(`${w}: event species can't be grand fusion parents`);
        if (p === r.child) problems.push(`${w}: the child can't be one of its own parents`);
      }
    }
    if (r.parents.filter((p) => p.startsWith("family:")).length > 1) problems.push(`${w}: at most one family parent`);
    if (new Set(r.parents).size !== 4) problems.push(`${w}: parents must differ`);
    for (const c of r.conditions) {
      if ("parent" in c && c.parent !== undefined && !r.parents.includes(c.parent)) problems.push(`${w}: condition names "${c.parent}", which isn't a species parent`);
      if (c.type === "mutation" && idx.items.get(c.catalyst)?.kind !== "catalyst") problems.push(`${w}: "${c.catalyst}" isn't a catalyst`);
      if (c.type === "holding" && (!idx.items.get(c.item)?.gear || idx.items.get(c.item)!.gear!.mythic)) problems.push(`${w}: "${c.item}" isn't slot gear`);
      if (c.type === "event") ref(idx.events, "event", c.event, w);
    }
    if (idx.specialRecipes.has(r.id) || idx.tripleRecipes.has(r.id)) problems.push(`${w}: id clashes with another recipe`);
    const key = [...r.parents].sort().join("|");
    if (grandSets.has(key)) problems.push(`${w}: duplicate parent set`);
    grandSets.add(key);
  }

  // Fusion chart: every pair of families that have monsters needs exactly one entry. Legendary and
  // mythic families stay off the chart: their monsters never fuse.
  const withSpecies = new Set(b.species.filter((sp) => !idx.families.get(sp.family)?.legendary && !idx.families.get(sp.family)?.mythic).map((sp) => sp.family));
  for (const e of b.fusionChart) {
    const [fa, fb] = e.families;
    const w = `fusion chart ${fa} + ${fb}`;
    ref(idx.families, "family", fa, w);
    ref(idx.families, "family", fb, w);
    ref(idx.families, "family", e.result, w);
    if ([fa, fb, e.result].some((f) => idx.families.get(f)?.legendary)) problems.push(`${w}: legendary families stay off the chart`);
    if ([fa, fb, e.result].some((f) => idx.families.get(f)?.mythic)) problems.push(`${w}: mythic families stay off the chart`);
    if (fa === fb) problems.push(`${w}: same-family fusion doesn't use the chart`);
    if (!withSpecies.has(e.result)) problems.push(`${w}: result family "${e.result}" has no monsters`);
    const key = chartKey(fa, fb);
    if (idx.fusionChart.has(key)) problems.push(`${w}: duplicate pair`);
    idx.fusionChart.set(key, e.result);
  }
  const fams = [...withSpecies].sort();
  for (let i = 0; i < fams.length; i++) {
    for (let j = i + 1; j < fams.length; j++) {
      if (!idx.fusionChart.has(chartKey(fams[i]!, fams[j]!))) problems.push(`fusion chart: missing pair ${fams[i]} + ${fams[j]}`);
    }
  }

  // Bingo: every trait tag maps to a bonus, and every bonus tag is on at least 3 traits so a line is possible.
  for (const bb of b.bingo) {
    if (idx.bingo.has(bb.tag)) problems.push(`bingo: duplicate tag "${bb.tag}"`);
    idx.bingo.set(bb.tag, bb);
    const holders = b.traits.filter((t) => t.tags.includes(bb.tag)).length;
    if (holders < 3) problems.push(`bingo: tag "${bb.tag}" is on ${holders} trait(s); a line needs 3 different traits`);
  }
  for (const t of b.traits) for (const tag of t.tags) if (!idx.bingo.has(tag)) problems.push(`trait ${t.id}: tag "${tag}" has no bingo bonus`);

  if (problems.length) throw new ContentError(problems);
  return idx;
}
