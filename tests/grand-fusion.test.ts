import { content } from "../src/content";
import { runGrandVersus } from "../src/engine/balance";
import { cupEntryProblem } from "../src/engine/cups";
import { RANKS, type SpecialRecipe } from "../src/engine/data/schema";
import { guideTotals } from "../src/engine/fieldguide";
import { candidatesForSpecies, fuse, fusionProblem, speciesAvailable, specialRecipeFor, tripleFusionProblem } from "../src/engine/fusion";
import {
  GRAND_FUSION_UNLOCK,
  GRAND_MIN_LEVEL,
  grandChildPlus,
  grandChildStars,
  grandFuse,
  grandFusionProblem,
  grandPreview,
  grandProgress,
  grandRecipeFor,
} from "../src/engine/grandfusion";
import { marathonFight } from "../src/engine/marathon";
import { mutatedElements } from "../src/engine/mutation";
import { GRAND_RESUMMON_COST, resummonCost, resummonProblem } from "../src/engine/resummon";
import { Rng } from "../src/engine/rng";
import { createMonster, createNewGame, type GameState } from "../src/engine/state";
import { oneFamilyProblem, syncTourneyGrants } from "../src/engine/tourney";
import { encounterPool, isAreaOpen } from "../src/engine/world";
import { lineRoots, portrait } from "../src/ui/art/portrait";
import { FAMILY_BODIES, PROPS } from "../src/ui/art/props";

/** A Monday in mid-January, outside every seasonal event window. */
const T0 = new Date(2027, 0, 11, 15, 0, 0).getTime();
const JULY_4 = new Date(2027, 6, 4, 15, 0, 0).getTime();
const THANKSGIVING = new Date(2027, 10, 25, 15, 0, 0).getTime();
const SNOW_DAY = new Date(2027, 11, 20, 15, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
const ALL = content.bundle.unlocks.map((u) => u.id);
const PRE_GRAND = ALL.filter((u) => u !== GRAND_FUSION_UNLOCK);
const sp = (id: string) => content.species.get(id)!;
const rank = (id: string) => RANKS.indexOf(sp(id).rank);
const CHAIN = content.bundle.specialRecipes.filter((r) => r.chain);
const RECIPE_ONLY = content.bundle.species.filter((s) => s.recipeOnly);
const GRANDS = content.bundle.species.filter((s) => s.grand);
const grandRecipe = (id: string) => content.grandRecipes.get(id)!;

function game(unlocks: Iterable<string> = ALL, specs: [string, number][] = [], at = T0): GameState {
  const s = createNewGame(content, "grand", at);
  s.unlocks = [...unlocks];
  const rng = Rng.fromSeed("grand-extra");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, at));
  for (const m of s.roster) if (!s.discovered.includes(m.species)) s.discovered.push(m.species);
  return s;
}

/** A game holding the four parents of a grand recipe (a family slot gets that family's first rank B), all level 60. */
function grandGame(recipeId: string, opts: { unlocks?: string[]; at?: number; level?: number; order?: number[] } = {}) {
  const r = grandRecipe(recipeId);
  const ids = r.parents.map((p) => (p.startsWith("family:") ? content.bundle.species.find((x) => x.family === p.slice(7) && x.rank === "B")!.id : p));
  const order = opts.order ?? [0, 1, 2, 3];
  const s = game(opts.unlocks ?? ALL, order.map((i) => [ids[i]!, opts.level ?? 60] as [string, number]), opts.at ?? T0);
  return { s, uids: s.roster.slice(1).map((m) => m.uid), r };
}
const bySpecies = (s: GameState, id: string) => s.roster.find((m) => m.species === id)!;

/** Meets every non-event condition of a recipe on the parents in `s`. */
function meetConditions(s: GameState, recipeId: string) {
  for (const c of grandRecipe(recipeId).conditions) {
    if (c.type === "plus") bySpecies(s, c.parent).plus = c.min;
    if (c.type === "mutation") {
      const cat = content.items.get(c.catalyst)!.catalyst!;
      bySpecies(s, c.parent).mutation = { catalyst: c.catalyst, elements: mutatedElements(sp(c.parent).elements, cat.element), trait: cat.traits[0]! };
    }
    if (c.type === "holding") bySpecies(s, c.parent).gear = [{ id: `g-${c.item}`, item: c.item, level: 0, charms: [] }, null];
    if (c.type === "stars") {
      if (c.parent) bySpecies(s, c.parent).stars = c.min;
      else for (const m of s.roster.slice(1)) m.stars = Math.ceil(c.min / 4);
    }
  }
}

describe("recipe chains", () => {
  const chains = new Map<string, SpecialRecipe[]>();
  for (const r of CHAIN) chains.set(r.chain!, [...(chains.get(r.chain!) ?? []), r]);

  it("adds about 30 chain recipes in chains of depth 2-4, each step's child a parent of the next", () => {
    expect(CHAIN.length).toBeGreaterThanOrEqual(28);
    expect(CHAIN.length).toBeLessThanOrEqual(36);
    for (const [chain, steps] of chains) {
      expect(steps.length, chain).toBeGreaterThanOrEqual(2);
      expect(steps.length, chain).toBeLessThanOrEqual(4);
      for (let i = 1; i < steps.length; i++) expect(steps[i]!.parents, `${chain} step ${i + 1}`).toContain(steps[i - 1]!.child);
    }
    // The newest families all feed a chain.
    const parentFamilies = new Set(CHAIN.flatMap((r) => r.parents.map((p) => sp(p).family)));
    for (const fam of ["ballpark", "car-show", "honky-tonk", "friday-night", "golden-age", "mission-control", "grudge-match", "laundromat", "school-days", "kitchen-drawer", "mall-arcade", "yard-sale", "main-street"]) {
      expect(parentFamilies.has(fam), fam).toBe(true);
    }
  });

  it("forces a child that outranks both parents, in either order", () => {
    for (const r of CHAIN) {
      const [a, b] = r.parents.map(sp);
      for (const p of r.parents) expect(rank(r.child), r.id).toBeGreaterThan(rank(p));
      expect(candidatesForSpecies(content, a!, b!, ALL).map((c) => c.id), r.id).toEqual([r.child]);
      expect(candidatesForSpecies(content, b!, a!, ALL).map((c) => c.id), r.id).toEqual([r.child]);
    }
  });

  it("only hits once special recipes and both parents' own unlocks are owned", () => {
    const r = content.specialRecipes.get("foul-territory")!;
    expect(specialRecipeFor(content, sp("snagglove"), sp("trashbandit"), ALL.filter((u) => u !== "special-recipes"))).toBeUndefined();
    expect(specialRecipeFor(content, sp("snagglove"), sp("trashbandit"), ALL.filter((u) => u !== "family-ballpark"))).toBeUndefined();
    expect(specialRecipeFor(content, sp("snagglove"), sp("trashbandit"), ALL)!.id).toBe(r.id);
    // Every step waits for each parent's family unlock.
    for (const step of CHAIN) {
      for (const p of step.parents) {
        const key = content.families.get(sp(p).family)!.unlock;
        if (!key) continue;
        expect(specialRecipeFor(content, sp(step.parents[0]), sp(step.parents[1]), ALL.filter((u) => u !== key)), `${step.id} without ${key}`).toBeUndefined();
      }
    }
  });

  it("is secret until fused, then written down", () => {
    const s = game(ALL, [["snagglove", 20], ["trashbandit", 20]]);
    const [a, b] = s.roster.slice(1);
    const out = fuse(s, content, a!.uid, b!.uid, "dumpster-duke", T0);
    expect(out.recipe).toBe("foul-territory");
    expect(out.state.recipesFound).toContain("foul-territory");
  });
});

describe("recipe-only species", () => {
  it("adds up to ten, rank B or A, each made by a chain recipe and drawn with its family's kit", () => {
    expect(RECIPE_ONLY.length).toBeGreaterThanOrEqual(1);
    expect(RECIPE_ONLY.length).toBeLessThanOrEqual(10);
    for (const s of RECIPE_ONLY) {
      expect(["B", "A"]).toContain(s.rank);
      expect(CHAIN.some((r) => r.child === s.id), s.id).toBe(true);
      expect(PROPS[s.family]?.length, s.id).toBeGreaterThanOrEqual(2);
    }
  });

  it("never spawn, hatch, evolve in or come from the chart", () => {
    const ids = new Set(RECIPE_ONLY.map((s) => s.id));
    const s = game(ALL);
    for (const a of content.bundle.areas) {
      if (!isAreaOpen(s, content, a.id)) continue;
      for (let h = 0; h < 7 * 24; h += 6) for (const e of encounterPool(s, content, a.id, T0 + h * HOUR)) expect(ids.has(e.species), a.id).toBe(false);
    }
    expect(content.bundle.items.some((it) => it.egg?.pool.some((p) => ids.has(p.species)))).toBe(false);
    expect(content.bundle.species.some((x) => x.evolutions.some((e) => ids.has(e.to)))).toBe(false);
    for (const x of RECIPE_ONLY) expect(speciesAvailable(x, ALL)).toBe(false);
    // Two rank B Road Trip parents rank up through the chart, never into Blue Plate.
    expect(candidatesForSpecies(content, sp("roadside-rex"), sp("fiberglass-fella"), ALL).some((c) => c.recipeOnly)).toBe(false);
  });

  it("can be re-summoned once owned, like anything else", () => {
    const s = game(ALL);
    s.gold = 1_000_000;
    expect(resummonProblem(s, content, "kustomizer")).toMatch(/owned before/);
    s.discovered.push("kustomizer");
    expect(resummonProblem(s, content, "kustomizer")).toBeNull();
  });
});

describe("Grand Fusion unlock", () => {
  it("is granted by the Liberty League final alongside post-game", () => {
    expect(content.tourneys.get("liberty-3")!.grants).toEqual(["post-game", "grand-fusion"]);
    expect(content.families.get("grand-americana")).toMatchObject({ unlock: GRAND_FUSION_UNLOCK, mythic: true, grand: true });
  });

  it("reaches a save that already cleared the final through the grant sync", () => {
    const s = game(PRE_GRAND);
    s.clearedTourneys.push("liberty-3");
    const synced = syncTourneyGrants(s, content, T0);
    expect(synced.unlocks).toContain(GRAND_FUSION_UNLOCK);
    expect(syncTourneyGrants(synced, content, T0)).toBe(synced);
  });

  it("is inert before the unlock", () => {
    const { s, uids } = grandGame("one-giant-leap", { unlocks: PRE_GRAND });
    meetConditions(s, "one-giant-leap");
    expect(grandFusionProblem(s, content, uids, T0)).toMatch(/Grand Fusion unlocks/);
    expect(() => grandFuse(s, content, uids, T0)).toThrow(/Grand Fusion unlocks/);
    // Nothing else makes a Grand monster.
    for (const g of GRANDS) {
      expect(speciesAvailable(g, ALL)).toBe(false);
      expect(resummonProblem(s, content, g.id)).toMatch(/grand fusion/);
    }
  });
});

describe("Grand Fusion recipes", () => {
  it("has eight recipes for eight rank X Grand monsters, two or more needing chain children and one a legendary or mythic", () => {
    expect(content.bundle.grandRecipes).toHaveLength(8);
    expect(GRANDS).toHaveLength(8);
    for (const g of GRANDS) {
      expect(g).toMatchObject({ rank: "X", family: "grand-americana", mythic: true });
      expect(content.bundle.grandRecipes.filter((r) => r.child === g.id)).toHaveLength(1);
    }
    const chainChildren = new Set(CHAIN.map((r) => r.child));
    expect(content.bundle.grandRecipes.filter((r) => r.parents.some((p) => chainChildren.has(p))).length).toBeGreaterThanOrEqual(2);
    expect(content.bundle.grandRecipes.some((r) => r.parents.some((p) => content.species.get(p)?.legendary || content.species.get(p)?.mythic))).toBe(true);
    for (const r of content.bundle.grandRecipes) expect(r.parents.filter((p) => p.startsWith("family:")).length).toBeLessThanOrEqual(1);
  });

  it("is order-independent", () => {
    for (const r of content.bundle.grandRecipes) {
      const four = r.parents.map((p) => (p.startsWith("family:") ? content.bundle.species.find((x) => x.family === p.slice(7) && x.rank === "B")! : sp(p)));
      expect(grandRecipeFor(content, four)!.id).toBe(r.id);
      expect(grandRecipeFor(content, [...four].reverse())!.id).toBe(r.id);
      expect(grandRecipeFor(content, [four[2]!, four[0]!, four[3]!, four[1]!])!.id).toBe(r.id);
    }
    const a = grandGame("mother-road", { order: [3, 1, 0, 2] });
    meetConditions(a.s, "mother-road");
    expect(grandFuse(a.s, content, a.uids, T0).child.species).toBe("mother-road-monarch");
  });

  it("fills the family slot with any monster of that family", () => {
    const { s, uids } = grandGame("hall-of-fame-induction");
    meetConditions(s, "hall-of-fame-induction");
    expect(grandFusionProblem(s, content, uids, T0)).toBeNull();
    expect(grandFuse(s, content, uids, T0).child.species).toBe("hall-of-famer");
  });

  it("is secret until made, then counts toward the Field Guide", () => {
    const { s, uids, r } = grandGame("silver-screen");
    meetConditions(s, "silver-screen");
    expect(grandPreview(s, content, uids, T0)).toMatchObject({ recipe: { id: r.id }, found: false });
    expect(grandProgress(s, content).find((p) => p.recipe.id === r.id)!.found).toBe(false);
    const before = guideTotals(s, content);
    const out = grandFuse(s, content, uids, T0);
    expect(out.firstTime).toBe(true);
    expect(out.state.recipesFound).toContain(r.id);
    expect(out.state.discovered).toContain(r.child);
    expect(guideTotals(out.state, content).recipesFound).toBe(before.recipesFound + 1);
    expect(grandProgress(out.state, content).find((p) => p.recipe.id === r.id)!.found).toBe(true);
    // Once made, the Grand monster can be re-summoned (at the Grand price).
    out.state.gold = 1_000_000;
    expect(resummonCost(content, r.child)).toBe(GRAND_RESUMMON_COST);
    expect(resummonProblem(out.state, content, r.child)).toBeNull();
  });
});

describe("Grand Fusion conditions", () => {
  it("event: only during its seasonal event, by the game clock", () => {
    for (const [id, at] of [["grand-slam", JULY_4], ["turkey-bowl", THANKSGIVING]] as const) {
      const off = grandGame(id);
      expect(grandFusionProblem(off.s, content, off.uids, T0)).toMatch(/only works during/);
      expect(grandPreview(off.s, content, off.uids, T0)!.conditions[0]).toMatchObject({ met: false });
      const on = grandGame(id, { at });
      expect(grandFusionProblem(on.s, content, on.uids, at)).toBeNull();
      expect(grandFuse(on.s, content, on.uids, at).child.species).toBe(grandRecipe(id).child);
    }
  });

  it("plus: the named parent needs the plus level", () => {
    const { s, uids } = grandGame("silver-screen");
    expect(grandFusionProblem(s, content, uids, T0)).toBe("Premierion must be +10 or higher.");
    bySpecies(s, "premierion").plus = 9;
    expect(grandFusionProblem(s, content, uids, T0)).toMatch(/\+10/);
    bySpecies(s, "premierion").plus = 10;
    expect(grandFusionProblem(s, content, uids, T0)).toBeNull();
  });

  it("mutation: the named parent must carry that catalyst's mutation", () => {
    const { s, uids } = grandGame("one-giant-leap");
    expect(grandFusionProblem(s, content, uids, T0)).toBe("Perseidragon must be mutated with a Meteorite Shard.");
    const glow = content.items.get("glow-stick-goo")!.catalyst!;
    bySpecies(s, "perseidragon").mutation = { catalyst: "glow-stick-goo", elements: mutatedElements(sp("perseidragon").elements, glow.element), trait: glow.traits[0]! };
    expect(grandFusionProblem(s, content, uids, T0)).toMatch(/Meteorite Shard/);
    meetConditions(s, "one-giant-leap");
    expect(grandFusionProblem(s, content, uids, T0)).toBeNull();
  });

  it("holding: the named parent must wear that gear, in either slot", () => {
    const { s, uids } = grandGame("mother-road");
    expect(grandFusionProblem(s, content, uids, T0)).toBe("Kustomizer must be holding Fuzzy Dice.");
    bySpecies(s, "cloverleaf").gear = [{ id: "gx", item: "fuzzy-dice", level: 0, charms: [] }, null];
    expect(grandFusionProblem(s, content, uids, T0)).toMatch(/Kustomizer must be holding/);
    bySpecies(s, "kustomizer").gear = [null, { id: "gy", item: "fuzzy-dice", level: 0, charms: [] }];
    expect(grandFusionProblem(s, content, uids, T0)).toBeNull();
    // The dice go back to the bag with the rest of the parents' gear.
    const out = grandFuse(s, content, uids, T0);
    expect(out.state.gearBag.filter((g) => g.item === "fuzzy-dice")).toHaveLength(2);
  });

  it("stars: a named parent's stars, or all four parents' stars together", () => {
    const named = grandGame("hometown-parade");
    expect(grandFusionProblem(named.s, content, named.uids, T0)).toBe("Jubileon needs 3 stars or more.");
    bySpecies(named.s, "mainspring").stars = 5;
    expect(grandFusionProblem(named.s, content, named.uids, T0)).toMatch(/Jubileon needs 3/);
    bySpecies(named.s, "jubileon").stars = 3;
    expect(grandFusionProblem(named.s, content, named.uids, T0)).toBeNull();
    const total = grandGame("hall-of-fame-induction");
    for (const m of total.s.roster.slice(1)) m.stars = 2;
    expect(grandFusionProblem(total.s, content, total.uids, T0)).toBe("The four parents need 10 stars between them (they have 8).");
    total.s.roster[1]!.stars = 4;
    expect(grandFusionProblem(total.s, content, total.uids, T0)).toBeNull();
  });

  it("stars: ascended stars count, as the game shows them", () => {
    const total = grandGame("hall-of-fame-induction");
    for (const m of total.s.roster.slice(1)) m.stars = 0;
    total.s.roster[1]!.stars = 5;
    total.s.roster[1]!.ascended = 4;
    expect(grandFusionProblem(total.s, content, total.uids, T0)).toBe("The four parents need 10 stars between them (they have 9).");
    total.s.roster[1]!.ascended = 5;
    expect(grandFusionProblem(total.s, content, total.uids, T0)).toBeNull();
  });

  it("checks every condition of a recipe with two (event and plus)", () => {
    const { s, uids } = grandGame("barn-dance", { at: SNOW_DAY });
    expect(grandFusionProblem(s, content, uids, SNOW_DAY)).toBe("Jukebox Haint must be +5 or higher.");
    bySpecies(s, "jukebox-haint").plus = 5;
    expect(grandFusionProblem(s, content, uids, SNOW_DAY)).toBeNull();
    expect(grandFusionProblem(s, content, uids, T0)).toMatch(/only works during Snow Day/);
    expect(grandPreview(s, content, uids, SNOW_DAY)!.conditions.map((c) => c.met)).toEqual([true, true]);
  });
});

describe("Grand Fusion refusals", () => {
  it("refuses away monsters (party or expedition), duplicates, locked, young, Grand parents and non-recipes", () => {
    const { s, uids } = grandGame("mother-road");
    meetConditions(s, "mother-road");
    expect(grandFusionProblem(s, content, uids, T0)).toBeNull();
    expect(grandFusionProblem(s, content, [uids[0]!, uids[0]!, uids[1]!, uids[2]!], T0)).toMatch(/four different/);
    expect(grandFusionProblem(s, content, uids.slice(0, 3), T0)).toMatch(/Pick four/);
    expect(grandFusionProblem(s, content, [...uids.slice(0, 3), "nope"], T0)).toMatch(/Unknown/);

    const party = structuredClone(s);
    party.parties.push({ id: "p9", area: "backyard", members: [uids[1]!], nextAt: T0 + HOUR, battles: 0, wins: 0 });
    expect(grandFusionProblem(party, content, uids, T0)).toMatch(/Recall/);
    const trip = structuredClone(s);
    trip.expeditions.active.push({ id: "x", destination: "ufo-museum", members: [uids[2]!], startedAt: T0, endsAt: T0 + HOUR } as never);
    expect(grandFusionProblem(trip, content, uids, T0)).toMatch(/Recall/);
    expect(() => grandFuse(trip, content, uids, T0)).toThrow(/Recall/);

    const locked = structuredClone(s);
    locked.roster[1]!.locked = true;
    expect(grandFusionProblem(locked, content, uids, T0)).toMatch(/Locked/);
    const young = grandGame("mother-road", { level: GRAND_MIN_LEVEL - 1 });
    meetConditions(young.s, "mother-road");
    expect(grandFusionProblem(young.s, content, young.uids, T0)).toMatch(/level 50/);
    const none = game(ALL, [["fizzlet", 60], ["capsule", 60], ["gnomelet", 60], ["wishpuff", 60]]);
    expect(grandFusionProblem(none, content, none.roster.slice(1).map((m) => m.uid), T0)).toMatch(/don't make anything/);
  });

  it("never fuses a Grand monster again, in any kind of fusion", () => {
    const s = game(ALL, [["hall-of-famer", 60], ["grand-torque", 60], ["kustomizer", 60], ["cloverleaf", 60], ["roadside-rex", 60]]);
    const [g, ...rest] = s.roster.slice(1);
    expect(grandFusionProblem(s, content, [g!.uid, rest[0]!.uid, rest[1]!.uid, rest[2]!.uid], T0)).toMatch(/Grand monsters can't be fused again/);
    expect(fusionProblem(s, content, g!, rest[0]!)).toMatch(/Mythics can't be fused/);
    expect(tripleFusionProblem(s, content, [g!.uid, rest[0]!.uid, rest[1]!.uid])).toMatch(/Mythics can't be fused/);
  });
});

describe("Grand Fusion inheritance", () => {
  it("passes floor(average stars / 2), floor(average plus) + 2, the best two potentials and traits from all four", () => {
    const { s, uids } = grandGame("hometown-parade");
    const four = s.roster.slice(1);
    [5, 4, 3, 1].forEach((n, i) => (four[i]!.stars = n));
    [10, 20, 31, 3].forEach((n, i) => (four[i]!.plus = n));
    const marks = ["carbonated", "night-owl", "street-smart", "home-team"];
    four.forEach((m, i) => (m.traits = m.traits.map((t, j) => (j === m.traits.length - 1 ? marks[i]! : t))));
    for (const m of four) m.potentials = { hp: 10, mp: 10, atk: 10, def: 10, wis: 10, agi: 10 };
    four[0]!.potentials.atk = 31;
    four[1]!.potentials.atk = 28;
    expect(grandChildStars(four)).toBe(1);
    expect(grandChildPlus(four)).toBe(18);
    expect(grandChildPlus([{ plus: 99 }, { plus: 99 }, { plus: 99 }, { plus: 99 }])).toBe(99);
    const out = grandFuse(s, content, uids, T0);
    expect(out.child.stars).toBe(1);
    expect(out.child.plus).toBe(18);
    expect(out.child.origin).toBe("fused");
    expect(out.child.level).toBe(1);
    expect(out.child.potentials.atk).toBeGreaterThanOrEqual(30);
    expect(out.child.potentials.hp).toBeLessThanOrEqual(13);
    // All four are used up; the child takes their place.
    expect(out.state.roster).toHaveLength(2);
    for (const uid of uids) expect(out.state.roster.some((m) => m.uid === uid)).toBe(false);
    // The 4x4 grid allows six inherited traits; every one comes from the parents' pool.
    const innate = new Set(sp(out.child.species).innateTraits);
    const pool = new Set(four.flatMap((m) => m.traits).filter((t): t is string => !!t));
    const inherited = out.child.traits.filter((t): t is string => !!t && !innate.has(t));
    expect(out.child.traits).toHaveLength(16);
    expect(inherited.length).toBeGreaterThan(0);
    expect(inherited.length).toBeLessThanOrEqual(6);
    for (const t of inherited) expect(pool.has(t)).toBe(true);
  });

  it("keeps a 3x3 grid's limit of four inherited traits before the 4x4 grid", () => {
    const { s, uids } = grandGame("hometown-parade", { unlocks: ALL.filter((u) => u !== "trait-grid-4x4") });
    meetConditions(s, "hometown-parade");
    for (const m of s.roster) m.traits = m.traits.slice(0, 9);
    const out = grandFuse(s, content, uids, T0);
    const innate = new Set(sp(out.child.species).innateTraits);
    expect(out.child.traits).toHaveLength(9);
    expect(out.child.traits.filter((t) => t && !innate.has(t)).length).toBeLessThanOrEqual(4);
  });
});

describe("Grand Fusion discovery", () => {
  it("shows a hint per recipe and names the parents once two of the four are owned", () => {
    const r = grandRecipe("mother-road");
    const one = game(ALL, [["grand-torque", 60]]);
    const p1 = grandProgress(one, content).find((p) => p.recipe.id === r.id)!;
    expect(p1).toMatchObject({ owned: 1, found: false, revealed: [] });
    expect(r.hint.length).toBeGreaterThan(20);
    const two = game(ALL, [["grand-torque", 60], ["roadside-rex", 60]]);
    expect(grandProgress(two, content).find((p) => p.recipe.id === r.id)).toMatchObject({ owned: 2, revealed: ["Grand Torque", "Roadside Rex"] });
    // Two of the same species fill one slot, not two.
    const dupes = game(ALL, [["grand-torque", 60], ["grand-torque", 60]]);
    expect(grandProgress(dupes, content).find((p) => p.recipe.id === r.id)).toMatchObject({ owned: 1, revealed: [] });
  });
});

describe("Grand monsters elsewhere", () => {
  it("stay out of Marathon opponent pools", () => {
    const grand = new Set(GRANDS.map((g) => g.id));
    for (let day = 0; day < 20; day++) for (let i = 60; i < 200; i += 7) for (const m of marathonFight(content, 4000 + day, i).fight.team) expect(grand.has(m.species)).toBe(false);
  });

  it("can't enter one-family cups or tourneys", () => {
    const cup = content.bundle.cups.find((c) => c.restrict.oneFamily)!;
    expect(cupEntryProblem(content, cup, { species: "hall-of-famer", origin: "fused" })).toMatch(/Grand Americana/);
    expect(cupEntryProblem(content, cup, { species: "saucerwing", origin: "fused" })).toBeNull();
    const rocket = content.bundle.tourneys.find((t) => t.restrict?.oneFamily)!;
    expect(oneFamilyProblem(content, rocket, ["hall-of-famer", "giant-leap"])).toMatch(/Grand Americana/);
  });

});

describe("Grand balance", { timeout: 60_000 }, () => {
  it("beats the rank X mythics 50-70% on average, with no Grand monster above 70%", () => {
    const r = runGrandVersus(content, { level: 99, games: 800 });
    const avg = r.bySpecies.reduce((n, x) => n + x.winRate, 0) / r.bySpecies.length;
    expect(r.bySpecies).toHaveLength(8);
    expect(avg).toBeGreaterThan(0.5);
    expect(avg).toBeLessThan(0.7);
    expect(r.bySpecies.filter((x) => x.winRate > 0.7).map((x) => `${x.species} ${(x.winRate * 100).toFixed(0)}%`)).toEqual([]);
  });
});

describe("portraits for the new species", () => {
  const roots = lineRoots(content.bundle.species);
  it("draw every recipe-only and Grand species with its family's kit, never the fallback", () => {
    for (const s of [...RECIPE_ONLY, ...GRANDS]) {
      expect(PROPS[s.family]?.length, s.id).toBeGreaterThanOrEqual(4);
      expect(FAMILY_BODIES[s.family]?.length, s.id).toBeGreaterThanOrEqual(1);
      const p = portrait(s, { line: roots.get(s.id) });
      expect(p.alt).not.toMatch(/ monster in /);
      expect(p.svg).not.toMatch(/NaN|undefined/);
    }
  });

  it("gives Grand monsters their own look: the stars-and-stripes ring", () => {
    for (const g of GRANDS) expect(portrait(g, { line: roots.get(g.id) }).alt).toMatch(/stars and stripes/);
    expect(portrait(sp("saucerwing")).alt).not.toMatch(/stars and stripes/);
  });
});
