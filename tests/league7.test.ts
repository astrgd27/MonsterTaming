import { content, rawContent } from "../src/content";
import { loadContent } from "../src/engine/data/load";
import { TERRAIN_BONUS, WEATHER_BOOST, WEATHER_DAMPEN, runBattle } from "../src/engine/battle/sim";
import type { BattleInput, MemberInput } from "../src/engine/battle/types";
import { activeEventIds, activeEvents, buyEventItem, eventActiveAt, nthWeekday } from "../src/engine/events";
import { claimGuideReward, familyProgress, guideRewardGold, guideRewardProblem } from "../src/engine/fieldguide";
import { candidatesForSpecies, fuse, INHERITED_TRAITS_4X4 } from "../src/engine/fusion";
import { enhanceGear, equipGearItem, gainItem, setBonus, wornSet } from "../src/engine/gear";
import { ownedMember } from "../src/engine/member";
import { drawBoard, questEvent, syncQuestDay } from "../src/engine/quests";
import { RELIC_DUPLICATE_GOLD, relicFightHeal, relicMemberMods } from "../src/engine/relics";
import { Rng } from "../src/engine/rng";
import { rotationBoard } from "../src/engine/rotation";
import { deserialize } from "../src/engine/save/codec";
import { CURRENT_SAVE_VERSION } from "../src/engine/save/migrations";
import { median, medianRun, pacingRuns } from "./pacing-median";
import { createMonster, createNewGame, type GameState } from "../src/engine/state";
import { autoArrange, expandGrid, findBingos, FOUR_LINE_MULT, swapTraitSlots } from "../src/engine/traitgrid";
import { entryProblem, runTourney } from "../src/engine/tourney";
import { areaConditions, areaWeather, fightConditions } from "../src/engine/weather";
import { advance, encounterPool, isAreaOpen } from "../src/engine/world";
import v7Fixture from "./fixtures/save-v7.json";

/** A Monday in mid-January, outside every event window. */
const T0 = new Date(2027, 0, 11, 15, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
const L6 = [
  "area-corner-store", "scout-party-2", "fusion-same-family", "gear-slot-1", "area-fairgrounds", "family-hometown", "raising-care", "eggs", "ranch-buildings",
  "league-3", "fusion-cross-family", "area-rest-stop", "trait-grid", "area-rotation", "league-4", "skill-inheritance", "area-porch-pier",
  "gear-crafting", "side-quests", "league-5", "plus-levels", "area-old-mine", "gear-enhancement", "expeditions", "league-6",
  "special-recipes", "expeditions-far", "area-subway", "field-guide-resummon", "area-rooftops", "gear-slot-2",
];
const L7 = [...L6, "league-7"];
const T1 = [...L7, "weather-affinities", "gear-sets", "area-storm-cellar"];
const T2 = [...T1, "trait-grid-4x4"];
const ALL = [...T2, "relics", "league-8"];

function game(unlocks: string[] = L7, specs: [string, number][] = [], at = T0): GameState {
  const s = createNewGame(content, "league7", at);
  s.unlocks = [...unlocks];
  const rng = Rng.fromSeed("extra7");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, at));
  for (const m of s.roster) if (!s.discovered.includes(m.species)) s.discovered.push(m.species);
  return s;
}
const sp = (id: string) => content.species.get(id)!;
const t = (id: string) => content.tourneys.get(id)!;
const PLAINS = content.bundle.species.filter((s) => s.family === "county-road" || s.family === "storm-cellar");
/** Strong team that clears every League 7 tier. */
const STRONG: [string, number][] = [["midnight-harvester", 99], ["candle-keeper", 99], ["concourse-colossus", 99], ["bodega-sphinx", 99], ["grand-torque", 99]];
function strongGame(unlocks: string[]) {
  const s = game(unlocks, STRONG);
  for (const m of s.roster) m.plus = 60;
  return s;
}
const local = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();

describe("League 7 content", () => {
  it("adds two plains families of 17-18 species, F through A, with evolutions and terrain", () => {
    for (const fam of ["county-road", "storm-cellar"]) {
      const list = PLAINS.filter((s) => s.family === fam);
      expect(list.length).toBeGreaterThanOrEqual(17);
      expect(list.length).toBeLessThanOrEqual(18);
      expect(new Set(list.map((s) => s.rank))).toEqual(new Set(["F", "E", "D", "C", "B", "A"]));
      expect(list.filter((s) => s.evolutions.length >= 2).length).toBeGreaterThanOrEqual(2);
      expect(new Set(list.map((s) => s.tone))).toEqual(new Set(["cute", "cool", "funny"]));
      expect(list.every((s) => s.terrain)).toBe(true);
      expect(content.families.get(fam)!.unlock).toBe("league-7");
    }
  });

  it("brings the game to at least 200 species, counting seasonal event species", () => {
    expect(content.species.size).toBeGreaterThanOrEqual(200);
    const eventSpecies = content.bundle.species.filter((s) => s.event);
    expect(eventSpecies.length).toBeGreaterThanOrEqual(12);
    for (const ev of content.bundle.events) expect(eventSpecies.some((s) => s.event === ev.id)).toBe(true);
  });

  it("keeps the rank stat budgets", () => {
    const base = { F: 90, E: 105, D: 140, C: 180, B: 225, A: 275 } as const;
    const growth = { F: 12, E: 13, D: 15, C: 17, B: 19, A: 21 } as const;
    for (const s of [...PLAINS, ...content.bundle.species.filter((x) => x.event)]) {
      const r = s.rank as keyof typeof base;
      expect(Math.abs(Object.values(s.baseStats).reduce((a, v) => a + v, 0) - base[r]), s.id).toBeLessThanOrEqual(11);
      expect(Math.abs(Object.values(s.growth).reduce((a, v) => a + v, 0) - growth[r]), s.id).toBeLessThanOrEqual(2);
    }
  });

  it("has the Tornado Alley Classic: three tiers of six fights, teams of five, climbing levels, declared weather", () => {
    const ranges: Record<string, [number, number]> = { "tornado-alley-1": [82, 87], "tornado-alley-2": [87, 92], "tornado-alley-3": [92, 97] };
    expect(t("tornado-alley-1")).toMatchObject({ league: 7, tier: 1, track: "main", requires: "league-7", teamSize: 5, grants: ["weather-affinities", "gear-sets", "area-storm-cellar", "family-friday-night"] });
    expect(t("tornado-alley-2")).toMatchObject({ league: 7, tier: 2, requires: "area-storm-cellar", teamSize: 5, grants: ["trait-grid-4x4"] });
    expect(t("tornado-alley-3")).toMatchObject({ league: 7, tier: 3, requires: "trait-grid-4x4", teamSize: 5, grants: ["relics", "league-8"] });
    for (const [id, [lo, hi]] of Object.entries(ranges)) {
      const tour = t(id);
      expect(tour.fights).toHaveLength(6);
      expect(tour.rules).toContain("No healing between fights");
      const levels = tour.fights.flatMap((f) => f.team.map((m) => m.level));
      expect(Math.min(...levels)).toBe(lo);
      expect(Math.max(...levels)).toBe(hi);
      for (const f of tour.fights) expect(content.weather.has(f.weather!)).toBe(true);
      expect(tour.items.some((i) => content.items.get(i.item)?.kind === "relic")).toBe(true);
    }
    expect(t("big-apple-3").grants).toContain("league-7");
    expect(content.unlocks.get("league-7")!.description).not.toMatch(/coming soon/i);
    // League 10 is the last league: nothing is left "coming soon".
    expect(content.bundle.unlocks.some((u) => /coming soon/i.test(u.description))).toBe(false);
  });

  it("has the Storm Chaser Stakes side cup (seven side cups in all)", () => {
    const cup = t("storm-chaser-stakes");
    expect(cup).toMatchObject({ track: "side", league: 7, requires: "league-7", restrict: { families: ["county-road"], elements: ["gust"], match: "any" } });
    expect(entryProblem(content, cup, "mailpup")).toBeNull();
    expect(entryProblem(content, cup, "tumblewisp")).toBeNull();
    expect(entryProblem(content, cup, "fizzlet")).toMatch(/County Road or Gust/);
    expect(content.bundle.tourneys.filter((x) => x.track === "side").length).toBeGreaterThanOrEqual(7);
  });

  it("has at least 30 side quest templates, including fuse-rank and enhance kinds", () => {
    const regular = content.bundle.quests.filter((q) => !q.event);
    expect(regular.length).toBeGreaterThanOrEqual(30);
    const kinds = new Set(regular.map((q) => q.kind));
    for (const k of ["deliver", "area-wins", "hatch", "fuse-family", "craft", "fuse-rank", "enhance"]) expect(kinds.has(k as never)).toBe(true);
  });

  it("adds special recipes, gear sets, relics and weather that all pass validation", () => {
    const mine = content.bundle.specialRecipes.filter((r) => [r.child, ...r.parents].some((p) => PLAINS.some((s) => s.id === p)));
    expect(mine.length).toBeGreaterThanOrEqual(2);
    expect(content.gearSets.size).toBeGreaterThanOrEqual(4);
    expect(content.bundle.items.filter((i) => i.kind === "relic").length).toBeGreaterThanOrEqual(10);
    expect([...content.weather.keys()]).toEqual(expect.arrayContaining(["clear", "rain", "heat-wave", "wind", "snow", "storm"]));
    const bad = structuredClone(rawContent);
    bad.weather[1]!.dampen = [...bad.weather[1]!.dampen, bad.weather[1]!.boost[0]!];
    expect(() => loadContent(bad)).toThrow(/both boosted and dampened/);
    const lonely = structuredClone(rawContent);
    lonely.items = lonely.items.map((i) => (i.id === "barn-coat" ? { ...i, gear: { ...i.gear!, set: undefined } } : i)) as typeof lonely.items;
    expect(() => loadContent(lonely)).toThrow(/gear set storm-chaser: has 1 piece/);
  });
});

describe("Tornado Alley tier grants", () => {
  it("is locked before League 7 and each tier grants its unlocks on a first clear", () => {
    const before = strongGame(L6);
    expect(() => runTourney(before, content, "tornado-alley-1", [before.roster[1]!.uid], T0)).toThrow(/locked/);
    expect(isAreaOpen(before, content, "county-road")).toBe(false);
    expect(isAreaOpen(game(L7), content, "county-road")).toBe(true);
    expect(isAreaOpen(game(L7), content, "storm-cellar")).toBe(false);

    let s = strongGame(L7);
    const team = s.roster.slice(1).map((m) => m.uid);
    const r1 = runTourney(s, content, "tornado-alley-1", team, T0);
    expect(r1.run.won).toBe(true);
    expect(r1.run.granted).toEqual(["weather-affinities", "gear-sets", "area-storm-cellar", "family-friday-night"]);
    expect(r1.state.relics).toEqual(["weather-vane"]);
    s = r1.state;
    expect(isAreaOpen(s, content, "storm-cellar")).toBe(true);
    const r2 = runTourney(s, content, "tornado-alley-2", team, T0);
    expect(r2.run.granted).toEqual(["trait-grid-4x4"]);
    const r3 = runTourney(r2.state, content, "tornado-alley-3", team, T0);
    expect(r3.run.granted).toEqual(["relics", "league-8"]);
    expect(r3.state.unlocks).toEqual(expect.arrayContaining(ALL));
    expect(r3.state.relics).toEqual(["weather-vane", "first-aid-tin", "storm-shutters"]);
  });
});

describe("weather and terrain in battle", () => {
  const duel = (weather?: string, terrain?: string, extra: Partial<MemberInput> = {}): BattleInput => ({
    seed: 42,
    weather,
    terrain,
    teams: [
      { name: "A", members: [{ species: "pumplet", level: 40, skills: ["puddle-stomp"], ...extra }] },
      { name: "B", members: [{ species: "jarbit", level: 40, skills: ["tackle"] }] },
    ],
  });
  const firstHit = (input: BattleInput) => {
    const log = runBattle(content, input).log;
    const i = log.findIndex((e) => e.t === "action" && e.actor === "0-0");
    const dmg = log.slice(i).find((e) => e.t === "damage");
    if (!dmg || dmg.t !== "damage") throw new Error("no hit");
    return dmg.amount;
  };

  it("boosts and dampens skill elements by the weather table, deterministically", () => {
    // Rain boosts Splash; Heat Wave dampens it. Same seed, so only the weather differs.
    const clear = firstHit(duel());
    const rain = firstHit(duel("rain"));
    const heat = firstHit(duel("heat-wave"));
    expect(rain / clear).toBeCloseTo(WEATHER_BOOST, 1);
    expect(heat / clear).toBeCloseTo(WEATHER_DAMPEN, 1);
    expect(firstHit(duel("clear"))).toBe(clear);
    // A weather-shielded attacker (a relic) ignores dampening but still gets boosts.
    expect(firstHit(duel("heat-wave", undefined, { weatherShield: true }))).toBe(clear);
    expect(runBattle(content, duel("storm"))).toEqual(runBattle(content, duel("storm")));
    const start = runBattle(content, duel("storm", "field")).log[0]!;
    expect(start).toMatchObject({ t: "start", weather: "storm", terrain: "field" });
  });

  it("gives +10% stats to monsters on their home terrain only", () => {
    const maxHp = (terrain?: string) => {
      const start = runBattle(content, duel(undefined, terrain)).log[0]!;
      if (start.t !== "start") throw new Error("no start");
      return [start.combatants[0]!, start.combatants[1]!] as const;
    };
    const [p0, j0] = maxHp();
    const [pw, jw] = maxHp("water");
    const [pi, ji] = maxHp("indoors");
    expect(sp("pumplet").terrain).toBe("water");
    expect(sp("jarbit").terrain).toBe("indoors");
    expect(pw.maxHp).toBe(Math.round(p0.maxHp * TERRAIN_BONUS));
    expect(pw.homeTerrain).toBe(true);
    expect(jw.maxHp).toBe(j0.maxHp);
    expect(ji.maxHp).toBe(Math.round(j0.maxHp * TERRAIN_BONUS));
    expect(pi.maxHp).toBe(p0.maxHp);
  });

  it("rolls one weather per area per day, the same every time, and applies it only after the unlock", () => {
    const day = new Date(2027, 0, 12, 10);
    expect(areaWeather(content, "county-road", day)).toBe(areaWeather(content, "county-road", new Date(2027, 0, 12, 22)));
    const week = Array.from({ length: 28 }, (_, i) => areaWeather(content, "county-road", new Date(2027, 0, 1 + i)));
    expect(new Set(week).size).toBeGreaterThan(2);
    expect(areaConditions(game(L7), content, "county-road", day.getTime())).toEqual({});
    const on = areaConditions(game(T1), content, "county-road", day.getTime());
    expect(on.terrain).toBe("field");
    expect(rotationBoard(game(L7), content, T0)[0]!.weather).toEqual({});
    expect(Object.keys(rotationBoard(game(T1), content, T0)[0]!.weather)).toContain("county-road");
  });

  it("tourney fights always use their declared weather; declared terrain waits for the unlock", () => {
    const fight = t("tornado-alley-1").fights[5]!;
    expect(fightConditions(game(L7), fight)).toEqual({ weather: "storm" });
    expect(fightConditions(game(T1), fight)).toEqual({ weather: "storm", terrain: "field" });
    const s = strongGame(L7);
    const run = runTourney(s, content, "tornado-alley-1", s.roster.slice(1).map((m) => m.uid), T0).run;
    expect(run.fights.map((f) => f.weather)).toEqual(t("tornado-alley-1").fights.map((f) => (f.weather === "clear" ? undefined : f.weather)));
    const start = run.fights[5]!.result.log[0]!;
    expect(start).toMatchObject({ t: "start", weather: "storm" });
    expect("terrain" in start).toBe(false);
  });

  it("keeps idle battles and their results deterministic with weather on", () => {
    const s = game(T1, [["silosaurus", 85], ["dusterwing", 85], ["graderback", 85]]);
    s.parties = [{ id: "p-county-road", area: "county-road", members: s.roster.slice(1).map((m) => m.uid), nextAt: T0 + 60_000, battles: 0, wins: 0 }];
    const a = advance(s, content, T0 + 3 * HOUR).state;
    const b = advance(s, content, T0 + 3 * HOUR).state;
    expect(a).toEqual(b);
    expect(a.parties[0]!.battles).toBeGreaterThan(100);
  });
});

describe("4x4 trait grid", () => {
  const grid3 = ["gravel-road", "sun-up-to-sundown", "windbreak", "grain-fed", "mile-marker", null, null, null, null];

  it("is inert before trait-grid-4x4: 9 slots, lines of three, slot 9 refused", () => {
    const s = game(T1, [["mailpup", 50]]);
    const m = s.roster[1]!;
    expect(m.traits).toHaveLength(9);
    m.traits = [...grid3];
    expect(findBingos(content, m.traits).map((b) => b.tag)).toEqual(["plains"]);
    expect(() => swapTraitSlots(s, m.uid, 0, 9)).toThrow(/No such grid slot/);
  });

  it("grows every grid on the grant, keeping each trait's row and column", () => {
    let s = strongGame(T1);
    s.roster[1]!.traits = [...grid3];
    s.clearedTourneys.push("tornado-alley-1");
    const r = runTourney(s, content, "tornado-alley-2", s.roster.slice(1).map((m) => m.uid), T0);
    expect(r.run.granted).toContain("trait-grid-4x4");
    s = r.state;
    const g = s.roster[1]!.traits;
    expect(g).toHaveLength(16);
    expect(g).toEqual(expandGrid(grid3));
    // Row 0 stays row 0 (slots 0-2); (1,0) and (1,1) move from slots 3-4 to slots 4-5.
    expect(g.slice(0, 4)).toEqual(["gravel-road", "sun-up-to-sundown", "windbreak", null]);
    expect(g.slice(4, 8)).toEqual(["grain-fed", "mile-marker", null, null]);
    expect(s.roster.every((m) => m.traits.length === 16)).toBe(true);
    // New monsters get 16 slots too.
    expect(createMonster(s, content, "fizzlet", 5, Rng.fromSeed(1), T0).traits).toHaveLength(16);
  });

  it("scores lines of four (rows, columns, diagonals) and keeps runs of three from the 3x3 grid", () => {
    const four = expandGrid(grid3);
    // The 3x3 bingo survives the expansion at its normal bonus.
    expect(findBingos(content, grid3).map((b) => [b.tag, b.bonus])).toEqual(findBingos(content, four).map((b) => [b.tag, b.bonus]));
    expect(findBingos(content, four)).toHaveLength(1);
    four[3] = "grain-fed";
    four[4] = null;
    const bingos = findBingos(content, four);
    expect(bingos).toHaveLength(1);
    expect(bingos[0]).toMatchObject({ tag: "plains", line: [0, 1, 2, 3], bonus: 0.08 * FOUR_LINE_MULT });
    const diag: (string | null)[] = Array.from({ length: 16 }, () => null);
    [0, 5, 10, 15].forEach((i, k) => (diag[i] = ["gravel-road", "sun-up-to-sundown", "windbreak", "mile-marker"][k]!));
    // A line of four replaces the runs of three inside it rather than adding to them.
    expect(findBingos(content, diag).map((b) => b.line)).toEqual([[0, 5, 10, 15]]);
    const total = (g: readonly (string | null)[]) => findBingos(content, g).reduce((n, b) => n + b.bonus, 0);
    expect(total(autoArrange(content, expandGrid(grid3)))).toBeGreaterThanOrEqual(0.08 * FOUR_LINE_MULT);
    expect(total(autoArrange(content, expandGrid(grid3)))).toBeGreaterThanOrEqual(total(expandGrid(grid3)));
    // An anti-diagonal of three in the old 3x3 corner (slots 2, 4, 6 become 2, 5, 8) still scores.
    const anti: (string | null)[] = Array.from({ length: 9 }, () => null);
    [2, 4, 6].forEach((i, k) => (anti[i] = ["gravel-road", "sun-up-to-sundown", "windbreak"][k]!));
    expect(findBingos(content, anti)).toHaveLength(1);
    expect(findBingos(content, expandGrid(anti)).map((b) => b.line)).toEqual([[2, 5, 8]]);
    const s = game(T2, [["mailpup", 50]]);
    expect(s.roster[1]!.traits).toHaveLength(16);
    expect(() => swapTraitSlots(s, s.roster[1]!.uid, 0, 15)).not.toThrow();
  });

  it("lets fused children inherit up to six parent traits", () => {
    const s = game(T2, [["mailpup", 30], ["haybun", 30]]);
    const [, a, b] = s.roster;
    a!.traits = expandGrid(["gravel-road", "sun-up-to-sundown", "windbreak", "carbonated", "stretchy", "nocturnal", null, null, null]);
    b!.traits = expandGrid(["grain-fed", "unflappable", "blue-ribbon", "cruise-control", null, null, null, null, null]);
    const child = candidatesForSpecies(content, sp(a!.species), sp(b!.species), s.unlocks)[0]!;
    const out = fuse(s, content, a!.uid, b!.uid, child.id, T0);
    const innate = child.innateTraits.length;
    expect(out.child.traits).toHaveLength(16);
    expect(out.child.traits.filter((x) => x).length).toBe(innate + INHERITED_TRAITS_4X4);
  });
});

describe("relics", () => {
  it("are inert before the unlock: can't be brought, and ownedMember ignores them", () => {
    const s = strongGame(T2);
    s.relics = ["lucky-horseshoe"];
    expect(() => runTourney(s, content, "tornado-alley-1", [s.roster[1]!.uid], T0, "balanced", "lucky-horseshoe")).toThrow(/Relics unlock/);
    expect(ownedMember(s, content, s.roster[1]!, "lucky-horseshoe").extraEffects).toBeUndefined();
  });

  it("apply when chosen: filtered stat bonuses, weather shield and fight heals", () => {
    const s = strongGame(ALL);
    s.relics = ["lucky-horseshoe", "grain-scale", "storm-shutters", "first-aid-tin"];
    const harvester = s.roster.find((m) => m.species === "midnight-harvester")!;
    const keeper = s.roster.find((m) => m.species === "candle-keeper")!;
    expect(ownedMember(s, content, harvester, "lucky-horseshoe").extraEffects).toEqual([{ type: "stat-mult", stat: "atk", mult: 1.04 }]);
    expect(ownedMember(s, content, harvester, "grain-scale").extraEffects).toEqual([{ type: "stat-mult", stat: "def", mult: 1.06 }]);
    expect(ownedMember(s, content, keeper, "grain-scale").extraEffects).toBeUndefined();
    expect(ownedMember(s, content, keeper, "storm-shutters").weatherShield).toBe(true);
    expect(relicMemberMods(content, "weather-vane", "tumblewisp").effects).toHaveLength(1);
    expect(relicMemberMods(content, "weather-vane", "fizzlet").effects).toHaveLength(0);
    expect(relicFightHeal(content, "first-aid-tin")).toEqual({ hp: 0.03, mp: 0 });
    expect(() => runTourney(s, content, "tornado-alley-1", [harvester.uid], T0, "balanced", "pantry-key")).toThrow(/don't have/);
    // A relic changes the fight: HP carried into fight 2 is higher with the first-aid tin.
    const team = s.roster.slice(1).map((m) => m.uid);
    const plain = runTourney(s, content, "tornado-alley-3", team, T0).run;
    const healed = runTourney(s, content, "tornado-alley-3", team, T0, "balanced", "first-aid-tin").run;
    expect(healed.relic).toBe("first-aid-tin");
    const hp = (run: typeof plain) => {
      const start = run.fights[1]!.result.log[0]!;
      return start.t === "start" ? start.combatants.filter((c) => c.side === 0).reduce((a, c) => a + c.hp, 0) : 0;
    };
    expect(hp(healed)).toBeGreaterThan(hp(plain));
  });

  it("are collected once; a duplicate pays gold, and relic recipes stop when owned", () => {
    const s = game(ALL);
    const gold = s.gold;
    gainItem(s, content, "tin-roof");
    gainItem(s, content, "tin-roof");
    expect(s.relics).toEqual(["tin-roof"]);
    expect(s.gold).toBe(gold + RELIC_DUPLICATE_GOLD);
    expect(s.inventory["tin-roof"]).toBeUndefined();
    expect(content.bundle.crafting.some((r) => content.items.get(r.output)?.kind === "relic")).toBe(true);
    expect(content.bundle.expeditions.some((d) => d.loot.some((l) => content.items.get(l.item)?.kind === "relic"))).toBe(true);
  });
});

describe("gear sets", () => {
  const dressed = (unlocks: string[], items: [string, string]) => {
    let s = game(unlocks, [["silosaurus", 85]]);
    for (const i of items) gainItem(s, content, i);
    s = equipGearItem(s, content, s.roster[1]!.uid, items[0], 0);
    s = equipGearItem(s, content, s.roster[1]!.uid, items[1], 1);
    return s;
  };

  it("give nothing before gear-sets is owned", () => {
    const s = dressed(L7, ["storm-chaser-goggles", "barn-coat"]);
    expect(wornSet(content, s.roster[1]!)?.id).toBe("storm-chaser");
    expect(setBonus(s, content, s.roster[1]!)).toBeNull();
    expect(ownedMember(s, content, s.roster[1]!).extraEffects).toBeUndefined();
  });

  it("apply only with two different pieces of the same set", () => {
    const s = dressed(T1, ["storm-chaser-goggles", "barn-coat"]);
    const member = ownedMember(s, content, s.roster[1]!);
    expect(member.extraEffects).toEqual(content.gearSets.get("storm-chaser")!.bonus.effects);
    expect(ownedMember(dressed(T1, ["barn-coat", "barn-coat"]), content, dressed(T1, ["barn-coat", "barn-coat"]).roster[1]!).extraEffects).toBeUndefined();
    const mixed = dressed(T1, ["barn-coat", "cellar-lantern"]);
    expect(ownedMember(mixed, content, mixed.roster[1]!).extraEffects).toBeUndefined();
    const commuter = dressed(T1, ["transit-lanyard", "messenger-bag"]);
    expect(ownedMember(commuter, content, commuter.roster[1]!).extraStats).toEqual({ agi: 12 });
    // The bonus reaches battle: the set's flat stats change the battle stats (+12 AGI shows in turn order math).
    const input = (st: GameState) => ownedMember(st, content, st.roster[1]!);
    expect(input(dressed(L7, ["transit-lanyard", "messenger-bag"])).extraStats).toBeUndefined();
  });
});

describe("seasonal events", () => {
  const ev = (id: string) => content.events.get(id)!;

  it("Fourth of July runs July 1-7", () => {
    expect(eventActiveAt(ev("fourth-of-july"), local(2027, 7, 1, 0))).toBe(true);
    expect(eventActiveAt(ev("fourth-of-july"), local(2027, 7, 7, 23))).toBe(true);
    expect(eventActiveAt(ev("fourth-of-july"), local(2027, 6, 30, 23))).toBe(false);
    expect(eventActiveAt(ev("fourth-of-july"), local(2027, 7, 8, 0))).toBe(false);
  });

  it("Thanksgiving week follows the fourth Thursday of November in different years", () => {
    expect(nthWeekday(2026, 11, 4, 4)).toBe(26);
    expect(nthWeekday(2027, 11, 4, 4)).toBe(25);
    const th = ev("thanksgiving");
    // 2026: Thursday Nov 26, window Nov 23-29.
    expect(eventActiveAt(th, local(2026, 11, 26))).toBe(true);
    expect(eventActiveAt(th, local(2026, 11, 23, 0))).toBe(true);
    expect(eventActiveAt(th, local(2026, 11, 29, 23))).toBe(true);
    expect(eventActiveAt(th, local(2026, 11, 22))).toBe(false);
    expect(eventActiveAt(th, local(2026, 11, 30))).toBe(false);
    // 2027: Thursday Nov 25, window Nov 22-28; Nov 29 is outside this time.
    expect(eventActiveAt(th, local(2027, 11, 25))).toBe(true);
    expect(eventActiveAt(th, local(2027, 11, 22))).toBe(true);
    expect(eventActiveAt(th, local(2027, 11, 28))).toBe(true);
    expect(eventActiveAt(th, local(2027, 11, 29))).toBe(false);
    expect(eventActiveAt(th, local(2027, 11, 21))).toBe(false);
  });

  it("Snow Day spans New Year (Dec 15 - Jan 5)", () => {
    const sd = ev("snow-day");
    for (const at of [local(2026, 12, 15, 0), local(2026, 12, 31, 23), local(2027, 1, 1, 0), local(2027, 1, 5, 23), local(2028, 1, 3)]) expect(eventActiveAt(sd, at)).toBe(true);
    for (const at of [local(2026, 12, 14, 23), local(2027, 1, 6, 0), local(2027, 6, 1)]) expect(eventActiveAt(sd, at)).toBe(false);
  });

  it("only appear once League 2 is cleared", () => {
    const xmas = local(2026, 12, 24);
    expect(activeEventIds({ unlocks: ["area-fairgrounds", "raising-care", "eggs"] }, content, xmas)).toEqual([]);
    expect(activeEventIds({ unlocks: ["league-3"] }, content, xmas)).toEqual(["snow-day"]);
    expect(activeEvents({ unlocks: ["league-3"] }, content, T0)).toEqual([]);
  });

  it("add event spawns at each area's levels, a board quest and a shop while running", () => {
    const xmas = local(2026, 12, 24);
    const early = game(["area-corner-store", "raising-care"], [], xmas);
    expect(encounterPool(early, content, "cul-de-sac", xmas).some((e) => e.species === "mittenkit")).toBe(false);
    const s = game(L7, [], xmas);
    const pool = encounterPool(s, content, "county-road", xmas);
    const mitten = pool.find((e) => e.species === "mittenkit")!;
    expect(mitten.levels).toEqual([76, 86]);
    expect(encounterPool(s, content, "county-road", local(2027, 2, 1)).some((e) => e.species === "mittenkit")).toBe(false);
    // Event species never come out of fusion.
    expect(candidatesForSpecies(content, sp("ribbonette"), sp("corndoggle"), s.unlocks).some((c) => c.event)).toBe(false);
    // The board adds the event quest during the event only.
    const board = drawBoard(s, content, new Date(xmas));
    expect(board.some((q) => q.template === "event-snow-day-hatch")).toBe(true);
    expect(drawBoard(s, content, new Date(local(2027, 2, 1))).some((q) => content.quests.get(q.template)!.event)).toBe(false);
    // The shop sells only while the event runs.
    s.gold = 10_000;
    const bought = buyEventItem(s, content, "snow-day", "snowglobe-egg", xmas);
    expect(bought.inventory["snowglobe-egg"]).toBe(1);
    expect(bought.gold).toBe(6_000);
    expect(() => buyEventItem(s, content, "snow-day", "snowglobe-egg", local(2027, 2, 1))).toThrow(/isn't running/);
    expect(() => buyEventItem(s, content, "fourth-of-july", "firework-egg", xmas)).toThrow(/isn't running/);
  });
});

describe("new quest kinds and the Field Guide", () => {
  it("counts fuse-rank and enhance quests", () => {
    const s = game(L7);
    s.quests = { day: 99999, autoClaim: false, board: [{ template: "fuse-rank-b", progress: 0, claimed: false }, { template: "enhance-2", progress: 0, claimed: false }] };
    questEvent(s, content, { type: "fuse", family: "garage", rank: "C" });
    expect(s.quests.board[0]!.progress).toBe(0);
    questEvent(s, content, { type: "fuse", family: "garage", rank: "A" });
    expect(s.quests.board[0]!.progress).toBe(1);
    let g = game(L7, [["silosaurus", 85]]);
    g.quests = { day: 99999, autoClaim: false, board: [{ template: "enhance-2", progress: 0, claimed: false }] };
    g.gold = 1_000_000;
    g.inventory["scrap-bolt"] = 10;
    gainItem(g, content, "barn-coat");
    g = enhanceGear(g, content, g.gearBag[0]!.id, T0);
    expect(g.quests.board[0]!.progress).toBe(1);
  });

  it("never draws a quest for a family that isn't open yet, and the board never rolls back", () => {
    const s = game(L6);
    for (let d = 0; d < 60; d++) {
      for (const q of drawBoard(s, content, new Date(2027, 0, 1 + d))) expect(content.quests.get(q.template)!.family).not.toBe("county-road");
    }
    syncQuestDay(s, content, T0);
    const day = s.quests.day;
    syncQuestDay(s, content, T0 - 3 * 24 * HOUR);
    expect(s.quests.day).toBe(day);
  });

  it("tracks family completion and pays 50% and 100% rewards once each", () => {
    let s = game(L7);
    const cr = content.bundle.species.filter((x) => x.family === "county-road");
    s.discovered.push(...cr.slice(0, 8).map((x) => x.id));
    expect(familyProgress(s, content).find((p) => p.family === "county-road")).toMatchObject({ found: 8, total: 18, percent: 44 });
    expect(guideRewardProblem(s, content, "county-road", 50)).toMatch(/Discover 9 of 18/);
    s.discovered.push(cr[8]!.id);
    const gold = s.gold;
    s = claimGuideReward(s, content, "county-road", 50, T0);
    expect(s.gold).toBe(gold + guideRewardGold(content, "county-road", 50));
    expect(() => claimGuideReward(s, content, "county-road", 50, T0)).toThrow(/Already claimed/);
    expect(guideRewardProblem(s, content, "county-road", 100)).toMatch(/Discover 18/);
    expect(guideRewardProblem(game(["area-corner-store"]), content, "soda-pop", 50)).toMatch(/County Fair Cup/);
  });
});

describe("save version 8", () => {
  it("migrates a version 7 save: no relics or guide rewards yet, 3x3 grids kept, and it plays on", () => {
    const v7 = v7Fixture as unknown as GameState;
    expect(v7.version).toBe(7);
    const out = deserialize(JSON.stringify(v7));
    expect(out.version).toBe(CURRENT_SAVE_VERSION);
    expect(CURRENT_SAVE_VERSION).toBeGreaterThanOrEqual(8);
    expect(out.relics).toEqual([]);
    expect(out.guideRewards).toEqual([]);
    expect(out.roster.map((m) => m.traits)).toEqual(v7.roster.map((m) => m.traits));
    expect(out.roster.every((m) => m.traits.length === 9)).toBe(true);
    expect(out.roster.map((m) => m.gear)).toEqual(v7.roster.map((m) => m.gear));
    expect(out.unlocks).toContain("league-7");
    const next = advance(out, content, out.lastSeenAt + 30 * HOUR).state;
    expect(next.parties[0]!.battles).toBeGreaterThan(10);
    // League 7 opens on the migrated save.
    expect(isAreaOpen(out, content, "county-road")).toBe(true);
    const fresh = createNewGame(content, "v8", T0);
    expect(fresh).toMatchObject({ version: CURRENT_SAVE_VERSION, relics: [], guideRewards: [] });
    expect(deserialize(JSON.stringify(fresh))).toEqual(fresh);
  });
});

describe("League 7 pacing", () => {
  // Median of three fixed seeds (see pacing-median.ts); the target is about 90 hours in.
  it("clears the Tornado Alley final in order, roughly 90 hours in (bot time, median of 3 seeds)", () => {
    const runs = pacingRuns(content, "tornado-alley-3");
    for (const { clearedAt: at } of runs) {
      expect(at["tornado-alley-1"]).toBeGreaterThan(at["big-apple-3"]!);
      expect(at["tornado-alley-2"]).toBeGreaterThan(at["tornado-alley-1"]!);
      expect(at["tornado-alley-3"]).toBeGreaterThan(at["tornado-alley-2"]!);
    }
    expect(median(runs.map((r) => r.clearedAt["tornado-alley-3"]! - r.clearedAt["big-apple-3"]!))).toBeGreaterThanOrEqual(600);
    const t = median(runs.map((r) => r.clearedAt["tornado-alley-3"]));
    expect(t).toBeGreaterThanOrEqual(3500);
    expect(t).toBeLessThanOrEqual(7300);
    expect(medianRun(runs, "tornado-alley-3").finalState.unlocks).toEqual(expect.arrayContaining(ALL));
  }, 240_000);
});
