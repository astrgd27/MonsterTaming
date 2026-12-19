import { content } from "../src/content";
import { MYTHIC_REFLECT, MYTHIC_TURN_HEAL, runBattle } from "../src/engine/battle/sim";
import type { BattleEvent, MemberInput } from "../src/engine/battle/types";
import { craftGear, craftProblem } from "../src/engine/crafting";
import { tryEvolve } from "../src/engine/evolution";
import { guideTotals } from "../src/engine/fieldguide";
import {
  TRIPLE_MIN_LEVEL,
  candidatesForSpecies,
  fuse,
  fusionProblem,
  tripleChildStars,
  tripleFuse,
  tripleFusionProblem,
  triplePreview,
  tripleRecipeFor,
} from "../src/engine/fusion";
import { equipGear, equipMythicGear, mythicTeamProblem, newGear } from "../src/engine/gear";
import { ownedMember } from "../src/engine/member";
import { catalystProblem, mutatedElements } from "../src/engine/mutation";
import { resummonProblem } from "../src/engine/resummon";
import { Rng } from "../src/engine/rng";
import { deserialize } from "../src/engine/save/codec";
import { CURRENT_SAVE_VERSION } from "../src/engine/save/migrations";
import { SEASON_RESET_MAX_LEAGUE, closeSeason } from "../src/engine/seasons";
import { createMonster, createNewGame, type GameState } from "../src/engine/state";
import { MUTATION_STAT_BONUS, computeStats } from "../src/engine/stats";
import { median, medianRun, pacingRuns } from "./pacing-median";
import { runTourney, teamProblem } from "../src/engine/tourney";
import { advance, isAreaOpen } from "../src/engine/world";
import v9Fixture from "./fixtures/save-v9.json";

/** A Monday in mid-January, outside every event window. */
const T0 = new Date(2027, 0, 11, 15, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
const L8 = [
  "area-corner-store", "scout-party-2", "fusion-same-family", "gear-slot-1", "area-fairgrounds", "family-hometown", "raising-care", "eggs", "ranch-buildings",
  "league-3", "fusion-cross-family", "area-rest-stop", "trait-grid", "area-rotation", "league-4", "skill-inheritance", "area-porch-pier",
  "gear-crafting", "side-quests", "league-5", "plus-levels", "area-old-mine", "gear-enhancement", "expeditions", "league-6",
  "special-recipes", "expeditions-far", "area-subway", "field-guide-resummon", "area-rooftops", "gear-slot-2", "league-7",
  "weather-affinities", "gear-sets", "area-storm-cellar", "trait-grid-4x4", "relics", "league-8", "star-ranks", "area-video-store",
  "legendary-dens", "seasons",
];
const L9 = [...L8, "league-9"];
const M1 = [...L9, "mutation-fusion", "area-rocket-motel"];
const M2 = [...M1, "triple-fusion"];
const M3 = [...M2, "mythic-gear", "league-10"];

function game(unlocks: string[] = L9, specs: [string, number][] = []): GameState {
  const s = createNewGame(content, "league9", T0);
  s.unlocks = [...unlocks];
  const rng = Rng.fromSeed("extra9");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, T0));
  for (const m of s.roster) if (!s.discovered.includes(m.species)) s.discovered.push(m.species);
  return s;
}
const sp = (id: string) => content.species.get(id)!;
const t = (id: string) => content.tourneys.get(id)!;
const NEW = content.bundle.species.filter((s) => s.family === "stargazing" || s.family === "science-fair");
const MYTHICS = content.bundle.species.filter((s) => s.mythic && s.family === "space-age-mythics");
const CATALYSTS = content.bundle.items.filter((i) => i.catalyst);
const MYTHIC_GEAR = content.bundle.items.filter((i) => i.gear?.mythic);
/** Six maxed mythics: clears every Space Coast tier. */
const STRONG: [string, number][] = MYTHICS.map((m) => [m.id, 99]);
function strongGame(unlocks: string[]) {
  const s = game(unlocks, STRONG);
  for (const m of s.roster.slice(1)) {
    m.plus = 99;
    m.stars = 5;
  }
  return s;
}
const team = (s: GameState) => s.roster.slice(1).map((m) => m.uid);

describe("League 9 content", () => {
  it("adds two space-age families of 17-18 species, F through A, with evolutions and terrain", () => {
    for (const fam of ["stargazing", "science-fair"]) {
      const list = NEW.filter((s) => s.family === fam);
      expect(list.length).toBeGreaterThanOrEqual(17);
      expect(list.length).toBeLessThanOrEqual(18);
      expect(new Set(list.map((s) => s.rank))).toEqual(new Set(["F", "E", "D", "C", "B", "A"]));
      expect(list.filter((s) => s.evolutions.length >= 1).length).toBeGreaterThanOrEqual(2);
      expect(list.every((s) => s.terrain)).toBe(true);
      expect(content.bundle.fusionChart.some((r) => r.result === fam)).toBe(true);
    }
  });

  it("adds six rank X mythics, off the fusion chart, each with exactly one triple recipe", () => {
    expect(MYTHICS).toHaveLength(6);
    for (const m of MYTHICS) {
      expect(m.rank).toBe("X");
      expect(m.family).toBe("space-age-mythics");
      expect(m.evolutions).toEqual([]);
      expect(content.bundle.tripleRecipes.filter((r) => r.child === m.id)).toHaveLength(1);
      const base = Object.values(m.baseStats).reduce((a, b) => a + b, 0);
      expect(base).toBeGreaterThanOrEqual(335);
      expect(base).toBeLessThanOrEqual(365);
    }
    expect(content.bundle.fusionChart.some((r) => r.result === "space-age-mythics" || r.families.includes("space-age-mythics"))).toBe(false);
    // Two triple recipes make rank S legendaries; the rest make the mythics.
    expect(content.bundle.tripleRecipes.filter((r) => sp(r.child).legendary)).toHaveLength(2);
    // League 10 adds one more (the Jubilee mythic); see league10.test.ts.
    expect(content.bundle.tripleRecipes.filter((r) => sp(r.child).family !== "jubilee-mythics")).toHaveLength(8);
  });

  it("brings the game to at least 280 species", () => {
    expect(content.bundle.species.length).toBeGreaterThanOrEqual(280);
  });

  it("has the Space Coast Grand Prix: three tiers of seven fights at level 99, teams of six, star tiers and mutated opponents", () => {
    const stars = { 1: [2, 3], 2: [3, 4], 3: [4, 5] } as const;
    for (const tier of [1, 2, 3] as const) {
      const x = t(`space-coast-${tier}`);
      expect(x).toMatchObject({ league: 9, tier, teamSize: 6, track: "main" });
      expect(x.fights).toHaveLength(7);
      expect(x.rules.join(" ")).toMatch(/No healing/);
      for (const f of x.fights) for (const m of f.team) {
        expect(m.level).toBe(99);
        expect(m.stars).toBeGreaterThanOrEqual(stars[tier][0]);
        expect(m.stars).toBeLessThanOrEqual(stars[tier][1]);
      }
      expect(x.fights.flatMap((f) => f.team).filter((m) => m.mutation).length).toBeGreaterThanOrEqual(3);
    }
    expect(content.bundle.unlocks.some((u) => /coming soon/i.test(u.description))).toBe(false);
    expect(content.unlocks.get("league-9")!.description).not.toMatch(/coming soon/i);
  });

  it("adds two League 9 areas with weather and weekly events", () => {
    for (const id of ["launch-beach", "rocket-motel"]) {
      const a = content.areas.get(id)!;
      expect(a.weather?.length ?? 0).toBeGreaterThan(1);
      expect(a.encounters.some((e) => e.event && e.schedule?.days)).toBe(true);
    }
  });
});

describe("Space Coast Grand Prix tier grants", () => {
  it("is locked before League 9 and each tier grants its unlocks on a first clear", () => {
    const before = strongGame(L8);
    expect(() => runTourney(before, content, "space-coast-1", team(before), T0)).toThrow(/locked/);
    expect(isAreaOpen(before, content, "launch-beach")).toBe(false);
    let s = strongGame(L9);
    expect(isAreaOpen(s, content, "launch-beach")).toBe(true);
    expect(isAreaOpen(s, content, "rocket-motel")).toBe(false);
    const r1 = runTourney(s, content, "space-coast-1", team(s), T0);
    expect(r1.run.won).toBe(true);
    expect(r1.run.granted).toEqual(["mutation-fusion", "area-rocket-motel", "family-mission-control"]);
    s = r1.state;
    expect(isAreaOpen(s, content, "rocket-motel")).toBe(true);
    const r2 = runTourney(s, content, "space-coast-2", team(s), T0);
    expect(r2.run.granted).toEqual(["triple-fusion"]);
    const r3 = runTourney(r2.state, content, "space-coast-3", team(s), T0);
    expect(r3.run.granted).toEqual(["mythic-gear", "league-10"]);
    expect(r3.state.unlocks).toEqual(expect.arrayContaining(M3));
  });

  it("takes a team of six", () => {
    const s = strongGame(L9);
    s.roster.push(createMonster(s, content, "nebulynx", 99, Rng.fromSeed("7th"), T0));
    expect(teamProblem(s, content, t("space-coast-1"), team(s))).toMatch(/allows 6 monsters/);
    expect(teamProblem(s, content, t("space-coast-1"), team(s).slice(0, 6))).toBeNull();
  });

  it("passes opponent mutations into battle: elements, +10% stats and the trait", () => {
    const fight = t("space-coast-1").fights.find((f) => f.team.some((m) => m.mutation))!;
    const mut = fight.team.find((m) => m.mutation)!;
    const hp = (mutation?: { elements: string[]; trait: string }) =>
      runBattle(content, { seed: 1, teams: [{ name: "A", members: [{ species: "fizzlet", level: 5 }] }, { name: "B", members: [{ species: mut.species, level: 99, traits: [], mutation }] }] }).teams[1][0]!.maxHp;
    const el = mutatedElements(sp(mut.species).elements, content.items.get(mut.mutation!.catalyst)!.catalyst!.element);
    expect(hp({ elements: el, trait: "cosmic-tan" }) / hp()).toBeCloseTo(1 + MUTATION_STAT_BONUS, 2);
  });
});

describe("mutation fusion", () => {
  const pair = (unlocks = M1) => {
    const s = game(unlocks, [["glowstarlet", 30], ["porchmoth", 30]]);
    for (const c of CATALYSTS) s.inventory[c.id] = 2;
    const [a, b] = [s.roster[1]!, s.roster[2]!];
    const child = candidatesForSpecies(content, sp(a.species), sp(b.species), s.unlocks)[0]!;
    return { s, a: a.uid, b: b.uid, child: child.id };
  };

  it("is inert before Mutation Fusion", () => {
    const { s, a, b, child } = pair(L9);
    expect(catalystProblem(s, content, "meteorite-shard")).toMatch(/Mutation fusion unlocks/);
    expect(() => fuse(s, content, a, b, child, T0, undefined, "meteorite-shard")).toThrow(/Mutation fusion unlocks/);
    const plain = fuse(s, content, a, b, child, T0);
    expect(plain.child.mutation).toBeNull();
  });

  it("consumes the catalyst and applies the element rule, +10% stats and one trait from the pool", () => {
    for (const cat of CATALYSTS) {
      const { s, a, b, child } = pair();
      const out = fuse(s, content, a, b, child, T0, undefined, cat.id);
      expect(out.state.inventory[cat.id]).toBe(1);
      const m = out.child.mutation!;
      expect(m.catalyst).toBe(cat.id);
      expect(cat.catalyst!.traits).toContain(m.trait);
      expect(m.elements).toEqual(mutatedElements(sp(child).elements, cat.catalyst!.element));
      expect(m.elements).toContain(cat.catalyst!.element);
      const plain = computeStats(sp(child), { ...out.child, level: 99, mutation: null });
      const mutated = computeStats(sp(child), { ...out.child, level: 99 });
      for (const k of ["hp", "atk", "def", "wis", "agi"] as const) expect(mutated[k] / plain[k]).toBeCloseTo(1.1, 1);
      const member = ownedMember(out.state, content, out.child);
      expect(member.mutation).toEqual({ elements: m.elements, trait: m.trait });
    }
  });

  it("follows the element rule: joins as a second element, replaces the second, or changes nothing", () => {
    expect(mutatedElements(["glow"], "dirt")).toEqual(["glow", "dirt"]);
    expect(mutatedElements(["glow", "spook"], "dirt")).toEqual(["glow", "dirt"]);
    expect(mutatedElements(["glow", "dirt"], "dirt")).toEqual(["glow", "dirt"]);
    expect(mutatedElements(["dirt"], "dirt")).toEqual(["dirt"]);
  });

  it("refuses a catalyst you don't hold and never stacks mutations", () => {
    const { s, a, b, child } = pair();
    s.inventory["fizz-crystal"] = 0;
    expect(() => fuse(s, content, a, b, child, T0, undefined, "fizz-crystal")).toThrow(/don't have/);
    expect(catalystProblem(s, content, "moon-rock")).toMatch(/isn't a catalyst/);
    // A mutated parent passes nothing mutated on.
    const first = fuse(s, content, a, b, child, T0, undefined, "meteorite-shard");
    const s2 = first.state;
    s2.roster.push(createMonster(s2, content, "chairling", 30, Rng.fromSeed("x"), T0));
    const mutant = first.child;
    mutant.level = 30;
    s2.roster.find((m) => m.uid === mutant.uid)!.level = 30;
    const other = s2.roster[s2.roster.length - 1]!;
    const kid = candidatesForSpecies(content, sp(mutant.species), sp(other.species), s2.unlocks)[0]!;
    expect(fuse(s2, content, mutant.uid, other.uid, kid.id, T0).child.mutation).toBeNull();
    const again = fuse(s2, content, mutant.uid, other.uid, kid.id, T0, undefined, "glow-stick-goo").child.mutation!;
    expect(again.catalyst).toBe("glow-stick-goo");
  });
});

describe("mutation review fixes", () => {
  it("re-derives a mutation's elements when the monster evolves", () => {
    const s = game(M1, [["fizzlet", 20]]);
    const m = s.roster.at(-1)!;
    m.mutation = { catalyst: "static-balloon", elements: mutatedElements(sp("fizzlet").elements, "spark"), trait: content.items.get("static-balloon")!.catalyst!.traits[0]! };
    m.care.mood = 90;
    const evo = tryEvolve(s, content, m, T0);
    expect(evo?.to).toBe("root-bear");
    expect(m.mutation.elements).toEqual(mutatedElements(sp("root-bear").elements, "spark"));
  });
});

describe("triple fusion", () => {
  const recipe = content.bundle.tripleRecipes.find((r) => r.id === "keeper-of-the-coast")!;
  const trio = (unlocks = M2, level = 60) => {
    const s = game(unlocks, recipe.parents.map((p) => [p, level] as [string, number]));
    return { s, uids: s.roster.slice(1).map((m) => m.uid) };
  };

  it("is inert before Triple Fusion", () => {
    const { s, uids } = trio(M1);
    expect(tripleFusionProblem(s, content, uids)).toMatch(/Triple fusion unlocks/);
    expect(() => tripleFuse(s, content, uids, T0)).toThrow(/Triple fusion unlocks/);
  });

  it("is order-independent and secret until made", () => {
    const { s, uids } = trio();
    expect(triplePreview(s, content, uids)).toEqual({ recipe, found: false });
    const reversed = [...uids].reverse();
    expect(triplePreview(s, content, reversed)!.recipe.id).toBe(recipe.id);
    const before = guideTotals(s, content).recipesFound;
    const out = tripleFuse(s, content, reversed, T0);
    expect(out.child.species).toBe(recipe.child);
    expect(out.firstTime).toBe(true);
    expect(out.state.roster).toHaveLength(2);
    expect(out.state.recipesFound).toContain(recipe.id);
    expect(guideTotals(out.state, content).recipesFound).toBe(before + 1);
    expect(recipe.hint.length).toBeGreaterThan(10);
  });

  it("allows family slots and legendary inputs, and refuses mythic inputs", () => {
    const viaFamily = content.bundle.tripleRecipes.find((r) => r.id === "jackalope-sighting")!;
    const fam = viaFamily.parents.find((p) => p.startsWith("family:"))!.slice(7);
    const member = content.bundle.species.find((x) => x.family === fam && x.rank === "D")!;
    expect(tripleRecipeFor(content, [sp("tripodactyl"), member, sp("wishfox")])!.id).toBe(viaFamily.id);
    const withLegend = content.bundle.tripleRecipes.find((r) => r.id === "planetarium-night")!;
    const s = game(M2, withLegend.parents.map((p) => [p, 60] as [string, number]));
    const uids = s.roster.slice(1).map((m) => m.uid);
    expect(tripleFusionProblem(s, content, uids)).toBeNull();
    expect(tripleFuse(s, content, uids, T0).child.species).toBe("orrerion");
    const m = game(M2, [["saucerwing", 60], ["nebulynx", 60], ["solarsaur", 60]]);
    expect(tripleFusionProblem(m, content, m.roster.slice(1).map((x) => x.uid))).toMatch(/Mythics can't be fused/);
    expect(fusionProblem(m, content, m.roster[1]!, m.roster[2]!)).toMatch(/Mythic/);
  });

  it("passes floor(average stars / 2), plus and the parents' traits to the child", () => {
    const { s, uids } = trio();
    const [a, b, c] = s.roster.slice(1);
    a!.stars = 5;
    b!.stars = 4;
    c!.stars = 3;
    a!.plus = 10;
    b!.plus = 20;
    c!.plus = 31;
    a!.traits[0] = "carbonated";
    expect(tripleChildStars([{ stars: 5 }, { stars: 4 }, { stars: 3 }])).toBe(2);
    expect(tripleChildStars([{ stars: 5 }, { stars: 5 }, { stars: 5 }])).toBe(2);
    expect(tripleChildStars([{ stars: 1 }, { stars: 1 }, { stars: 2 }])).toBe(0);
    const out = tripleFuse(s, content, uids, T0);
    expect(out.child.stars).toBe(2);
    expect(out.child.plus).toBe(21);
    expect(out.child.origin).toBe("fused");
    expect(out.child.traits).toContain("carbonated");
  });

  it("refuses monsters away on expeditions, duplicates, low levels and non-recipes", () => {
    const { s, uids } = trio();
    expect(tripleFusionProblem(s, content, [uids[0]!, uids[0]!, uids[1]!])).toMatch(/three different/);
    s.expeditions.active.push({ id: "x", destination: "ufo-museum", members: [uids[0]!], startedAt: T0, endsAt: T0 + HOUR } as never);
    expect(tripleFusionProblem(s, content, uids)).toMatch(/Recall/);
    const low = trio(M2, TRIPLE_MIN_LEVEL - 1);
    expect(tripleFusionProblem(low.s, content, low.uids)).toMatch(/level 50/);
    const none = game(M2, [["glowstarlet", 60], ["porchmoth", 60], ["chairling", 60]]);
    expect(tripleFusionProblem(none, content, none.roster.slice(1).map((m) => m.uid))).toMatch(/don't make anything/);
  });

  it("keeps undiscovered mythics out of re-summon", () => {
    const s = game(M3);
    s.gold = 10_000_000;
    expect(resummonProblem(s, content, "saucerwing")).toMatch(/triple fusion/);
  });
});

describe("mythic gear", () => {
  const battle = (a: MemberInput[], b: MemberInput[], seed: number | string = 7) => runBattle(content, { seed, teams: [{ name: "A", members: a }, { name: "B", members: b }] });
  const of = (log: BattleEvent[], type: BattleEvent["t"]) => log.filter((e) => e.t === type);

  it("is inert before Mythic Gear and fits only the mythic slot", () => {
    const s = game(M2, [["nebulynx", 99]]);
    const g = newGear(s, "bubble-helmet");
    s.gearBag.push(g);
    const uid = s.roster[1]!.uid;
    expect(() => equipMythicGear(s, content, uid, g.id)).toThrow(/mythic gear slot opens/);
    s.roster[1]!.mythicGear = g;
    expect(ownedMember(s, content, s.roster[1]!).mythicGear).toBeUndefined();
    s.roster[1]!.mythicGear = null;
    s.unlocks = M3;
    expect(() => equipGear(s, content, uid, g.id, 0)).toThrow(/mythic/i);
    const out = equipMythicGear(s, content, uid, g.id);
    expect(out.roster[1]!.mythicGear!.item).toBe("bubble-helmet");
    expect(ownedMember(out, content, out.roster[1]!).mythicGear).toBe("bubble-helmet");
    expect(MYTHIC_GEAR).toHaveLength(6);
  });

  it("is crafted at the Workshop from League 9 materials and Gold Stars", () => {
    const s = game(L9);
    s.gold = 1_000_000;
    for (const id of ["gold-star", "glow-star-sticker", "tri-fold-scrap", "moon-rock"]) s.inventory[id] = 100;
    s.buildings.workshop = 2;
    expect(craftProblem(s, content, "bubble-helmet")).toMatch(/Unknown recipe/);
    s.unlocks = M3;
    const out = craftGear(s, content, "bubble-helmet", T0);
    expect(out.gearBag.some((g) => g.item === "bubble-helmet")).toBe(true);
    expect(out.inventory["gold-star"]).toBe(70);
  });

  it("first strike: acts first in round 1", () => {
    const slow: MemberInput = { species: "loungeasaurus", level: 99, skills: ["tackle"] };
    const fast: MemberInput = { species: "streakit", level: 99, skills: ["tackle"] };
    const firstActor = (r: ReturnType<typeof battle>) => (of(r.log, "action")[0] as { actor: string }).actor;
    expect(firstActor(battle([slow], [fast]))).toBe("1-0");
    expect(firstActor(battle([{ ...slow, mythicGear: "countdown-clock" }], [fast]))).toBe("0-0");
  });

  it("endure: survives one lethal hit per fight at 1 HP", () => {
    const weak: MemberInput = { species: "glowstarlet", level: 10, mythicGear: "bubble-helmet" };
    const r = battle([weak], [{ species: "perseidragon", level: 99 }]);
    const endures = of(r.log, "endure");
    expect(endures).toHaveLength(1);
    const i = r.log.indexOf(endures[0]!);
    expect(r.log.slice(0, i).reverse().find((e) => e.t === "damage")).toMatchObject({ target: "0-0", hp: 1 });
    expect(r.winner).toBe(1);
    expect(of(battle([{ ...weak, mythicGear: undefined }], [{ species: "perseidragon", level: 99 }]).log, "endure")).toHaveLength(0);
  });

  it("no spread: all-enemy skills hit at full power", () => {
    const foes: MemberInput[] = [{ species: "loungeasaurus", level: 99 }, { species: "loungeasaurus", level: 99 }];
    const caster: MemberInput = { species: "streakit", level: 99, skills: ["whiteout"] };
    const first = (r: ReturnType<typeof battle>) => (of(r.log, "damage")[0] as { amount: number }).amount;
    const plain = first(battle([caster], foes));
    const full = first(battle([{ ...caster, mythicGear: "rooftop-antenna" }], foes));
    expect(full / plain).toBeGreaterThan(1.25);
    expect(full / plain).toBeLessThan(1.42);
  });

  it("turn heal: heals 5% of max HP after each of its own turns", () => {
    const r = battle([{ species: "loungeasaurus", level: 99, skills: ["tackle"], mythicGear: "freeze-dried-pouch" }], [{ species: "perseidragon", level: 80 }]);
    const maxHp = r.teams[0][0]!.maxHp;
    const heals = of(r.log, "regen").filter((e) => (e as { target: string }).target === "0-0") as { amount: number }[];
    expect(heals.length).toBeGreaterThan(0);
    for (const h of heals) expect(h.amount).toBeLessThanOrEqual(Math.round(maxHp * MYTHIC_TURN_HEAL));
    expect(heals.some((h) => h.amount === Math.round(maxHp * MYTHIC_TURN_HEAL))).toBe(true);
  });

  it("reflect: sends 15% of each hit back", () => {
    const r = battle([{ species: "loungeasaurus", level: 99, skills: ["tackle"], mythicGear: "gold-foil-visor" }], [{ species: "perseidragon", level: 99 }]);
    const dmg = of(r.log, "damage") as { target: string; amount: number }[];
    const i = dmg.findIndex((d) => d.target === "0-0");
    expect(dmg[i + 1]).toMatchObject({ target: "1-0", amount: Math.max(1, Math.round(dmg[i]!.amount * MYTHIC_REFLECT)) });
  });

  it("status immune: harmful statuses never land", () => {
    const lull: MemberInput = { species: "lunamoth", level: 99, skills: ["lullaby-hum"] };
    const target: MemberInput = { species: "loungeasaurus", level: 99, skills: ["tackle"] };
    const plain = battle([target], [lull]);
    expect(of(plain.log, "status").some((e) => (e as { target: string }).target === "0-0")).toBe(true);
    const guarded = battle([{ ...target, mythicGear: "space-blanket" }], [lull]);
    expect(of(guarded.log, "status").some((e) => (e as { target: string }).target === "0-0")).toBe(false);
    // The AI knows the blanket blocks it, so it doesn't waste turns on the debuff.
    expect(of(guarded.log, "status-blocked")).toHaveLength(0);
  });

  it("is deterministic for a seed", () => {
    const a: MemberInput[] = MYTHIC_GEAR.map((g, i) => ({ species: MYTHICS[i]!.id, level: 99, mythicGear: g.id }));
    const b: MemberInput[] = MYTHICS.map((m) => ({ species: m.id, level: 99 }));
    expect(battle(a, b, "det")).toEqual(battle(a, b, "det"));
  });

  it("allows one copy of each piece per team in tourneys", () => {
    const s = strongGame(M3);
    for (const m of s.roster.slice(1, 3)) {
      const g = newGear(s, "bubble-helmet");
      m.mythicGear = g;
    }
    expect(mythicTeamProblem(s, content, team(s))).toMatch(/Only one Bubble Helmet/);
    expect(teamProblem(s, content, t("space-coast-1"), team(s))).toMatch(/Only one/);
    expect(() => runTourney(s, content, "space-coast-1", team(s), T0)).toThrow(/Only one/);
    s.roster[2]!.mythicGear = newGear(s, "space-blanket");
    expect(mythicTeamProblem(s, content, team(s))).toBeNull();
  });
});

describe("Seasons and the side cup", () => {
  it("Seasons never reset League 9 clears", () => {
    expect(SEASON_RESET_MAX_LEAGUE).toBe(8);
    let s = strongGame(M3);
    s.clearedTourneys = ["hollywood-3", "space-coast-1", "space-coast-2", "space-coast-3"];
    s = closeSeason(s, content, T0).state;
    expect(s.clearedTourneys).toEqual(["space-coast-1", "space-coast-2", "space-coast-3"]);
    expect(s.season.pastClears).toEqual(["hollywood-3"]);
    expect(s.unlocks).toEqual(expect.arrayContaining(M3));
  });

  it("Model Rocket Club Cup takes one family only", () => {
    const cup = t("model-rocket-club");
    expect(cup.restrict?.oneFamily).toBe(true);
    const mixed = game(L9, [["rocketkit", 60], ["lemonvolt", 60], ["trifoldo", 60], ["fireballer", 60]]);
    expect(teamProblem(mixed, content, cup, mixed.roster.slice(1).map((m) => m.uid))).toMatch(/family/i);
    const same = game(L9, [["rocketkit", 60], ["lemonvolt", 60], ["trifoldo", 60], ["magnetmouse", 60]]);
    expect(teamProblem(same, content, cup, same.roster.slice(1).map((m) => m.uid))).toBeNull();
  });
});

describe("save version 10", () => {
  it("migrates a version 9 save: empty mythic slots, no mutations, and it plays on", () => {
    const v9 = v9Fixture as unknown as GameState;
    expect(v9.version).toBe(9);
    const out = deserialize(JSON.stringify(v9));
    expect(out.version).toBe(CURRENT_SAVE_VERSION);
    expect(CURRENT_SAVE_VERSION).toBeGreaterThanOrEqual(10);
    expect(out.roster.every((m) => m.mythicGear === null && m.mutation === null)).toBe(true);
    expect(out.roster.map((m) => m.stars)).toEqual(v9.roster.map((m) => m.stars));
    expect(out.roster.map((m) => m.gear)).toEqual(v9.roster.map((m) => m.gear));
    expect(out.clearedTourneys).toEqual(v9.clearedTourneys);
    expect(out.unlocks).toContain("league-9");
    expect(isAreaOpen(out, content, "launch-beach")).toBe(true);
    const next = advance(out, content, out.lastSeenAt + 30 * HOUR).state;
    expect(next.parties[0]!.battles).toBeGreaterThan(10);
    const fresh = createNewGame(content, "v10", T0);
    expect(fresh.version).toBe(CURRENT_SAVE_VERSION);
    expect(fresh.roster[0]).toMatchObject({ mythicGear: null, mutation: null });
    expect(deserialize(JSON.stringify(fresh))).toEqual(fresh);
  });
});

describe("League 9 pacing", () => {
  // Bot time for League 9 depends a lot on the team the bot built in League 8 (see README), so this
  // reads the median of three fixed seeds (see pacing-median.ts). `npm run pacing -- 11 18000` gives the spread.
  // Phase 7a: design target median about 135 hours (the 11-seed median now runs a little ahead of it).
  it("clears the Space Coast Grand Prix in order with a team of six, roughly 120 hours in (bot time, median of 3 seeds)", () => {
    const runs = pacingRuns(content, "space-coast-3");
    for (const { clearedAt: at } of runs) {
      expect(at["space-coast-1"]).toBeGreaterThan(at["hollywood-3"]!);
      expect(at["space-coast-2"]).toBeGreaterThan(at["space-coast-1"]!);
      expect(at["space-coast-3"]).toBeGreaterThan(at["space-coast-2"]!);
    }
    expect(median(runs.map((r) => r.clearedAt["space-coast-3"]! - r.clearedAt["hollywood-3"]!))).toBeGreaterThanOrEqual(240);
    const t = median(runs.map((r) => r.clearedAt["space-coast-3"]));
    expect(t).toBeGreaterThanOrEqual(5000);
    expect(t).toBeLessThanOrEqual(10000);
    const r = medianRun(runs, "space-coast-3");
    expect(r.finalState.unlocks).toEqual(expect.arrayContaining(M3));
    // A full team of six at the level cap, some of them starred (fresh level 99 tames from the
    // newest areas fill out the team now, so not all six carry three stars).
    // Roster counts read the median over the three runs, like the clear times.
    expect(median(runs.map((x) => x.finalState.roster.filter((m) => m.level === 99).length))).toBeGreaterThanOrEqual(6);
    expect(median(runs.map((x) => x.finalState.roster.filter((m) => m.level === 99 && m.stars >= 3).length))).toBeGreaterThanOrEqual(3);
  }, 400_000);
});
