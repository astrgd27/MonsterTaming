import { content } from "../src/content";
import { runBattle } from "../src/engine/battle/sim";
import { buildingAvailable, upgradeBuilding } from "../src/engine/buildings";
import { craftProblem, visibleRecipes } from "../src/engine/crafting";
import {
  EXPEDITION_HOURS,
  awayUids,
  expeditionPreview,
  expeditionProblem,
  expeditionSlots,
  powerScale,
  recallExpedition,
  startExpedition,
} from "../src/engine/expeditions";
import { candidatesForSpecies, childPlus, fuse, fusionCandidates, fusionProblem, inheritSlots, MAX_PLUS } from "../src/engine/fusion";
import {
  MAX_ENHANCE,
  enhanceCost,
  enhanceGear,
  enhanceProblem,
  equipGear,
  equipGearItem,
  gainItem,
  gearStats,
  newGear,
  socketCharm,
} from "../src/engine/gear";
import { ownedMember } from "../src/engine/member";
import { Rng } from "../src/engine/rng";
import { deserialize } from "../src/engine/save/codec";
import { CURRENT_SAVE_VERSION } from "../src/engine/save/migrations";
import { median, medianRun, pacingRuns } from "./pacing-median";
import { createMonster, createNewGame, equippedGear, type GameState } from "../src/engine/state";
import { runTourney, teamProblem, entryProblem } from "../src/engine/tourney";
import { advance, assignParty, encounterPool, isAreaOpen, releaseMonster } from "../src/engine/world";
import v5Fixture from "./fixtures/save-v5.json";

/** A Monday, 3pm local time. */
const T0 = new Date(2027, 0, 4, 15, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
const L4 = [
  "area-corner-store", "scout-party-2", "fusion-same-family", "gear-slot-1", "area-fairgrounds", "raising-care", "eggs", "ranch-buildings",
  "league-3", "fusion-cross-family", "area-rest-stop", "trait-grid", "area-rotation", "league-4", "skill-inheritance", "area-porch-pier",
  "gear-crafting", "side-quests",
];
const L5 = [...L4, "league-5"];
const ALL = [...L5, "plus-levels", "area-old-mine", "gear-enhancement", "expeditions", "league-6"];

function game(unlocks: string[] = L5, specs: [string, number][] = []): GameState {
  const s = createNewGame(content, "league5", T0);
  s.unlocks = [...unlocks];
  const rng = Rng.fromSeed("extra5");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, T0));
  for (const m of s.roster) if (!s.discovered.includes(m.species)) s.discovered.push(m.species);
  return s;
}
const sp = (id: string) => content.species.get(id)!;
const GARAGE = content.bundle.species.filter((s) => s.family === "garage");
const MINE = ["pickaxolotl", "glowhat", "gold-panda", "bonanza-cart", "mother-lode"];
// League 6 and 7 families bring their own rank A; this suite checks League 5's.
// Families unlocked by League 7-10 tourneys (or post-game) count as later families too.
const LATER = ["league-6", "league-7", "league-8", "league-9", "league-10", "family-friday-night", "family-golden-age", "family-mission-control", "post-game"];
const A_RANK = content.bundle.species.filter((s) => s.rank === "A" && !LATER.includes(content.families.get(s.family)!.unlock ?? ""));

describe("League 5 content", () => {
  it("fills the Garage family F through B with branches and adds mine monsters and the first rank A", () => {
    const fb = GARAGE.filter((s) => s.rank !== "A");
    expect(fb.length).toBeGreaterThanOrEqual(10);
    expect(new Set(fb.map((s) => s.rank))).toEqual(new Set(["F", "E", "D", "C", "B"]));
    expect(GARAGE.filter((s) => s.evolutions.length >= 2).length).toBeGreaterThanOrEqual(2);
    expect(content.families.get("garage")!.unlock).toBe("league-5");
    for (const id of MINE) expect(sp(id)).toMatchObject({ family: "junk-drawer", unlock: "league-5" });
    expect(A_RANK.length).toBeGreaterThanOrEqual(3);
    // Galleriath (Mall and Arcade, behind league-5) and Mainspring (Main Street, from Gold Rush tier 1) joined later,
    // then Ballyard, Boulevardier and Neonhorn (Ballpark, Car Show, Honky-Tonk, all behind league-5).
    expect(A_RANK.length).toBeLessThanOrEqual(9);
    // Rank A outside the Garage family waits for League 5 so earlier fusions don't change.
    for (const a of A_RANK) expect(a.family === "garage" || a.unlock === "league-5").toBe(true);
  });

  it("keeps the rank stat budgets, with rank A at 275 base and 21 growth", () => {
    const base = { F: 90, E: 105, D: 140, C: 180, B: 225, A: 275 } as const;
    const growth = { F: 12, E: 13, D: 15, C: 17, B: 19, A: 21 } as const;
    for (const s of [...GARAGE, ...MINE.map(sp), ...A_RANK]) {
      const r = s.rank as keyof typeof base;
      const b = Object.values(s.baseStats).reduce((a, v) => a + v, 0);
      const g = Object.values(s.growth).reduce((a, v) => a + v, 0);
      expect(Math.abs(b - base[r]), s.id).toBeLessThanOrEqual(11);
      expect(Math.abs(g - growth[r]), s.id).toBeLessThanOrEqual(2);
    }
  });

  it("has the Gold Rush Open with the spec'd tiers, teams of five, opponents around level 50-66, and grants", () => {
    const t = (id: string) => content.tourneys.get(id)!;
    expect(t("gold-rush-1")).toMatchObject({ league: 5, tier: 1, requires: "league-5", teamSize: 5, grants: ["plus-levels", "area-old-mine", "family-main-street"] });
    expect(t("gold-rush-2")).toMatchObject({ league: 5, tier: 2, requires: "area-old-mine", teamSize: 5, grants: ["gear-enhancement"] });
    expect(t("gold-rush-3")).toMatchObject({ league: 5, tier: 3, requires: "gear-enhancement", teamSize: 5, grants: ["expeditions", "league-6"] });
    for (const id of ["gold-rush-1", "gold-rush-2", "gold-rush-3"]) {
      expect(t(id).fights).toHaveLength(5);
      for (const f of t(id).fights) for (const m of f.team) {
        expect(m.level).toBeGreaterThanOrEqual(50);
        expect(m.level).toBeLessThanOrEqual(66);
      }
    }
    expect(t("bayou-bash-3").grants).toContain("league-5");
    const pan = t("panning-contest");
    expect(pan).toMatchObject({ track: "side", league: 5, restrict: { elements: ["metal", "dirt"] } });
    expect(entryProblem(content, pan, "peghog")).toBeNull();
    expect(entryProblem(content, pan, "lugnut")).toBeNull();
    expect(entryProblem(content, pan, "fizzlet")).toMatch(/Metal or Dirt/);
  });

  it("puts the new areas in the Mountain West behind league-5 and Gold Rush tier 1", () => {
    expect(content.areas.get("prospectors-creek")).toMatchObject({ region: "Mountain West", unlock: "league-5" });
    expect(content.areas.get("old-mine-shaft")).toMatchObject({ region: "Mountain West", unlock: "area-old-mine" });
  });
});

describe("before League 5 (inert layers)", () => {
  it("keeps the creek, the mine, the Garage family, mine monsters and rank A out of reach", () => {
    const s = game(L4);
    expect(isAreaOpen(s, content, "prospectors-creek")).toBe(false);
    expect(isAreaOpen(s, content, "old-mine-shaft")).toBe(false);
    expect(() => assignParty(s, content, "prospectors-creek", [s.roster[0]!.uid], T0)).toThrow(/isn't open/);
    // Even if a mine monster were listed in an open area, it wouldn't spawn.
    const pool = encounterPool(s, content, "cypress-bayou", T0).map((e) => e.species);
    expect(pool.some((id) => sp(id).family === "garage" || sp(id).unlock === "league-5")).toBe(false);
    // B + B cross-family into Weather or Road Trip stays at B until League 5.
    const kids = candidatesForSpecies(content, sp("thunderhead"), sp("roadside-rex"), s.unlocks);
    expect(kids.some((k) => k.rank === "A")).toBe(false);
    const kids5 = candidatesForSpecies(content, sp("thunderhead"), sp("roadside-rex"), L5);
    expect(kids5.length).toBeGreaterThan(0);
    expect(kids5.every((k) => k.rank === "A")).toBe(true);
    expect(() => runTourney(s, content, "gold-rush-1", [s.roster[0]!.uid], T0)).toThrow(/locked/);
  });

  it("before plus-levels: same-species fusion ranks up as before, plus is average + 1, and slots stop at 6", () => {
    const s = game(L5, [["duct-tapir", 20], ["duct-tapir", 20]]);
    s.roster[1]!.plus = 6;
    s.roster[2]!.plus = 8;
    const kids = fusionCandidates(content, s.roster[1]!, s.roster[2]!, s.unlocks).map((c) => c.id);
    expect(kids).not.toContain("duct-tapir");
    expect(childPlus(s.unlocks, s.roster[1]!, s.roster[2]!, "duct-tapir")).toBe(8);
    expect(inheritSlots({ plus: 40 }, { plus: 40 })).toBe(6);
    expect(inheritSlots({ plus: 40 }, { plus: 40 }, false)).toBe(6);
    const m = s.roster[1]!;
    m.skills = ["tackle", "snap-back", "duct-tape-wrap", "elbow-grease", "crunch", "ring-toss", "lug-wrench", "rev-up"];
    expect(ownedMember(s, content, m).skills).toHaveLength(6);
  });

  it("before gear-enhancement: no enhancing, no sockets, no charm recipes, no charm drops", () => {
    let s = game(L5.concat("area-old-mine"), [["vise-grizzly", 62], ["pickaxolotl", 62], ["bonanza-cart", 62]]);
    gainItem(s, content, "hard-hat-gear");
    s.inventory = { "scrap-bolt": 50, "heads-up-penny": 1, "fools-gold": 50, "pressed-penny": 50 };
    s.gold = 1_000_000;
    const g = s.gearBag[0]!;
    expect(enhanceProblem(s, content, g.id)).toMatch(/Gold Rush/);
    expect(() => enhanceGear(s, content, g.id, T0)).toThrow(/Gold Rush/);
    expect(() => socketCharm(s, content, g.id, 0, "heads-up-penny")).toThrow(/Gold Rush/);
    expect(visibleRecipes(s, content).some((r) => content.items.get(r.output)?.charm)).toBe(false);
    expect(craftProblem(s, content, "heads-up-penny")).toMatch(/Unknown recipe/);
    s = assignParty(s, content, "old-mine-shaft", s.roster.slice(1).map((m) => m.uid), T0);
    const after = advance(s, content, T0 + 8 * HOUR).state;
    const charms = Object.keys(after.inventory).filter((id) => content.items.get(id)?.kind === "charm");
    expect(charms).toEqual(["heads-up-penny"]);
    expect(after.inventory["gold-nugget"] ?? 0).toBeGreaterThan(0);
  });

  it("before expeditions: no trips, no camper, nothing in the idle loop", () => {
    const s = game(L5, [["weedwhacken", 60]]);
    expect(expeditionProblem(s, content, "grandmas-attic", [s.roster[1]!.uid], 2)).toMatch(/Gold Rush Open final/);
    expect(() => startExpedition(s, content, "grandmas-attic", [s.roster[1]!.uid], 2, T0)).toThrow(/Gold Rush Open final/);
    expect(buildingAvailable(s, "camper")).toBe(false);
    const after = advance(s, content, T0 + 30 * HOUR);
    expect(after.summary.expeditions).toEqual([]);
    expect(after.state.expeditions).toEqual({ active: [], log: [] });
  });
});

describe("plus levels", () => {
  const P = [...L5, "plus-levels"];

  it("offers the same species first for a duplicate fusion and gives max(plus) + 2", () => {
    const s = game(P, [["duct-tapir", 20], ["duct-tapir", 20]]);
    s.roster[1]!.plus = 3;
    s.roster[2]!.plus = 7;
    const kids = fusionCandidates(content, s.roster[1]!, s.roster[2]!, s.unlocks).map((c) => c.id);
    expect(kids[0]).toBe("duct-tapir");
    expect(kids.length).toBeGreaterThan(1);
    const { child } = fuse(s, content, s.roster[1]!.uid, s.roster[2]!.uid, "duct-tapir", T0);
    expect(child.species).toBe("duct-tapir");
    expect(child.plus).toBe(9);
    // Picking a rank-up child instead is a normal fusion: average + 1.
    const up = fuse(s, content, s.roster[1]!.uid, s.roster[2]!.uid, kids[1]!, T0).child;
    expect(up.plus).toBe(6);
  });

  it("keeps normal fusions at average + 1 and caps plus at 99", () => {
    const s = game(P, [["duct-tapir", 20], ["lugnut", 20], ["peghog", 20], ["peghog", 20]]);
    const [, a, b, c, d] = s.roster;
    a!.plus = 10;
    b!.plus = 4;
    expect(childPlus(s.unlocks, a!, b!, "holsterhound")).toBe(8);
    c!.plus = 98;
    d!.plus = 97;
    expect(childPlus(s.unlocks, c!, d!, "peghog")).toBe(MAX_PLUS);
    expect(fuse(s, content, c!.uid, d!.uid, "peghog", T0).child.plus).toBe(99);
  });

  it("adds an inherited skill slot per 4 plus up to 8, and owned monsters bring 8 skills into battle", () => {
    expect(inheritSlots({ plus: 0 }, { plus: 0 }, true)).toBe(2);
    expect(inheritSlots({ plus: 4 }, { plus: 0 }, true)).toBe(4);
    expect(inheritSlots({ plus: 8 }, { plus: 8 }, true)).toBe(8);
    expect(inheritSlots({ plus: 40 }, { plus: 40 }, true)).toBe(8);
    const s = game(P, [["duct-tapir", 20]]);
    const m = s.roster[1]!;
    m.skills = ["tackle", "snap-back", "duct-tape-wrap", "elbow-grease", "crunch", "ring-toss", "lug-wrench", "rev-up"];
    expect(ownedMember(s, content, m).skills).toHaveLength(8);
  });

  it("raises stats with plus through the stat formula", () => {
    const s = game(P, [["duct-tapir", 30], ["duct-tapir", 30]]);
    const [, a, b] = s.roster;
    b!.potentials = { ...a!.potentials };
    b!.temperament = a!.temperament;
    b!.plus = 20;
    const hp = (m: typeof a) => {
      const r = runBattle(content, { seed: 1, log: true, teams: [{ name: "A", members: [ownedMember(s, content, m!)] }, { name: "B", members: [{ species: "fizzlet", level: 1 }] }] });
      const start = r.log[0]!;
      if (start.t !== "start") throw new Error("no start");
      return start.combatants[0]!.maxHp;
    };
    expect(hp(b)).toBeGreaterThan(hp(a) * 1.3);
  });
});

describe("gear instances, enhancement and sockets", () => {
  const E = [...L5, "plus-levels", "area-old-mine", "gear-enhancement"];

  it("gives every piece its own id; rewards, release and fusion all keep gear as pieces", () => {
    let s = game(E, [["duct-tapir", 20], ["duct-tapir", 20]]);
    gainItem(s, content, "socket-wrench", 2);
    gainItem(s, content, "scrap-bolt", 3);
    expect(s.gearBag.map((g) => g.item)).toEqual(["socket-wrench", "socket-wrench"]);
    expect(new Set(s.gearBag.map((g) => g.id)).size).toBe(2);
    expect(s.inventory["socket-wrench"]).toBeUndefined();
    expect(s.inventory["scrap-bolt"]).toBe(3);
    s = equipGear(s, content, s.roster[1]!.uid, s.gearBag[0]!.id);
    s = equipGearItem(s, content, s.roster[2]!.uid, "socket-wrench");
    expect(s.gearBag).toHaveLength(0);
    const fused = fuse(s, content, s.roster[1]!.uid, s.roster[2]!.uid, "duct-tapir", T0).state;
    expect(fused.gearBag).toHaveLength(2);
    let r = equipGearItem(fused, content, fused.roster[1]!.uid, "socket-wrench");
    r = releaseMonster(r, content, r.roster[1]!.uid, T0);
    expect(r.gearBag).toHaveLength(2);
  });

  it("scales enhancement cost by level and gear value, bolts first then gold nuggets, up to +10", () => {
    const s = game(E);
    const g = newGear(s, "socket-wrench");
    const costs = Array.from({ length: MAX_ENHANCE }, (_, lv) => enhanceCost(content, { ...g, level: lv })!);
    for (let i = 1; i < costs.length; i++) expect(costs[i]!.gold).toBeGreaterThan(costs[i - 1]!.gold);
    expect(costs[0]!.materials).toEqual([{ item: "scrap-bolt", count: 1 }]);
    expect(costs[4]!.materials).toEqual([{ item: "scrap-bolt", count: 5 }]);
    expect(costs[5]!.materials).toEqual([{ item: "scrap-bolt", count: 5 }, { item: "gold-nugget", count: 1 }]);
    expect(costs[9]!.materials).toEqual([{ item: "scrap-bolt", count: 5 }, { item: "gold-nugget", count: 5 }]);
    expect(enhanceCost(content, { ...g, level: MAX_ENHANCE })).toBeNull();
    // Better gear costs more to polish.
    expect(enhanceCost(content, newGear(s, "prospectors-pick"))!.gold).toBeGreaterThan(enhanceCost(content, newGear(s, "bendy-straw"))!.gold);
  });

  it("enhances bag or equipped gear: pays gold and materials, +8% of the gear's stats per level", () => {
    let s = game(E, [["vise-grizzly", 60]]);
    s.gold = 10_000_000;
    s.inventory = { "scrap-bolt": 100, "gold-nugget": 100 };
    gainItem(s, content, "hard-hat-gear");
    const id = s.gearBag[0]!.id;
    const before = s.gold;
    s = enhanceGear(s, content, id, T0);
    expect(s.gearBag[0]!.level).toBe(1);
    expect(s.inventory["scrap-bolt"]).toBe(99);
    expect(s.gold).toBeLessThan(before);
    s = equipGear(s, content, s.roster[1]!.uid, id);
    for (let i = 1; i < MAX_ENHANCE; i++) s = enhanceGear(s, content, id, T0);
    const piece = s.roster[1]!.gear[0]!;
    expect(piece.level).toBe(10);
    expect(gearStats(content, piece)).toEqual({ hp: 45, def: 32 });
    expect(enhanceProblem(s, content, id)).toMatch(/\+10/);
    // The battle sees the enhanced stats.
    const hp = (gear: string | null, gearLevel?: number) => {
      const r = runBattle(content, { seed: 1, log: true, teams: [{ name: "A", members: [{ species: "vise-grizzly", level: 60, gear, gearLevel }] }, { name: "B", members: [{ species: "fizzlet", level: 1 }] }] });
      const start = r.log[0]!;
      if (start.t !== "start") throw new Error("no start");
      return start.combatants[0]!.maxHp;
    };
    expect(hp("hard-hat-gear", 10) - hp(null)).toBe(45);
    expect(hp("hard-hat-gear") - hp(null)).toBe(25);
    expect(ownedMember(s, content, s.roster[1]!)).toMatchObject({ gear: "hard-hat-gear", gearLevel: 10 });
  });

  it("refuses enhancing without enough gold or materials", () => {
    const s = game(E);
    gainItem(s, content, "socket-wrench");
    const id = s.gearBag[0]!.id;
    s.inventory = {};
    expect(enhanceProblem(s, content, id)).toMatch(/Scrap Bolt/);
    s.inventory = { "scrap-bolt": 1 };
    s.gold = 0;
    expect(enhanceProblem(s, content, id)).toMatch(/gold/);
    expect(enhanceProblem(s, content, "nope")).toMatch(/don't have/);
  });

  it("slots charms into sockets, swaps them back to the bag, and respects the socket count", () => {
    let s = game(E, [["vise-grizzly", 60]]);
    s.inventory = { "heads-up-penny": 1, "railroad-spike": 1, peppermint: 1 };
    gainItem(s, content, "hard-hat-gear");
    gainItem(s, content, "bendy-straw");
    const [hat, straw] = s.gearBag;
    expect(() => socketCharm(s, content, straw!.id, 0, "heads-up-penny")).toThrow(/no sockets/);
    expect(() => socketCharm(s, content, hat!.id, 2, "heads-up-penny")).toThrow(/socket 1-2/);
    expect(() => socketCharm(s, content, hat!.id, 0, "scrap-bolt")).toThrow(/isn't a charm/);
    s = socketCharm(s, content, hat!.id, 0, "heads-up-penny");
    s = socketCharm(s, content, hat!.id, 1, "peppermint");
    expect(s.inventory["heads-up-penny"]).toBeUndefined();
    s = socketCharm(s, content, hat!.id, 0, "railroad-spike");
    expect(s.inventory["heads-up-penny"]).toBe(1);
    expect(s.gearBag[0]!.charms).toEqual(["railroad-spike", "peppermint"]);
    expect(gearStats(content, s.gearBag[0]!)).toEqual({ hp: 25, def: 28 });
    s = socketCharm(s, content, hat!.id, 1, null);
    expect(s.inventory.peppermint).toBe(1);
  });

  it("applies charms in battle: flat stats, stat multipliers and status immunity", () => {
    const hp = (charms?: string[]) => {
      const r = runBattle(content, { seed: 1, log: true, teams: [{ name: "A", members: [{ species: "vise-grizzly", level: 60, gear: "hard-hat-gear", charms }] }, { name: "B", members: [{ species: "fizzlet", level: 1 }] }] });
      const start = r.log[0]!;
      if (start.t !== "start") throw new Error("no start");
      return start.combatants[0]!.maxHp;
    };
    expect(hp(["peppermint"])).toBeGreaterThan(hp());
    // Socketed charms beyond the gear's sockets are ignored.
    const oneSocket = (charms: string[]) => {
      const r = runBattle(content, { seed: 1, log: true, teams: [{ name: "A", members: [{ species: "vise-grizzly", level: 60, gear: "socket-wrench", charms }] }, { name: "B", members: [{ species: "fizzlet", level: 1 }] }] });
      const start = r.log[0]!;
      if (start.t !== "start") throw new Error("no start");
      return start.combatants[0]!.maxHp;
    };
    expect(oneSocket(["heads-up-penny", "peppermint"])).toBe(oneSocket([]));
    const foes = { name: "Garbage Day", members: [{ species: "trashbandit", level: 40, skills: ["garbage-day"] }, { species: "bin-diver", level: 40, skills: ["garbage-day"] }] };
    const stunk = (charms?: string[]) => {
      let n = 0;
      for (let i = 0; i < 20; i++) {
        const r = runBattle(content, { seed: `dust-${i}`, teams: [{ name: "Us", members: [{ species: "vise-grizzly", level: 40, gear: "socket-wrench", charms }] }, foes] });
        n += r.log.filter((e) => e.t === "status" && e.status === "stinky" && e.target === "0-0").length;
      }
      return n;
    };
    expect(stunk()).toBeGreaterThan(0);
    expect(stunk(["canary-feather"])).toBe(0);
  });

  it("shows charm recipes once gear enhancement unlocks and drops charms in the mine", () => {
    let s = game(E, [["vise-grizzly", 62], ["pickaxolotl", 62], ["bonanza-cart", 62]]);
    expect(visibleRecipes(s, content).filter((r) => content.items.get(r.output)?.charm).length).toBeGreaterThanOrEqual(6);
    s.inventory = { "fools-gold": 8 };
    s.gold = 5000;
    expect(craftProblem(s, content, "fools-gold-charm")).toBeNull();
    s = assignParty(s, content, "old-mine-shaft", s.roster.slice(1).map((m) => m.uid), T0);
    const after = advance(s, content, T0 + 8 * HOUR).state;
    expect(Object.keys(after.inventory).some((id) => content.items.get(id)?.kind === "charm")).toBe(true);
  });
});

describe("expeditions", () => {
  const X = [...L5, "plus-levels", "area-old-mine", "gear-enhancement", "expeditions"];
  const team = (): GameState => game(X, [["weedwhacken", 60], ["bonanza-cart", 60], ["vise-grizzly", 60], ["duct-tapir", 5], ["grand-torque", 66]]);

  it("sets a timer of 2, 8 or 24 hours and keeps the party out of scouting, tourneys and fusion", () => {
    let s = team();
    const uids = s.roster.slice(1, 4).map((m) => m.uid);
    expect(expeditionProblem(s, content, "ghost-town", uids, 5)).toMatch(/2, 8, 24/);
    expect(expeditionProblem(s, content, "ghost-town", [...uids, s.roster[4]!.uid], 2)).toMatch(/1 to 3/);
    expect(expeditionProblem(s, content, "bowling-alley", uids, 2)).toMatch(/Far Expeditions/);
    s = startExpedition(s, content, "ghost-town", uids, 8, T0);
    expect(s.expeditions.active[0]).toMatchObject({ destination: "ghost-town", hours: 8, startedAt: T0, returnAt: T0 + 8 * HOUR, power: expeditionPreview(team(), content, "ghost-town", uids, 8).power });
    expect(awayUids(s)).toEqual(new Set(uids));
    expect(() => assignParty(s, content, "prospectors-creek", [uids[0]!], T0)).toThrow(/expedition/);
    expect(teamProblem(s, content, content.tourneys.get("gold-rush-1")!, [uids[0]!])).toMatch(/expedition/);
    expect(fusionProblem(s, content, s.roster[1]!, s.roster[5]!)).toMatch(/expedition/);
    expect(() => releaseMonster(s, content, uids[0]!, T0)).toThrow(/expedition/);
    // Only one slot without the camper.
    expect(expeditionSlots(s)).toBe(1);
    expect(expeditionProblem(s, content, "grandmas-attic", [s.roster[5]!.uid], 2)).toMatch(/slot/);
  });

  it("won't take a monster from a scouting party", () => {
    let s = team();
    s = assignParty(s, content, "prospectors-creek", [s.roster[1]!.uid], T0);
    expect(expeditionProblem(s, content, "grandmas-attic", [s.roster[1]!.uid], 2)).toMatch(/scouting party/);
  });

  it("comes home through the idle loop, offline too, past the 8 hour offline cap", () => {
    let s = team();
    const uids = s.roster.slice(1, 4).map((m) => m.uid);
    s = startExpedition(s, content, "ghost-town", uids, 24, T0);
    const early = advance(s, content, T0 + 23 * HOUR);
    expect(early.state.expeditions.active).toHaveLength(1);
    expect(early.summary.expeditions).toEqual([]);
    const { state, summary } = advance(early.state, content, T0 + 40 * HOUR);
    expect(state.expeditions.active).toEqual([]);
    expect(summary.expeditions).toHaveLength(1);
    const rep = summary.expeditions[0]!;
    expect(rep.gold).toBeGreaterThan(0);
    expect(state.gold).toBeGreaterThanOrEqual(s.gold + rep.gold);
    expect(Object.values(rep.items).reduce((a, n) => a + n, 0)).toBeGreaterThan(5);
    expect(state.expeditions.log[0]).toEqual(rep);
    for (const uid of uids) expect(state.roster.find((m) => m.uid === uid)!.xp + state.roster.find((m) => m.uid === uid)!.level).toBeGreaterThan(60);
    expect(awayUids(state).size).toBe(0);
  });

  it("scales rewards by team power against the destination and by trip length", () => {
    const s = team();
    const strong = s.roster.slice(1, 4).map((m) => m.uid);
    const weak = [s.roster[4]!.uid];
    const big = expeditionPreview(s, content, "ghost-town", strong, 8);
    const small = expeditionPreview(s, content, "ghost-town", weak, 8);
    expect(big.gold).toBeGreaterThan(small.gold * 3);
    expect(powerScale(1000, 14000)).toBe(0);
    expect(expeditionPreview(s, content, "ghost-town", strong, 24).gold).toBeGreaterThan(big.gold * 3);
    expect(EXPEDITION_HOURS).toEqual([2, 8, 24]);
  });

  it("calls a party home early with nothing, and a camper adds a second slot", () => {
    let s = team();
    s.gold = 1_000_000;
    s = startExpedition(s, content, "ghost-town", [s.roster[1]!.uid], 2, T0);
    const back = recallExpedition(s, content, s.expeditions.active[0]!.id, T0 + HOUR);
    expect(back.expeditions.active).toEqual([]);
    expect(back.gold).toBe(s.gold);
    expect(buildingAvailable(s, "camper")).toBe(true);
    s = upgradeBuilding(s, "camper", T0);
    expect(expeditionSlots(s)).toBe(2);
    s = startExpedition(s, content, "grandmas-attic", [s.roster[2]!.uid], 2, T0);
    expect(s.expeditions.active).toHaveLength(2);
  });
});

describe("save version 6", () => {
  it("migrates a version 5 save: equipped and bag gear become pieces, the camper and expeditions start empty", () => {
    const v5 = v5Fixture as unknown as Record<string, unknown> & { inventory: Record<string, number>; roster: { gear: string | null; uid: string }[]; buildings: object };
    expect(v5.version).toBe(5);
    const out = deserialize(JSON.stringify(v5));
    expect(out.version).toBe(CURRENT_SAVE_VERSION);
    expect(CURRENT_SAVE_VERSION).toBeGreaterThanOrEqual(6);
    const gearIds = new Set(content.bundle.items.filter((i) => i.gear).map((i) => i.id));
    const bagBefore = Object.entries(v5.inventory).filter(([id]) => gearIds.has(id));
    expect(bagBefore.length).toBeGreaterThan(0);
    // Every bag piece and every equipped piece is accounted for, as +0 pieces with unique ids.
    for (const [id, n] of bagBefore) expect(out.gearBag.filter((g) => g.item === id)).toHaveLength(n);
    expect(out.gearBag.length).toBe(bagBefore.reduce((a, [, n]) => a + n, 0));
    v5.roster.forEach((m, i) => expect(out.roster[i]!.gear[0]?.item ?? null).toBe(m.gear));
    const pieces = [...out.gearBag, ...out.roster.flatMap((m) => equippedGear(m))];
    expect(new Set(pieces.map((g) => g.id)).size).toBe(pieces.length);
    expect(pieces.every((g) => g.level === 0 && g.charms.length === 0)).toBe(true);
    expect(out.nextGearId).toBe(pieces.length + 1);
    expect(Object.keys(out.inventory).some((id) => gearIds.has(id))).toBe(false);
    for (const [id, n] of Object.entries(v5.inventory)) if (!gearIds.has(id)) expect(out.inventory[id]).toBe(n);
    expect(out.buildings).toEqual({ ...v5.buildings, camper: 0 });
    expect(out.expeditions).toEqual({ active: [], log: [] });
    // The migrated save plays on, and its gear still reaches battle.
    const next = advance(out, content, out.lastSeenAt + 2 * HOUR).state;
    expect(next.parties[0]!.battles).toBeGreaterThan(10);
    const geared = out.roster.find((m) => m.gear[0])!;
    expect(ownedMember(out, content, geared).gear).toBe(geared.gear[0]!.item);
    const fresh = equipGear(out, content, out.roster.find((m) => !m.gear[0])!.uid, out.gearBag[0]!.id);
    expect(fresh.gearBag).toHaveLength(out.gearBag.length - 1);
  });
});

describe("League 5 pacing", () => {
  // Median of three fixed seeds (see pacing-median.ts); the target is about 36 hours.
  it("clears the Gold Rush Open final in about 36 hours of play (median of 3 seeds), after the Bayou Bash", () => {
    const runs = pacingRuns(content, "gold-rush-3");
    for (const { clearedAt: at } of runs) {
      expect(at["gold-rush-1"]).toBeGreaterThan(at["bayou-bash-3"]!);
      expect(at["gold-rush-2"]).toBeGreaterThan(at["gold-rush-1"]!);
      expect(at["gold-rush-3"]).toBeGreaterThan(at["gold-rush-2"]!);
    }
    const t = median(runs.map((r) => r.clearedAt["gold-rush-3"]));
    expect(t).toBeGreaterThanOrEqual(1400);
    expect(t).toBeLessThanOrEqual(3000);
    const r = medianRun(runs, "gold-rush-3");
    expect(r.finalState.unlocks).toEqual(expect.arrayContaining(ALL));
    // The bot used the new layers on the way.
    const pieces = [...r.finalState.gearBag, ...r.finalState.roster.flatMap((m) => equippedGear(m))];
    expect(pieces.some((g) => g.level > 0)).toBe(true);
    expect(pieces.some((g) => g.charms.some((c) => c))).toBe(true);
  }, 90_000);
});

describe("review fixes", () => {
  it("keeps the far destinations locked until League 6 grants them", () => {
    const dests = content.bundle.expeditions.filter((d) => d.unlock === "expeditions-far");
    expect(dests.length).toBe(2);
    expect(content.tourneys.get("gold-rush-3")!.grants).not.toContain("expeditions-far");
  });
});
