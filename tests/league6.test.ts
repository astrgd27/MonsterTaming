import { content, rawContent } from "../src/content";
import { loadContent } from "../src/engine/data/load";
import { runBattle } from "../src/engine/battle/sim";
import { expeditionProblem, monsterPower, startExpedition } from "../src/engine/expeditions";
import { candidatesForSpecies, fuse, fusionCandidates, fusionFinder, specialRecipeFor, specialRecipePreview } from "../src/engine/fusion";
import { equipGear, equipGearItem, enhanceGear, findGear, gainItem, gearStats, openGearSlots, socketCharm, stowGear, wornGearStats } from "../src/engine/gear";
import { ownedMember } from "../src/engine/member";
import { Rng } from "../src/engine/rng";
import { RESUMMON_COST, resummon, resummonCost, resummonProblem } from "../src/engine/resummon";
import { deserialize } from "../src/engine/save/codec";
import { CURRENT_SAVE_VERSION } from "../src/engine/save/migrations";
import { median, medianRun, pacingRuns } from "./pacing-median";
import { createMonster, createNewGame, equippedGear, type GameState } from "../src/engine/state";
import { entryProblem, runTourney } from "../src/engine/tourney";
import { advance, encounterPool, isAreaOpen, releaseMonster } from "../src/engine/world";
import { rosterLimit } from "../src/engine/buildings";
import v6Fixture from "./fixtures/save-v6.json";

/** A Monday, 3pm local time. */
const T0 = new Date(2027, 0, 4, 15, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
const L5 = [
  "area-corner-store", "scout-party-2", "fusion-same-family", "gear-slot-1", "area-fairgrounds", "raising-care", "eggs", "ranch-buildings",
  "league-3", "fusion-cross-family", "area-rest-stop", "trait-grid", "area-rotation", "league-4", "skill-inheritance", "area-porch-pier",
  "gear-crafting", "side-quests", "league-5", "plus-levels", "area-old-mine", "gear-enhancement", "expeditions",
];
const L6 = [...L5, "league-6"];
const T1 = [...L6, "special-recipes", "expeditions-far", "area-subway"];
const T2 = [...T1, "field-guide-resummon", "area-rooftops"];
const ALL = [...T2, "gear-slot-2", "league-7"];

function game(unlocks: string[] = L6, specs: [string, number][] = []): GameState {
  const s = createNewGame(content, "league6", T0);
  s.unlocks = [...unlocks];
  const rng = Rng.fromSeed("extra6");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, T0));
  for (const m of s.roster) if (!s.discovered.includes(m.species)) s.discovered.push(m.species);
  return s;
}
const sp = (id: string) => content.species.get(id)!;
const CITY = content.bundle.species.filter((s) => s.family === "subway" || s.family === "bodega");
const t = (id: string) => content.tourneys.get(id)!;

describe("League 6 content", () => {
  it("adds two city families of 16-18 species each, F through A, with evolutions, for about 150 species in all", () => {
    for (const fam of ["subway", "bodega"]) {
      const list = CITY.filter((s) => s.family === fam);
      expect(list.length).toBeGreaterThanOrEqual(16);
      expect(list.length).toBeLessThanOrEqual(18);
      expect(new Set(list.map((s) => s.rank))).toEqual(new Set(["F", "E", "D", "C", "B", "A"]));
      expect(list.filter((s) => s.evolutions.length >= 2).length).toBeGreaterThanOrEqual(2);
      expect(new Set(list.map((s) => s.tone))).toEqual(new Set(["cute", "cool", "funny"]));
      expect(content.families.get(fam)!.unlock).toBe("league-6");
    }
    expect(content.species.size).toBeGreaterThanOrEqual(145);
  });

  it("keeps the rank stat budgets", () => {
    const base = { F: 90, E: 105, D: 140, C: 180, B: 225, A: 275 } as const;
    const growth = { F: 12, E: 13, D: 15, C: 17, B: 19, A: 21 } as const;
    for (const s of CITY) {
      const r = s.rank as keyof typeof base;
      expect(Math.abs(Object.values(s.baseStats).reduce((a, v) => a + v, 0) - base[r]), s.id).toBeLessThanOrEqual(11);
      expect(Math.abs(Object.values(s.growth).reduce((a, v) => a + v, 0) - growth[r]), s.id).toBeLessThanOrEqual(2);
    }
  });

  it("has the Big Apple Invitational: three tiers, teams of five, five fights each, and the spec'd grants", () => {
    expect(t("big-apple-1")).toMatchObject({ league: 6, tier: 1, track: "main", requires: "league-6", teamSize: 5, grants: ["special-recipes", "expeditions-far", "area-subway"] });
    expect(t("big-apple-2")).toMatchObject({ league: 6, tier: 2, track: "main", requires: "area-subway", teamSize: 5, grants: ["field-guide-resummon", "area-rooftops"] });
    expect(t("big-apple-3")).toMatchObject({ league: 6, tier: 3, track: "main", requires: "area-rooftops", teamSize: 5, grants: ["gear-slot-2", "league-7"] });
    for (const id of ["big-apple-1", "big-apple-2", "big-apple-3"]) {
      expect(t(id).fights).toHaveLength(5);
      expect(t(id).rules).toContain("No healing between fights");
    }
    expect(t("gold-rush-3").grants).toContain("league-6");
    expect(content.unlocks.get("league-6")!.description).not.toMatch(/coming soon/i);
    // League 7 became real in Phase 5b and League 8 in Phase 6a; the placeholder moved on to League 9.
    // League 10 is the last league: nothing is left "coming soon".
    expect(content.bundle.unlocks.some((u) => /coming soon/i.test(u.description))).toBe(false);
  });

  it("has the Subway Series side cup for Subway or Spark monsters", () => {
    const cup = t("subway-series");
    expect(cup).toMatchObject({ track: "side", league: 6, requires: "league-6", restrict: { families: ["subway"], elements: ["spark"], match: "any" } });
    expect(entryProblem(content, cup, "turnstoat")).toBeNull();
    expect(entryProblem(content, cup, "jumper-cable")).toBeNull();
    expect(entryProblem(content, cup, "fizzlet")).toMatch(/Subway or Spark/);
  });

  it("opens two city areas on the tiers, featuring the new families with weekly events", () => {
    expect(content.areas.get("subway-platform")).toMatchObject({ unlock: "area-subway" });
    expect(content.areas.get("rooftops")).toMatchObject({ unlock: "area-rooftops" });
    for (const id of ["subway-platform", "rooftops"]) {
      const a = content.areas.get(id)!;
      expect(a.encounters.filter((e) => CITY.some((c) => c.id === e.species)).length).toBeGreaterThan(a.encounters.length * 0.8);
      expect(a.encounters.filter((e) => e.event && e.schedule?.days).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("validates special recipes: real parents, no duplicate pairs", () => {
    expect(content.bundle.specialRecipes.length).toBeGreaterThanOrEqual(10);
    const bad = structuredClone(rawContent);
    const first = bad.specialRecipes[0]!;
    bad.specialRecipes.push({ ...first, id: "copy", parents: [first.parents[1]!, first.parents[0]!] });
    expect(() => loadContent(bad)).toThrow(/duplicate parent pair/);
  });
});

describe("before League 6 (inert layers)", () => {
  it("keeps the tourneys, areas and city monsters out of reach", () => {
    const s = game(L5, [["weedwhacken", 80]]);
    expect(() => runTourney(s, content, "big-apple-1", [s.roster[1]!.uid], T0)).toThrow(/locked/);
    expect(isAreaOpen(s, content, "subway-platform")).toBe(false);
    expect(isAreaOpen(game(L6), content, "subway-platform")).toBe(false);
    expect(isAreaOpen(game(T1), content, "subway-platform")).toBe(true);
    expect(isAreaOpen(game(T1), content, "rooftops")).toBe(false);
    const pool = encounterPool(s, content, "old-mine-shaft", T0).map((e) => e.species);
    expect(pool.some((id) => CITY.some((c) => c.id === id))).toBe(false);
  });
});

describe("Big Apple tier grants", () => {
  it("each tier grants its unlocks on a first clear", () => {
    let s = game(L6, [["concourse-colossus", 99], ["bodega-sphinx", 99], ["grand-torque", 99], ["mother-lode", 99], ["blizzardon", 99]]);
    for (const m of s.roster) m.plus = 40;
    const team = s.roster.slice(1).map((m) => m.uid);
    const r1 = runTourney(s, content, "big-apple-1", team, T0);
    expect(r1.run.won).toBe(true);
    expect(r1.run.granted).toEqual(["special-recipes", "expeditions-far", "area-subway"]);
    s = r1.state;
    expect(() => runTourney(game(L6), content, "big-apple-2", [s.roster[0]!.uid], T0)).toThrow(/locked/);
    const r2 = runTourney(s, content, "big-apple-2", team, T0);
    expect(r2.run.granted).toEqual(["field-guide-resummon", "area-rooftops"]);
    const r3 = runTourney(r2.state, content, "big-apple-3", team, T0);
    expect(r3.run.granted).toEqual(["gear-slot-2", "league-7"]);
    expect(r3.state.unlocks).toEqual(expect.arrayContaining(ALL));
  });

  it("opens the far expedition destinations after the qualifier", () => {
    const far = content.bundle.expeditions.filter((d) => d.unlock === "expeditions-far");
    expect(far.map((d) => d.id)).toEqual(["bowling-alley", "roller-rink"]);
    const before = game(L6, [["weedwhacken", 80]]);
    expect(expeditionProblem(before, content, "bowling-alley", [before.roster[1]!.uid], 2)).toMatch(/Far Expeditions/);
    const after = game(T1, [["weedwhacken", 80]]);
    for (const d of far) expect(expeditionProblem(after, content, d.id, [after.roster[1]!.uid], 2)).toBeNull();
    const out = startExpedition(after, content, "roller-rink", [after.roster[1]!.uid], 8, T0);
    expect(out.expeditions.active[0]!.destination).toBe("roller-rink");
  });
});

describe("special recipes", () => {
  const pair: [string, number][] = [["jumper-cable", 30], ["turnstallion", 30]];

  it("override the chart only once special-recipes is owned", () => {
    const before = game(L6, pair);
    const [, a, b] = before.roster;
    const chart = fusionCandidates(content, a!, b!, before.unlocks).map((c) => c.id);
    expect(chart).not.toEqual(["railgon"]);
    expect(specialRecipeFor(content, sp("jumper-cable"), sp("turnstallion"), before.unlocks)).toBeUndefined();
    expect(specialRecipePreview(before, content, a!, b!)).toBeNull();
    const after = game(T1, pair);
    expect(fusionCandidates(content, after.roster[1]!, after.roster[2]!, after.unlocks).map((c) => c.id)).toEqual(["railgon"]);
    expect(() => fuse(after, content, after.roster[1]!.uid, after.roster[2]!.uid, chart.find((c) => c !== "railgon")!, T0)).toThrow(/isn't possible/);
  });

  it("work in either order, and species pairs beat family pairs", () => {
    const u = T1;
    expect(candidatesForSpecies(content, sp("turnstallion"), sp("jumper-cable"), u).map((c) => c.id)).toEqual(["railgon"]);
    expect(candidatesForSpecies(content, sp("jumper-cable"), sp("turnstallion"), u).map((c) => c.id)).toEqual(["railgon"]);
    // A family parent: Vendroid plus any Junk Drawer monster, either way round.
    // It puts its child first but keeps the normal chart choices, so rank-ups stay possible.
    const ids = (x: string, y: string) => candidatesForSpecies(content, sp(x), sp(y), u).map((c) => c.id);
    const plain = (x: string, y: string) => candidatesForSpecies(content, sp(x), sp(y), []).map((c) => c.id);
    expect(ids("vendroid", "twisttie")[0]).toBe("newsstander");
    expect(ids("drawerlord", "vendroid")[0]).toBe("newsstander");
    expect(ids("vendroid", "mother-lode").slice(1)).toEqual(plain("vendroid", "mother-lode").filter((c) => c !== "newsstander"));
    expect(ids("vendroid", "mother-lode").length).toBeGreaterThan(1);
    // The old always-on recipe and duplicate fusion are untouched.
    expect(candidatesForSpecies(content, sp("fizzlet"), sp("batt-ree"), u).map((c) => c.id)).toEqual(["vendroid"]);
    expect(specialRecipeFor(content, sp("vendroid"), sp("vendroid"), u)).toBeUndefined();
  });

  it("are recorded as found the first time they're fused, and the preview reveals them after that", () => {
    let s = game(T1, [...pair, ...pair]);
    const [, a, b, c, d] = s.roster;
    expect(specialRecipePreview(s, content, a!, b!)).toMatchObject({ recipe: { id: "third-rail-jump", child: "railgon" }, found: false });
    const first = fuse(s, content, a!.uid, b!.uid, "railgon", T0);
    expect(first.recipe).toBe("third-rail-jump");
    s = first.state;
    expect(s.recipesFound).toEqual(["third-rail-jump"]);
    expect(s.feed[0]!.text).toMatch(/special recipe/);
    expect(specialRecipePreview(s, content, s.roster.find((m) => m.uid === c!.uid)!, s.roster.find((m) => m.uid === d!.uid)!)!.found).toBe(true);
    const again = fuse(s, content, d!.uid, c!.uid, "railgon", T0);
    expect(again.recipe).toBeUndefined();
    expect(again.state.recipesFound).toEqual(["third-rail-jump"]);
  });

  it("stay out of the fusion finder until found", () => {
    const s = game(T1, pair);
    s.discovered.push("railgon");
    expect(fusionFinder(s, content, "railgon")).toEqual([]);
    s.recipesFound = ["third-rail-jump"];
    expect(fusionFinder(s, content, "railgon")).toHaveLength(1);
  });
});

describe("Field Guide re-summon", () => {
  it("costs gold by rank and makes a level 1 monster of an ever-owned species", () => {
    let s = game(T2, [["vise-grizzly", 60]]);
    s.gold = 100_000;
    expect(resummonCost(content, "fizzlet")).toBe(RESUMMON_COST.F);
    expect(resummonCost(content, "vise-grizzly")).toBe(RESUMMON_COST.C);
    expect(resummonCost(content, "grand-torque")).toBe(RESUMMON_COST.A);
    expect(RESUMMON_COST.F).toBeLessThan(RESUMMON_COST.C);
    expect(RESUMMON_COST.C).toBeLessThan(RESUMMON_COST.A);
    // Released monsters still count: the Field Guide remembers.
    s = releaseMonster(s, content, s.roster[1]!.uid, T0);
    const gold = s.gold;
    const out = resummon(s, content, "vise-grizzly", T0);
    expect(out.monster).toMatchObject({ species: "vise-grizzly", level: 1, plus: 0, gear: [null, null] });
    expect(out.state.gold).toBe(gold - RESUMMON_COST.C);
    expect(out.state.roster).toHaveLength(s.roster.length + 1);
  });

  it("only works for species you've owned", () => {
    const s = game(T2);
    s.gold = 1_000_000;
    expect(resummonProblem(s, content, "grand-torque")).toMatch(/owned before/);
    expect(() => resummon(s, content, "grand-torque", T0)).toThrow(/owned before/);
    expect(resummonProblem(s, content, "nope")).toMatch(/Unknown/);
  });

  it("refuses when the barn is full or gold is short", () => {
    const s = game(T2);
    s.gold = 1_000_000;
    const rng = Rng.fromSeed("fill");
    while (s.roster.length < rosterLimit(s)) s.roster.push(createMonster(s, content, "fizzlet", 5, rng, T0));
    expect(resummonProblem(s, content, "fizzlet")).toMatch(/barn is full/);
    expect(() => resummon(s, content, "fizzlet", T0)).toThrow(/barn is full/);
    const poor = game(T2);
    poor.gold = RESUMMON_COST.F - 1;
    expect(resummonProblem(poor, content, "fizzlet")).toMatch(/gold/);
  });

  it("is inert before the Rooftop Round", () => {
    const s = game(T1);
    s.gold = 1_000_000;
    expect(resummonProblem(s, content, "fizzlet")).toMatch(/Rooftop Round/);
    expect(() => resummon(s, content, "fizzlet", T0)).toThrow(/Rooftop Round/);
  });
});

describe("second gear slot", () => {
  it("is inert before gear-slot-2: one open slot, slot 2 refused", () => {
    let s = game(T2, [["vise-grizzly", 60]]);
    gainItem(s, content, "socket-wrench");
    gainItem(s, content, "hard-hat-gear");
    expect(openGearSlots(s)).toBe(1);
    const uid = s.roster[1]!.uid;
    expect(() => equipGearItem(s, content, uid, "socket-wrench", 1)).toThrow(/second gear slot/);
    s = equipGearItem(s, content, uid, "socket-wrench");
    expect(s.roster[1]!.gear).toEqual([expect.objectContaining({ item: "socket-wrench" }), null]);
    expect(ownedMember(s, content, s.roster[1]!).gear2).toBeUndefined();
  });

  it("holds two pieces once unlocked; both reach battle, expedition power, enhancement and sockets", () => {
    let s = game(ALL, [["vise-grizzly", 60]]);
    s.gold = 10_000_000;
    s.inventory = { "scrap-bolt": 50, "heads-up-penny": 1 };
    gainItem(s, content, "socket-wrench");
    gainItem(s, content, "hard-hat-gear");
    const [wrench, hat] = s.gearBag;
    const uid = s.roster[1]!.uid;
    expect(openGearSlots(s)).toBe(2);
    const bare = monsterPower(s, content, uid);
    s = equipGear(s, content, uid, wrench!.id, 0);
    s = equipGear(s, content, uid, hat!.id, 1);
    expect(s.gearBag).toEqual([]);
    expect(monsterPower(s, content, uid)).toBe(bare + 20 + 25 + 18);
    s = enhanceGear(s, content, hat!.id, T0);
    s = socketCharm(s, content, hat!.id, 0, "heads-up-penny");
    expect(findGear(s, hat!.id).owner?.uid).toBe(uid);
    expect(wornGearStats(content, s.roster[1]!)).toEqual({ atk: 28, hp: 27, def: 19 });
    const member = ownedMember(s, content, s.roster[1]!);
    expect(member).toMatchObject({ gear: "socket-wrench", gear2: { item: "hard-hat-gear", level: 1, charms: ["heads-up-penny"] } });
    const maxHp = (m: object) => {
      const r = runBattle(content, { seed: 1, log: true, teams: [{ name: "A", members: [m as never] }, { name: "B", members: [{ species: "fizzlet", level: 1 }] }] });
      const start = r.log[0]!;
      if (start.t !== "start") throw new Error("no start");
      return start.combatants[0]!.maxHp;
    };
    expect(maxHp(member) - maxHp({ ...member, gear2: undefined })).toBe(gearStats(content, findGear(s, hat!.id).gear).hp);
    // Fusion and release put both pieces back in the bag.
    stowGear(s, s.roster[1]!);
    expect(s.gearBag.map((g) => g.id).sort()).toEqual([hat!.id, wrench!.id].sort());
  });

  it("won't put the same piece in both slots", () => {
    let s = game(ALL, [["vise-grizzly", 60], ["peghog", 60]]);
    gainItem(s, content, "socket-wrench");
    const piece = s.gearBag[0]!;
    const uid = s.roster[1]!.uid;
    s = equipGear(s, content, uid, piece.id, 0);
    expect(() => equipGear(s, content, uid, piece.id, 1)).toThrow(/other slot/);
    expect(() => equipGear(s, content, s.roster[2]!.uid, piece.id, 0)).toThrow(/isn't in the bag/);
    // Re-equipping the same slot is a no-op; swapping into the other slot means taking it off first.
    expect(equipGear(s, content, uid, piece.id, 0).roster[1]!.gear[0]!.id).toBe(piece.id);
    s = equipGear(s, content, uid, null, 0);
    s = equipGear(s, content, uid, piece.id, 1);
    expect(s.roster[1]!.gear).toEqual([null, expect.objectContaining({ id: piece.id })]);
    expect(() => equipGear(s, content, uid, piece.id, 2)).toThrow(/slot 1 or 2/);
  });

  it("can't change gear on a monster away on an expedition, in either slot", () => {
    let s = game(ALL, [["vise-grizzly", 60]]);
    gainItem(s, content, "socket-wrench", 2);
    const uid = s.roster[1]!.uid;
    s = equipGear(s, content, uid, s.gearBag[0]!.id, 0);
    s = startExpedition(s, content, "grandmas-attic", [uid], 2, T0);
    expect(() => equipGear(s, content, uid, s.gearBag[0]!.id, 1)).toThrow(/expedition/);
    expect(() => equipGear(s, content, uid, null, 0)).toThrow(/expedition/);
  });
});

describe("save version 7", () => {
  it("migrates a version 6 save: the old gear moves into slot 1, slot 2 starts empty, no recipes found", () => {
    const v6 = v6Fixture as unknown as { version: number; roster: { uid: string; gear: { id: string } | null }[]; gearBag: { id: string }[]; expeditions: { active: { members: string[] }[] } };
    expect(v6.version).toBe(6);
    expect(v6.roster.some((m) => m.gear)).toBe(true);
    const out = deserialize(JSON.stringify(v6));
    expect(out.version).toBe(CURRENT_SAVE_VERSION);
    expect(CURRENT_SAVE_VERSION).toBeGreaterThanOrEqual(7);
    v6.roster.forEach((m, i) => expect(out.roster[i]!.gear).toEqual([m.gear, null]));
    expect(out.recipesFound).toEqual([]);
    expect(out.gearBag).toEqual(v6.gearBag);
    expect(out.expeditions).toEqual(v6.expeditions);
    // Enhanced and socketed pieces keep their level and charms and still reach battle.
    const geared = out.roster.find((m) => m.gear[0] && m.gear[0].level > 0)!;
    expect(ownedMember(out, content, geared)).toMatchObject({ gear: geared.gear[0]!.item, gearLevel: geared.gear[0]!.level });
    expect(equippedGear(geared)).toHaveLength(1);
    // The migrated save plays on, including the expedition that was out.
    const next = advance(out, content, out.lastSeenAt + 30 * HOUR).state;
    expect(next.expeditions.active).toEqual([]);
    expect(next.parties[0]!.battles).toBeGreaterThan(10);
    // A fresh game starts at the current version with two empty slots.
    const fresh = createNewGame(content, "v7", T0);
    expect(fresh.version).toBe(CURRENT_SAVE_VERSION);
    expect(fresh.roster[0]!.gear).toEqual([null, null]);
  });

  it("keeps an already two-slot save as it is", () => {
    const s = createNewGame(content, "v7", T0);
    expect(deserialize(JSON.stringify(s))).toEqual(s);
  });
});

describe("League 6 pacing", () => {
  // Median of three fixed seeds (see pacing-median.ts); the target is about 57 hours in.
  it("clears the Big Apple final roughly 10-25 hours after the Gold Rush final (median of 3 seeds), in order", () => {
    const runs = pacingRuns(content, "big-apple-3");
    for (const { clearedAt: at } of runs) {
      expect(at["big-apple-1"]).toBeGreaterThan(at["gold-rush-3"]!);
      expect(at["big-apple-2"]).toBeGreaterThan(at["big-apple-1"]!);
      expect(at["big-apple-3"]).toBeGreaterThan(at["big-apple-2"]!);
    }
    expect(median(runs.map((r) => r.clearedAt["big-apple-3"]! - r.clearedAt["gold-rush-3"]!))).toBeGreaterThanOrEqual(600);
    const t = median(runs.map((r) => r.clearedAt["big-apple-3"]));
    expect(t).toBeGreaterThanOrEqual(2200);
    expect(t).toBeLessThanOrEqual(4700);
    expect(medianRun(runs, "big-apple-3").finalState.unlocks).toEqual(expect.arrayContaining(ALL));
  }, 120_000);
});
