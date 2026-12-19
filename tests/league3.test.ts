import { content, rawContent } from "../src/content";
import { loadContent } from "../src/engine/data/load";
import { runBattle } from "../src/engine/battle/sim";
import { buildingCost, rosterLimit, upgradeBuilding } from "../src/engine/buildings";
import { candidatesForSpecies, fuse, fusionCandidates, fusionFinder, fusionProblem } from "../src/engine/fusion";
import { ownedMember } from "../src/engine/member";
import { dayNumber, eventsOn, featuredArea, rotationBoard } from "../src/engine/rotation";
import { deserialize, serialize } from "../src/engine/save/codec";
import { CURRENT_SAVE_VERSION } from "../src/engine/save/migrations";
import { Rng } from "../src/engine/rng";
import { simulatePlaythrough } from "../src/engine/sim/playthrough";
import { createMonster, createNewGame, type GameState, type MonsterInstance } from "../src/engine/state";
import { autoArrangeGrid, bingoMultipliers, findBingos, gridFromTraits, swapTraitSlots } from "../src/engine/traitgrid";
import { entryProblem, runTourney } from "../src/engine/tourney";
import { advance, areaBonuses, assignParty, encounterPool, isAreaOpen, partySlots } from "../src/engine/world";
import v3Fixture from "./fixtures/save-v3.json";

/** A Monday, 3pm local time. */
const T0 = new Date(2027, 0, 4, 15, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
const L3 = ["area-corner-store", "scout-party-2", "fusion-same-family", "gear-slot-1", "area-fairgrounds", "raising-care", "eggs", "ranch-buildings", "league-3"];

function game(unlocks: string[] = L3, specs: [string, number][] = []): GameState {
  const s = createNewGame(content, "league3", T0);
  s.unlocks = [...unlocks];
  const rng = Rng.fromSeed("extra");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, T0));
  for (const m of s.roster) if (!s.discovered.includes(m.species)) s.discovered.push(m.species);
  return s;
}
const sp = (id: string) => content.species.get(id)!;
const ids = (list: { id: string }[]) => list.map((x) => x.id).sort();

describe("content checks for League 3", () => {
  it("validates the fusion chart: every family pair, no same-family entries, known families", () => {
    const missing = structuredClone(rawContent);
    missing.fusionChart = missing.fusionChart.filter((e) => !(e.families.includes("road-trip") && e.families.includes("weather")));
    expect(() => loadContent(missing)).toThrow(/missing pair road-trip \+ weather/);

    const same = structuredClone(rawContent);
    same.fusionChart.push({ families: ["soda-pop", "soda-pop"], result: "soda-pop" });
    expect(() => loadContent(same)).toThrow(/same-family fusion/);

    const dup = structuredClone(rawContent);
    dup.fusionChart.push({ families: ["weather", "road-trip"], result: "road-trip" });
    expect(() => loadContent(dup)).toThrow(/duplicate pair/);

    const unknown = structuredClone(rawContent);
    unknown.fusionChart[0]!.result = "not-a-family";
    expect(() => loadContent(unknown)).toThrow(/unknown family "not-a-family"/);

    const empty = structuredClone(rawContent);
    // Every declared everyday family has monsters now, so empty one out to check the rule.
    empty.species = empty.species.filter((x) => x.family !== "laundromat");
    empty.fusionChart[0]!.result = "laundromat";
    expect(() => loadContent(empty)).toThrow(/has no monsters/);
  });

  it("validates bingo tags, element restrictions and event spawns", () => {
    const lonely = structuredClone(rawContent);
    lonely.traits.push({ id: "odd-one", name: "Odd", tags: ["odd"], effects: [], description: "x" });
    expect(() => loadContent(lonely)).toThrow(/tag "odd" has no bingo bonus/);
    lonely.bingo.push({ tag: "odd", name: "Odd", stat: "hp", bonus: 0.08 });
    expect(() => loadContent(lonely)).toThrow(/tag "odd" is on 1 trait/);

    const badElement = structuredClone(rawContent);
    badElement.tourneys.find((t) => t.id === "night-drive-derby")!.restrict!.elements!.push("plaid");
    expect(() => loadContent(badElement)).toThrow(/unknown element "plaid"/);

    const unscheduled = structuredClone(rawContent);
    const ev = (unscheduled.areas as { encounters: { event?: string; schedule?: unknown }[] }[]).flatMap((a) => a.encounters).find((e) => e.event)!;
    delete (ev as { schedule?: unknown }).schedule;
    expect(() => loadContent(unscheduled)).toThrow(/needs a schedule/);
  });

  it("fills the Road Trip family F through B and adds Weather monsters", () => {
    // Rank A (League 5) joins later behind its own unlock.
    const road = content.bundle.species.filter((s) => s.family === "road-trip" && s.unlock !== "league-5");
    const weather = content.bundle.species.filter((s) => s.family === "weather");
    expect(road.length).toBeGreaterThanOrEqual(10);
    expect(new Set(road.map((s) => s.rank))).toEqual(new Set(["F", "E", "D", "C", "B"]));
    expect(weather.length).toBeGreaterThanOrEqual(4);
    expect(road.some((s) => s.evolutions.length >= 2)).toBe(true);
  });
});

describe("League 3 unlocks", () => {
  it("opens the Route 66 Roadside and its families with league-3, the rest stop with tier 1", () => {
    const before = game(L3.filter((u) => u !== "league-3"));
    expect(isAreaOpen(before, content, "route-66")).toBe(false);
    const s = game();
    expect(isAreaOpen(s, content, "route-66")).toBe(true);
    expect(isAreaOpen(s, content, "rest-stop")).toBe(false);
    const families = new Set(encounterPool(s, content, "route-66", T0).map((e) => sp(e.species).family));
    expect(families.has("road-trip")).toBe(true);
    expect(families.has("weather")).toBe(true);
  });

  it("grants the spec'd unlocks from each Route 66 Rally tier", () => {
    const grants = (id: string) => content.tourneys.get(id)!.grants;
    expect(grants("route-66-1")).toEqual(["fusion-cross-family", "area-rest-stop", "family-ballpark"]);
    expect(grants("route-66-2")).toEqual(["trait-grid", "family-mall-arcade"]);
    expect(grants("route-66-3")).toEqual(["area-rotation", "league-4", "family-car-show"]);
    for (const id of ["route-66-1", "route-66-2", "route-66-3"]) {
      const t = content.tourneys.get(id)!;
      expect(t.teamSize).toBe(4);
      expect(t.fights).toHaveLength(4);
      for (const m of t.fights.flatMap((f) => f.team)) {
        expect(m.level).toBeGreaterThanOrEqual(22);
        expect(m.level).toBeLessThanOrEqual(38);
      }
    }
  });

  it("restricts the Night Drive Derby to Glow, Spook or Spark monsters", () => {
    const t = content.tourneys.get("night-drive-derby")!;
    expect(entryProblem(content, t, "vacancat")).toBeNull();
    expect(entryProblem(content, t, "porch-possum")).toBeNull();
    expect(entryProblem(content, t, "fizzlet")).toMatch(/Glow, Spook or Spark/);
  });
});

describe("cross-family fusion", () => {
  it("needs the unlock, then follows the chart", () => {
    const s = game(L3, [["fizzlet", 12], ["plateling", 12]]);
    const [, a, b] = s.roster as [MonsterInstance, MonsterInstance, MonsterInstance];
    expect(fusionProblem(s, content, a, b)).toMatch(/Route 66/);
    s.unlocks.push("fusion-cross-family");
    expect(fusionProblem(s, content, a, b)).toBeNull();
    // Soda Pop + Road Trip makes Road Trip; F + F makes rank E.
    expect(ids(fusionCandidates(content, a, b))).toEqual(ids(content.bundle.species.filter((x) => x.family === "road-trip" && x.rank === "E")));
  });

  it("goes one rank above the higher parent, capped at the result family's top rank", () => {
    // Soda Pop + Critters makes Critters, whose top rank is D.
    expect(ids(candidatesForSpecies(content, sp("vendroid"), sp("dumpster-duke")))).toEqual(["dumpster-duke"]);
    // C + C into Weather reaches rank B.
    const b = candidatesForSpecies(content, sp("foldzilla"), sp("gullywasher"));
    expect(b.every((x) => x.family === "weather" && x.rank === "B")).toBe(true);
    expect(b.length).toBeGreaterThan(0);
    // Order of parents doesn't matter.
    expect(ids(candidatesForSpecies(content, sp("gullywasher"), sp("foldzilla")))).toEqual(ids(b));
  });

  it("lets named recipes win, and adds family-pattern recipes as an extra choice", () => {
    expect(ids(candidatesForSpecies(content, sp("fizzlet"), sp("batt-ree")))).toEqual(["vendroid"]);
    const combo = candidatesForSpecies(content, sp("capsule"), sp("puffball"));
    expect(combo.map((x) => x.id)).toContain("flat-fizzlet");
    expect(combo.some((x) => x.family === "snack-aisle")).toBe(true);
  });

  it("passes traits down: innate first, then up to four parent traits, no repeats", () => {
    const s = game([...L3, "fusion-cross-family", "trait-grid"], [["plateling", 15], ["freshling", 15]]);
    const a = s.roster[1]!;
    const b = s.roster[2]!;
    a.traits = gridFromTraits(["cruise-control", "neon-glow", "dust-coat"]);
    b.traits = gridFromTraits(["pine-fresh", "sweet-tooth", "cruise-control"]);
    const { child } = fuse(s, content, a.uid, b.uid, "postcardinal", T0);
    expect(child.traits).toHaveLength(9);
    expect(child.traits[0]).toBe("hometown-hero");
    const traits = child.traits.filter(Boolean);
    expect(new Set(traits).size).toBe(traits.length);
    expect(traits).toHaveLength(5);
    for (const t of traits.slice(1)) expect(["cruise-control", "neon-glow", "dust-coat", "pine-fresh", "sweet-tooth"]).toContain(t);
    // Deterministic for the same state.
    expect(fuse(s, content, a.uid, b.uid, "postcardinal", T0).child).toEqual(child);
  });
});

describe("fusion finder", () => {
  it("lists owned pairs that can make a discovered target, usable pairs first", () => {
    const s = game([...L3, "fusion-cross-family"], [["fizzlet", 12], ["plateling", 12], ["capsule", 12], ["freshling", 5], ["gnomelet", 12]]);
    expect(fusionFinder(s, content, "spoonie")).toEqual([]);
    s.discovered.push("spoonie");
    const pairs = fusionFinder(s, content, "spoonie");
    const byUid = new Map(s.roster.map((m) => [m.uid, m.species]));
    const named = pairs.map((p) => [byUid.get(p.a), byUid.get(p.b)].sort().join("+"));
    expect(named).toContain("fizzlet+plateling");
    expect(named).toContain("capsule+plateling");
    // The level-5 freshling can make it too, but not yet.
    const late = pairs.find((p) => [byUid.get(p.a), byUid.get(p.b)].includes("freshling"))!;
    expect(late.problem).toMatch(/level/);
    expect(pairs.findIndex((p) => p.problem)).toBeGreaterThan(pairs.findIndex((p) => !p.problem));
    for (const p of pairs) {
      const a = s.roster.find((m) => m.uid === p.a)!;
      const b = s.roster.find((m) => m.uid === p.b)!;
      expect(fusionCandidates(content, a, b).map((c) => c.id)).toContain("spoonie");
    }
  });
});

describe("trait grid", () => {
  const road: [string, string, string] = ["cruise-control", "pine-fresh", "neon-glow"];

  it("detects bingos in rows, columns and both diagonals", () => {
    const row = gridFromTraits([...road]);
    expect(findBingos(content, row).map((b) => [b.tag, b.line.join("")])).toEqual([["road", "012"]]);

    const col = gridFromTraits([]);
    [col[1], col[4], col[7]] = road;
    expect(findBingos(content, col).map((b) => b.line.join(""))).toEqual(["147"]);

    const diag = gridFromTraits([]);
    [diag[0], diag[4], diag[8]] = road;
    expect(findBingos(content, diag).map((b) => b.line.join(""))).toEqual(["048"]);

    const anti = gridFromTraits([]);
    [anti[2], anti[4], anti[6]] = road;
    expect(findBingos(content, anti).map((b) => b.line.join(""))).toEqual(["246"]);

    const none = gridFromTraits(["cruise-control", "pine-fresh", "carbonated"]);
    expect(findBingos(content, none)).toEqual([]);
  });

  it("scores a line once per shared tag and adds bonuses up", () => {
    // Cruise Control, Night Owl and Unflappable all carry "mind".
    const g = gridFromTraits(["cruise-control", "night-owl", "unflappable"]);
    expect(findBingos(content, g).map((b) => b.tag)).toEqual(["mind"]);
    expect(bingoMultipliers(content, g)).toEqual({ wis: 1.08 });
    // Row 0 and column 0 both line up "road".
    const two = gridFromTraits(["cruise-control", "pine-fresh", "neon-glow"]);
    two[3] = "full-tank";
    two[6] = "souvenir-hoarder";
    expect(findBingos(content, two)).toHaveLength(2);
    expect(bingoMultipliers(content, two).agi).toBeCloseTo(1.16);
  });

  it("applies bingo bonuses in battle once the grid is unlocked", () => {
    const s = game(L3, [["toll-troll", 30]]);
    const m = s.roster[1]!;
    m.traits = gridFromTraits(["full-tank", "sweet-tooth", "prize-winner"]);
    expect(ownedMember(s, content, m).statBonus).toBeUndefined();
    s.unlocks.push("trait-grid");
    expect(ownedMember(s, content, m).statBonus).toEqual({ hp: 1.08 });
    const maxHp = (state: GameState) =>
      runBattle(content, { seed: 1, log: false, teams: [{ name: "A", members: [ownedMember(state, content, m)] }, { name: "B", members: [{ species: "puffball", level: 1 }] }] })
        .teams[0][0]!.maxHp;
    const plain = maxHp({ ...s, unlocks: L3 });
    expect(maxHp(s)).toBe(Math.round(plain * 1.08));
  });

  it("lets the player swap two slots once unlocked, and auto-arrange for bingos", () => {
    const s = game(L3, [["plateling", 20]]);
    const uid = s.roster[1]!.uid;
    s.roster[1]!.traits = gridFromTraits(["cruise-control", "pine-fresh", "carbonated", "neon-glow"]);
    expect(() => swapTraitSlots(s, uid, 2, 3)).toThrow(/Route 66/);
    s.unlocks.push("trait-grid");
    const swapped = swapTraitSlots(s, uid, 2, 3);
    expect(swapped.roster[1]!.traits.slice(0, 4)).toEqual(["cruise-control", "pine-fresh", "neon-glow", "carbonated"]);
    expect(findBingos(content, swapped.roster[1]!.traits)).toHaveLength(1);
    expect(s.roster[1]!.traits[2]).toBe("carbonated");
    expect(swapTraitSlots(s, uid, 0, 8).roster[1]!.traits[8]).toBe("cruise-control");
    expect(() => swapTraitSlots(s, uid, 0, 9)).toThrow(/slot/);
    const auto = autoArrangeGrid(s, content, uid);
    expect(findBingos(content, auto.roster[1]!.traits)).toHaveLength(1);
    expect(auto.roster[1]!.traits.filter(Boolean).sort()).toEqual(s.roster[1]!.traits.filter(Boolean).sort());
  });

  it("puts evolution traits in the first empty slot", () => {
    const s = game([...L3, "raising-care"], [["tumblewisp", 15]]);
    const m = s.roster[1]!;
    m.care.fitness = 80;
    const after = advance(s, content, T0 + HOUR + 1).state.roster[1]!;
    expect(after.species).toBe("dust-devilkin");
    expect(after.traits.slice(0, 3)).toEqual(["dust-coat", "static-charged", null]);
  });
});

describe("area rotation board", () => {
  const all = [...L3, "area-rest-stop", "area-rotation"];

  it("features one open area per calendar day, the same all day long", () => {
    const s = game(all);
    const morning = new Date(2027, 0, 4, 0, 5);
    const night = new Date(2027, 0, 4, 23, 55);
    expect(featuredArea(s, content, morning)).toBe(featuredArea(s, content, night));
    const open = content.bundle.areas.filter((a) => isAreaOpen(s, content, a.id)).map((a) => a.id);
    const week = Array.from({ length: open.length }, (_, i) => featuredArea(s, content, new Date(2027, 0, 4 + i, 12)));
    expect(new Set(week)).toEqual(new Set(open));
    expect(featuredArea(s, content, new Date(2027, 0, 4 + open.length, 12))).toBe(week[0]);
    expect(dayNumber(new Date(2027, 0, 5, 1))).toBe(dayNumber(new Date(2027, 0, 4, 23)) + 1);
    expect(featuredArea(game(L3), content, morning)).toBeNull();
  });

  it("shows today plus six days with each day's event spawns", () => {
    const s = game(all);
    const board = rotationBoard(s, content, T0);
    expect(board).toHaveLength(7);
    expect(new Date(board[0]!.date).getDate()).toBe(4);
    expect(new Date(board[6]!.date).getDate()).toBe(10);
    for (const d of board) expect(d.featured).toBe(featuredArea(s, content, new Date(d.date)));
    // Tuesday brings the dust storm, Friday the neon nights.
    expect(eventsOn(content, new Date(2027, 0, 5)).map((e) => e.event)).toContain("Dust Storm Warning");
    expect(eventsOn(content, new Date(2027, 0, 8)).map((e) => e.event)).toContain("Neon Nights");
    expect(eventsOn(content, new Date(2027, 0, 4)).map((e) => e.event)).not.toContain("Neon Nights");
  });

  it("only rolls event spawns once the board is unlocked", () => {
    const tuesday = new Date(2027, 0, 5, 14).getTime();
    const has = (s: GameState) => encounterPool(s, content, "rest-stop", tuesday).some((e) => e.species === "haboomer");
    expect(has(game([...L3, "area-rest-stop"]))).toBe(false);
    expect(has(game(all))).toBe(true);
  });

  it("gives the featured area more rare spawns, +25% XP and double drop chance", () => {
    const s = game(all);
    const day = new Date(2027, 0, 4, 12);
    const featured = featuredArea(s, content, day)!;
    const other = content.bundle.areas.find((a) => a.id !== featured)!.id;
    expect(areaBonuses(s, content, featured, day.getTime())).toEqual({ featured: true, xp: 1.25, drops: 2, rare: 3 });
    expect(areaBonuses(s, content, other, day.getTime())).toEqual({ featured: false, xp: 1, drops: 1, rare: 1 });
    const plain = encounterPool(game([...L3, "area-rest-stop"]), content, featured, day.getTime());
    const boosted = encounterPool(s, content, featured, day.getTime());
    for (const e of plain) {
      const b = boosted.find((x) => x.species === e.species && x.levels[0] === e.levels[0])!;
      expect(b.weight).toBe(e.weight <= 5 ? e.weight * 3 : e.weight);
    }
  });

  it("doubles drops in practice over a day of idle battles", () => {
    const day = new Date(2027, 0, 4, 9).getTime();
    const run = (unlocks: string[]) => {
      let s = game(unlocks, [["roadside-rex", 60], ["haboomer", 60], ["twine-titan", 60]]);
      s.lastSeenAt = day;
      const featured = featuredArea(game(all), content, new Date(day))!;
      s = assignParty(s, content, featured, s.roster.slice(1).map((m) => m.uid), day);
      const out = advance(s, content, day + 8 * HOUR).summary;
      return Object.values(out.items).reduce((a, n) => a + n, 0) / out.wins;
    };
    expect(run(all) / run([...L3, "area-rest-stop"])).toBeGreaterThan(1.5);
  });
});

describe("gold sinks", () => {
  it("adds barn levels 4 and 5 and an Expansion Permit for a third party", () => {
    const s = game([...L3]);
    s.gold = 1_000_000;
    s.buildings.barn = 3;
    expect(buildingCost(s, "barn")).toBe(18000);
    let t = upgradeBuilding(s, "barn", T0);
    t = upgradeBuilding(t, "barn", T0);
    expect(rosterLimit(t)).toBe(80);
    expect(t.gold).toBe(1_000_000 - 18000 - 32000);
    expect(partySlots(t)).toBe(2);
    expect(buildingCost(t, "permit")).toBe(25000);
    t = upgradeBuilding(t, "permit", T0);
    expect(partySlots(t)).toBe(3);
    t.roster.push(...game(L3, [["plateling", 20], ["freshling", 20], ["ice-pip", 20]]).roster.slice(1).map((m, i) => ({ ...m, uid: `x${i}` })));
    t = assignParty(t, content, "cul-de-sac", ["x0"], T0);
    t = assignParty(t, content, "corner-store", ["x1"], T0);
    t = assignParty(t, content, "route-66", ["x2"], T0);
    expect(t.parties).toHaveLength(3);
    expect(() => upgradeBuilding({ ...s, unlocks: L3.filter((u) => u !== "league-3") }, "permit", T0)).toThrow(/for sale/);
  });
});

describe("save version 4", () => {
  it("migrates a version 3 save: traits become 3x3 grids and the permit starts at 0", () => {
    const v3 = structuredClone(v3Fixture) as unknown as Record<string, unknown> & { roster: { traits: string[]; species: string }[] };
    expect(v3.version).toBe(3);
    const out = deserialize(JSON.stringify(v3));
    expect(out.version).toBe(CURRENT_SAVE_VERSION);
    expect(out.buildings).toEqual({ ...(v3.buildings as object), permit: 0, workshop: 0, camper: 0 });
    out.roster.forEach((m, i) => {
      expect(m.traits).toHaveLength(9);
      const old = [...new Set(v3.roster[i]!.traits)];
      expect(m.traits.slice(0, old.length)).toEqual(old);
      expect(m.traits.slice(old.length).every((t) => t === null)).toBe(true);
    });
    expect(out.roster.map((m) => m.species)).toEqual(v3.roster.map((m) => m.species));
    expect(out.gold).toBe(v3.gold);
    // League 3 was already granted in this save, so Route 66 is open right away and play continues.
    expect(isAreaOpen(out, content, "route-66")).toBe(true);
    const later = advance(out, content, out.lastSeenAt + HOUR).state;
    expect(later.parties[0]!.battles).toBeGreaterThan(out.parties[0]!.battles);
    expect(deserialize(serialize(later))).toEqual(later);
    const team = later.roster.slice(0, 4).map((m) => m.uid);
    expect(() => runTourney(later, content, "route-66-1", team, later.lastSeenAt)).not.toThrow();
  });
});

describe("League 3 pacing", () => {
  it("clears the Route 66 Rally final in about 12 to 16 hours, using cross-family fusion", () => {
    const r = simulatePlaythrough(content, "pacing-test", 1500);
    const at = r.clearedAt;
    expect(at["county-fair-3"]).toBeLessThanOrEqual(540);
    expect(at["route-66-1"]).toBeGreaterThan(at["county-fair-3"]!);
    expect(at["route-66-2"]).toBeGreaterThan(at["route-66-1"]!);
    expect(at["route-66-3"]).toBeGreaterThan(at["route-66-2"]!);
    expect(at["route-66-3"]).toBeGreaterThanOrEqual(600);
    expect(at["route-66-3"]).toBeLessThanOrEqual(1080);
    expect(r.fusions.length).toBeGreaterThan(0);
    expect(r.finalState.unlocks).toContain("league-4");
  });
});

describe("review fixes", () => {
  it("only inherits parent traits once the trait grid is unlocked", () => {
    // Fizzlet (Carbonated) + Capsule fuse into a Soda Pop child; parents' traits must not carry before the grid.
    const before = game(["fusion-same-family"], [["fizzlet", 12], ["capsule", 12]]);
    const [, a, b] = before.roster;
    const child = fusionCandidates(content, a!, b!)[0]!;
    const innate = new Set(child.innateTraits);
    const locked = fuse(before, content, a!.uid, b!.uid, child.id, T0).child;
    expect(locked.traits.filter((t) => t !== null && !innate.has(t))).toEqual([]);
  });
});
