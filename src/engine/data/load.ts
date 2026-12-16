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
  unlocks: Map<string, Bundle["unlocks"][number]>;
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
    unlocks: indexById("unlock", b.unlocks, problems),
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
  for (const f of b.families) ref(idx.unlocks, "unlock", f.unlock, `family ${f.id}`);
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
    for (const evo of sp.evolutions) {
      ref(idx.species, "species", evo.to, w);
      if (evo.to === sp.id) problems.push(`${w}: evolves into itself`);
      checkConditions(evo.conditions, w);
    }
  }
  for (const a of b.areas) {
    const w = `area ${a.id}`;
    ref(idx.unlocks, "unlock", a.unlock, w);
    for (const enc of a.encounters) {
      ref(idx.species, "species", enc.species, w);
      if (enc.levels[0] > enc.levels[1]) problems.push(`${w}: ${enc.species} level range is backwards`);
    }
    a.drops.forEach((d) => ref(idx.items, "item", d.item, w));
    a.den.forEach((d) => ref(idx.items, "item", d.item, w));
  }
  for (const it of b.items) {
    const w = `item ${it.id}`;
    if (it.kind === "egg" && !it.egg) problems.push(`${w}: egg items need an egg pool`);
    if (it.kind !== "egg" && it.egg) problems.push(`${w}: only egg items can have an egg pool`);
    if (it.kind === "food" && !it.food) problems.push(`${w}: food items need care effects`);
    if (it.kind === "gear" && !it.gear) problems.push(`${w}: gear items need stats`);
    it.egg?.pool.forEach((p) => ref(idx.species, "species", p.species, w));
  }
  for (const t of b.tourneys) {
    const w = `tourney ${t.id}`;
    ref(idx.unlocks, "unlock", t.requires, w);
    t.grants.forEach((g) => ref(idx.unlocks, "unlock", g, w));
    t.fights.forEach((f) => f.team.forEach((m) => ref(idx.species, "species", m.species, `${w} / ${f.name}`)));
    t.items.forEach((i) => ref(idx.items, "item", i.item, w));
    t.restrict?.families?.forEach((f) => ref(idx.families, "family", f, w));
  }
  for (const r of b.recipes) {
    const w = `recipe ${r.id}`;
    ref(idx.species, "species", r.child, w);
    for (const p of r.parents) {
      if (p.startsWith("family:")) ref(idx.families, "family", p.slice("family:".length), w);
      else ref(idx.species, "species", p, w);
    }
  }

  if (problems.length) throw new ContentError(problems);
  return idx;
}
