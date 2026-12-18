import { content } from "../src/content";
import { runBattle } from "../src/engine/battle/sim";
import { xpToNext } from "../src/engine/leveling";
import { BUILDINGS, buildingCost, incubatorSlots, rosterLimit, upgradeBuilding } from "../src/engine/buildings";
import { AUTO_FEED_AT, CARE_TICK_MS, feedMonster, playWith, toggleAutoFeed, trainMonster } from "../src/engine/care";
import { HATCH_POTENTIAL_MIN, placeEgg } from "../src/engine/eggs";
import { conditionMet, evolutionBranches, toggleHoldEvolution, tryEvolve } from "../src/engine/evolution";
import { deserialize, serialize } from "../src/engine/save/codec";
import { CURRENT_SAVE_VERSION, migrate } from "../src/engine/save/migrations";
import { buyItem, shopPrice } from "../src/engine/shop";
import { Rng } from "../src/engine/rng";
import { careMultiplier, createMonster, createNewGame, toMember, type GameState } from "../src/engine/state";
import { runTourney, teamProblem } from "../src/engine/tourney";
import { simulatePlaythrough } from "../src/engine/sim/playthrough";
import { ENCOUNTER_MS, OFFLINE_CAP_MS, advance, assignParty, nextEventAt } from "../src/engine/world";
import v2Fixture from "./fixtures/save-v2.json";

/** A Monday, 3pm local time. */
const T0 = new Date(2027, 0, 4, 15, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;

function game(unlocks: string[] = ["raising-care"], specs: [string, number][] = []): GameState {
  const s = createNewGame(content, "raise", T0);
  s.unlocks = [...unlocks];
  const rng = Rng.fromSeed("extra");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, T0));
  return s;
}

describe("care decay", () => {
  it("does nothing before raising unlocks", () => {
    const s = game([]);
    const out = advance(s, content, T0 + 5 * HOUR).state;
    expect(out.roster[0]!.care).toEqual({ food: 50, mood: 50, discipline: 50, fitness: 50 });
  });

  it("decays food, mood and fitness every hour while discipline holds", () => {
    const s = game();
    const out = advance(s, content, T0 + 3 * HOUR).state;
    expect(out.roster[0]!.care).toEqual({ food: 38, mood: 44, discipline: 50, fitness: 47 });
  });

  it("clamps at 0 and is capped like other offline progress", () => {
    let s = game();
    s.settings.autoFeed = false;
    s.roster[0]!.care = { food: 10, mood: 3, discipline: 100, fitness: 2 };
    s = advance(s, content, T0 + 5 * 24 * HOUR).state;
    expect(s.roster[0]!.care).toEqual({ food: 0, mood: 0, discipline: 100, fitness: 0 });
    // Only the 8-hour cap's worth of ticks ran, not 72 hours' worth.
    let t = game();
    t.settings.autoFeed = false;
    t.roster[0]!.care.food = 80;
    t = advance(t, content, T0 + 3 * 24 * HOUR).state;
    // 8 or 9 hourly ticks fit in the 8-hour window depending on phase.
    expect(t.roster[0]!.care.food).toBeGreaterThanOrEqual(80 - 4 * (OFFLINE_CAP_MS / HOUR + 1));
  });

  it("gives the same result offline in one step as online hour by hour", () => {
    const s = game();
    const once = advance(s, content, T0 + 6 * HOUR + 5).state;
    let many = s;
    for (let i = 1; i <= 6 * 6; i++) many = advance(many, content, T0 + i * 10 * 60_000).state;
    many = advance(many, content, T0 + 6 * HOUR + 5).state;
    expect(many.roster).toEqual(once.roster);
  });

  it("makes party members hungrier but fitter", () => {
    let s = game();
    s = assignParty(s, content, "cul-de-sac", [s.roster[0]!.uid], T0);
    s = advance(s, content, T0 + 2 * HOUR).state;
    expect(s.roster[0]!.care.food).toBe(38);
    expect(s.roster[0]!.care.fitness).toBe(52);
  });

  it("auto-feeds hungry monsters a Ranch Kibble from the bag, and can be turned off", () => {
    let s = game();
    s.roster[0]!.care.food = AUTO_FEED_AT + 2;
    s.inventory = { kibble: 1 };
    const { state, summary } = advance(s, content, T0 + CARE_TICK_MS);
    expect(summary.autoFed).toBe(1);
    expect(state.inventory.kibble).toBeUndefined();
    expect(state.roster[0]!.care.food).toBe(AUTO_FEED_AT - 2 + 30);
    s = toggleAutoFeed(s);
    expect(advance(s, content, T0 + CARE_TICK_MS).state.inventory.kibble).toBe(1);
  });

  it("schedules the next care tick for the live loop", () => {
    expect(nextEventAt(game([]))).toBe(Infinity);
    expect(nextEventAt(game())).toBe(T0 + CARE_TICK_MS);
  });
});

describe("feed, play and train", () => {
  it("need raising to be unlocked", () => {
    const s = game([]);
    expect(() => playWith(s, content, s.roster[0]!.uid, T0)).toThrow(/unlocks/);
  });

  it("feeding uses up the food and applies its care effects", () => {
    let s = game();
    s.inventory = { "root-beer-float": 1 };
    const uid = s.roster[0]!.uid;
    s = feedMonster(s, content, uid, "root-beer-float", T0);
    expect(s.roster[0]!.care).toEqual({ food: 65, mood: 70, discipline: 44, fitness: 48 });
    expect(s.inventory["root-beer-float"]).toBeUndefined();
    expect(() => feedMonster(s, content, uid, "root-beer-float", T0)).toThrow(/don't have/);
    expect(() => feedMonster({ ...s, inventory: { "bottle-cap": 1 } }, content, uid, "bottle-cap", T0)).toThrow(/isn't food/);
  });

  it("play and train have 10-minute cooldowns", () => {
    let s = game();
    const uid = s.roster[0]!.uid;
    s = playWith(s, content, uid, T0);
    expect(s.roster[0]!.care.mood).toBe(65);
    expect(() => playWith(s, content, uid, T0 + 5 * 60_000)).toThrow(/5 min/);
    s = trainMonster(s, content, uid, T0);
    expect(s.roster[0]!.care).toMatchObject({ fitness: 62, discipline: 56, food: 39 });
    expect(() => trainMonster(s, content, uid, T0 + 60_000)).toThrow(/sore/);
    s = playWith(s, content, uid, T0 + 10 * 60_000);
    s = trainMonster(s, content, uid, T0 + 10 * 60_000);
    expect(s.roster[0]!.care.mood).toBe(80);
  });

  it("clamps care at 100", () => {
    let s = game();
    s.inventory = { "root-beer-float": 5 };
    for (let i = 0; i < 5; i++) s = feedMonster(s, content, s.roster[0]!.uid, "root-beer-float", T0);
    expect(s.roster[0]!.care.mood).toBe(100);
    expect(s.roster[0]!.care.food).toBe(100);
  });
});

describe("care in battle", () => {
  it("gives +5% when well cared for and -10% when hungry", () => {
    expect(careMultiplier({ food: 80, mood: 80, discipline: 70, fitness: 60 })).toBe(1.05);
    expect(careMultiplier({ food: 50, mood: 50, discipline: 50, fitness: 50 })).toBe(1);
    expect(careMultiplier({ food: 10, mood: 100, discipline: 100, fitness: 100 })).toBe(0.9);
  });

  it("only applies once raising is unlocked, through the battle stat multiplier", () => {
    const s = game();
    const m = s.roster[0]!;
    m.care = { food: 100, mood: 100, discipline: 100, fitness: 100 };
    expect(toMember(m).statMult).toBeUndefined();
    expect(toMember(m, true).statMult).toBe(1.05);
    const hp = (statMult?: number) => {
      const r = runBattle(content, { seed: 1, log: true, teams: [{ name: "A", members: [{ species: "fizzlet", level: 10, statMult }] }, { name: "B", members: [{ species: "fizzlet", level: 10 }] }] });
      const start = r.log[0]!;
      if (start.t !== "start") throw new Error("no start");
      return start.combatants[0]!.maxHp;
    };
    expect(hp(0.9)).toBeLessThan(hp());
    expect(hp(1.05)).toBeGreaterThan(hp());
  });
});

describe("evolution", () => {
  it("checks every condition type", () => {
    const s = game(["raising-care"], [["fizzlet", 12]]);
    const m = s.roster[1]!;
    m.battlesWon = 5;
    m.gear = [{ id: "g-test", item: "bendy-straw", level: 0, charms: [] }, null];
    m.care.mood = 20;
    expect(conditionMet(s, m, { type: "level", min: 12 }, T0)).toBe(true);
    expect(conditionMet(s, m, { type: "level", min: 13 }, T0)).toBe(false);
    expect(conditionMet(s, m, { type: "care", stat: "mood", min: 0, max: 30 }, T0)).toBe(true);
    expect(conditionMet(s, m, { type: "care", stat: "mood", min: 60 }, T0)).toBe(false);
    expect(conditionMet(s, m, { type: "wins", min: 5 }, T0)).toBe(true);
    expect(conditionMet(s, m, { type: "wins", min: 6 }, T0)).toBe(false);
    expect(conditionMet(s, m, { type: "holding", item: "bendy-straw" }, T0)).toBe(true);
    expect(conditionMet(s, m, { type: "holding", item: "foil-cape" }, T0)).toBe(false);
    const night = { type: "time-of-day" as const, fromHour: 21, toHour: 5 };
    expect(conditionMet(s, m, night, new Date(2027, 0, 4, 23).getTime())).toBe(true);
    expect(conditionMet(s, m, night, new Date(2027, 0, 4, 2).getTime())).toBe(true);
    expect(conditionMet(s, m, night, new Date(2027, 0, 4, 12).getTime())).toBe(false);
    expect(conditionMet(s, m, { type: "unlocked", key: "raising-care" }, T0)).toBe(true);
    expect(conditionMet(s, m, { type: "unlocked", key: "eggs" }, T0)).toBe(false);
  });

  it("evolves on care change and keeps level, plus, potentials and skills", () => {
    let s = game(["raising-care"], [["gnomelet", 12]]);
    const m = s.roster[1]!;
    m.plus = 2;
    m.skills.push("crunch");
    const before = structuredClone(m);
    s = trainMonster(s, content, m.uid, T0);
    expect(s.roster[1]!.species).toBe("gnomelet"); // discipline 56
    s = trainMonster(s, content, m.uid, T0 + 10 * 60_000);
    const after = s.roster[1]!;
    expect(after.species).toBe("gnome-guard");
    expect(after.level).toBe(before.level);
    expect(after.plus).toBe(2);
    expect(after.potentials).toEqual(before.potentials);
    expect(after.skills).toEqual(expect.arrayContaining(before.skills));
    expect(after.skills).toContain("duct-tape-wrap");
    expect(s.discovered).toContain("gnome-guard");
    expect(s.feed[0]!.text).toMatch(/evolved into Gnome Guard/);
  });

  it("picks the first listed branch when several qualify and gains innate traits", () => {
    const s = game(["raising-care"], [["gnomelet", 12]]);
    const m = s.roster[1]!;
    m.care.discipline = 80;
    const late = new Date(2027, 0, 4, 23).getTime();
    expect(evolutionBranches(s, content, m, late).filter((b) => b.ready).map((b) => b.to)).toEqual(["gnome-guard", "toadstool-tenant"]);
    expect(tryEvolve(s, content, m, late)?.to).toBe("gnome-guard");
    const t = game(["raising-care"], [["gnomelet", 12]]);
    expect(tryEvolve(t, content, t.roster[1]!, late)?.to).toBe("toadstool-tenant");
    expect(t.roster[1]!.traits).toContain("nocturnal");
  });

  it("evolves by wins, holding an item and level-up in the idle loop", () => {
    const s = game(["raising-care"], [["snapper", 12], ["flat-fizzlet", 20], ["fizzlet", 14]]);
    const [, snap, flat, fizz] = s.roster;
    snap!.battlesWon = 119;
    expect(tryEvolve(s, content, snap!, T0)).toBeNull();
    snap!.battlesWon = 120;
    expect(tryEvolve(s, content, snap!, T0)?.to).toBe("slingshot");
    flat!.gear = [null, { id: "g-test", item: "bendy-straw", level: 0, charms: [] }];
    expect(tryEvolve(s, content, flat!, T0)?.to).toBe("soda-fountain");
    // Fizzlet with high mood evolves into Root Bear as soon as it reaches level 15 while out training.
    fizz!.care.mood = 90;
    fizz!.xp = xpToNext(14) - 1;
    const { state, summary } = advance(assignParty(s, content, "cul-de-sac", [fizz!.uid], T0), content, T0 + 2 * ENCOUNTER_MS);
    expect(summary.evolutions.map((e) => e.to)).toContain("root-bear");
    expect(state.roster.find((r) => r.uid === fizz!.uid)!.species).toBe("root-bear");
  });

  it("does nothing before raising unlocks or while held", () => {
    let s = game([], [["snapper", 12]]);
    s.roster[1]!.battlesWon = 500;
    expect(tryEvolve(s, content, s.roster[1]!, T0)).toBeNull();
    s.unlocks = ["raising-care"];
    s = toggleHoldEvolution(s, s.roster[1]!.uid);
    expect(tryEvolve(s, content, s.roster[1]!, T0)).toBeNull();
    s = toggleHoldEvolution(s, s.roster[1]!.uid);
    expect(tryEvolve(s, content, s.roster[1]!, T0)?.to).toBe("slingshot");
  });

  it("counts battles won in parties and tourneys", () => {
    let s = game([], [["root-bear", 20], ["grape-ape", 20]]);
    const team = [s.roster[1]!.uid, s.roster[2]!.uid];
    const { state, run } = runTourney(s, content, "backyard-brawl-1", team, T0);
    expect(run.won).toBe(true);
    expect(state.roster[1]!.battlesWon).toBe(3);
    s = assignParty(state, content, "cul-de-sac", [team[0]!], T0);
    s = advance(s, content, T0 + 10 * ENCOUNTER_MS).state;
    expect(s.roster[1]!.battlesWon).toBeGreaterThan(5);
  });

  it("gives every original F and E species a branch into a higher-rank form", () => {
    const ranks = ["F", "E", "D", "C"];
    const originals = ["fizzlet", "capsule", "puffball", "crumbsy", "twisttie", "snapper", "gnomelet", "wishpuff", "porch-possum",
      "flat-fizzlet", "cream-sodapup", "pretzel-knot", "cereal-sprite", "batt-ree", "menumoth", "sprinkler-squid", "firefly-jar", "trashbandit"];
    for (const sp of originals.map((id) => content.species.get(id)!)) {
      expect(sp.evolutions.length, sp.id).toBeGreaterThan(0);
      for (const e of sp.evolutions) {
        const to = content.species.get(e.to)!;
        expect(ranks.indexOf(to.rank), `${sp.id} -> ${to.id}`).toBeGreaterThan(ranks.indexOf(sp.rank));
      }
    }
  });
});

describe("eggs and incubator", () => {
  const eggGame = () => {
    const s = game(["raising-care", "eggs"]);
    s.inventory = { "blue-ribbon-egg": 2, "cooler-egg": 1 };
    return s;
  };

  it("needs the eggs unlock and a free slot", () => {
    const locked = { ...eggGame(), unlocks: [] };
    expect(() => placeEgg(locked, content, "blue-ribbon-egg", T0)).toThrow(/unlocks/);
    let s = placeEgg(eggGame(), content, "blue-ribbon-egg", T0);
    expect(s.incubator).toHaveLength(1);
    expect(s.inventory["blue-ribbon-egg"]).toBe(1);
    expect(() => placeEgg(s, content, "cooler-egg", T0)).toThrow(/full/);
    expect(() => placeEgg(s, content, "kibble", T0)).toThrow(/isn't an egg/);
    s = { ...s, buildings: { ...s.buildings, incubator: 1 } };
    expect(incubatorSlots(s)).toBe(2);
    s = placeEgg(s, content, "cooler-egg", T0);
    expect(s.incubator).toHaveLength(2);
  });

  it("hatches online once the timer runs out", () => {
    const s = placeEgg(eggGame(), content, "blue-ribbon-egg", T0);
    expect(nextEventAt(s)).toBe(T0 + 20 * 60_000);
    expect(advance(s, content, T0 + 19 * 60_000).state.roster).toHaveLength(1);
    const { state, summary } = advance(s, content, T0 + 20 * 60_000);
    expect(state.roster).toHaveLength(2);
    expect(state.incubator).toHaveLength(0);
    const baby = state.roster[1]!;
    expect(summary.hatched).toEqual([{ uid: baby.uid, species: baby.species }]);
    expect(["ribbonette", "corndoggle", "squealbert", "funnelfluff"]).toContain(baby.species);
    expect(baby.level).toBe(1);
    expect(Math.min(...Object.values(baby.potentials))).toBeGreaterThanOrEqual(HATCH_POTENTIAL_MIN);
    expect(state.discovered).toContain(baby.species);
  });

  it("hatches while offline, and waits when the barn is full", () => {
    const s = placeEgg(eggGame(), content, "cooler-egg", T0);
    expect(advance(s, content, T0 + 3 * 24 * HOUR).state.roster).toHaveLength(2);
    const full = structuredClone(s);
    const rng = Rng.fromSeed("fill");
    while (full.roster.length < rosterLimit(full)) full.roster.push(createMonster(full, content, "puffball", 1, rng, T0));
    const waited = advance(full, content, T0 + 2 * HOUR).state;
    expect(waited.incubator).toHaveLength(1);
    expect(nextEventAt({ ...waited, unlocks: [] })).toBe(Infinity);
    waited.roster.pop();
    expect(advance(waited, content, T0 + 2 * HOUR + 1000).state.incubator).toHaveLength(0);
  });

  it("drops from dens only after eggs unlock and from tourney first clears", () => {
    let s = game(["area-corner-store", "scout-party-2", "fusion-same-family", "gear-slot-1", "area-fairgrounds", "family-hometown", "raising-care"], [["root-bear", 30], ["grape-ape", 30], ["jerky-drake", 30]]);
    const team = s.roster.slice(1).map((m) => m.uid);
    const { state, run } = runTourney(s, content, "county-fair-2", team, T0);
    expect(run.won).toBe(true);
    expect(run.items).toEqual([{ item: "blue-ribbon-egg", count: 1 }]);
    expect(state.inventory["blue-ribbon-egg"]).toBe(1);
    expect(state.unlocks).toContain("eggs");
    // Fairgrounds den: about 0.6% a win; a long stay finds some eggs only once eggs are open.
    s = assignParty(state, content, "fairgrounds", team, T0);
    const found = advance(s, content, T0 + OFFLINE_CAP_MS).summary.items;
    expect((found["fairground-egg"] ?? 0) + (found["cooler-egg"] ?? 0)).toBeGreaterThan(0);
    const noEggs = { ...s, unlocks: s.unlocks.filter((u) => u !== "eggs") };
    const none = advance(noEggs, content, T0 + OFFLINE_CAP_MS).summary.items;
    expect(none["fairground-egg"] ?? 0).toBe(0);
  });
});

describe("shop and buildings", () => {
  it("sells food and bait for gold once raising unlocks", () => {
    let s = game([]);
    s.gold = 1000;
    expect(() => buyItem(s, content, "kibble")).toThrow(/Shop opens/);
    s.unlocks = ["raising-care"];
    s = buyItem(s, content, "corn-dog", 3);
    expect(s.inventory["corn-dog"]).toBe(3);
    expect(s.gold).toBe(1000 - 60);
    s = buyItem(s, content, "half-a-sandwich");
    expect(s.inventory["half-a-sandwich"]).toBe(3);
    expect(() => buyItem({ ...s, gold: 1 }, content, "trail-mix")).toThrow(/need/);
    expect(() => buyItem(s, content, "bottle-cap")).toThrow(/isn't sold/);
  });

  it("costs escalate per level and stop at the max", () => {
    let s = game(["raising-care"]);
    s.gold = 300_000;
    expect(() => upgradeBuilding(s, "barn", T0)).toThrow(/unlock/);
    s.unlocks.push("ranch-buildings");
    expect(() => upgradeBuilding(s, "permit", T0)).toThrow(/for sale/);
    s.unlocks.push("league-3");
    expect(() => upgradeBuilding(s, "workshop", T0)).toThrow(/for sale/);
    s.unlocks.push("gear-crafting");
    expect(() => upgradeBuilding(s, "camper", T0)).toThrow(/for sale/);
    s.unlocks.push("expeditions");
    for (const b of BUILDINGS) {
      const costs: number[] = [];
      let cost = buildingCost(s, b.id);
      while (cost !== null) {
        costs.push(cost);
        s = upgradeBuilding(s, b.id, T0);
        cost = buildingCost(s, b.id);
      }
      expect(costs).toEqual([...costs].sort((x, y) => x - y));
      expect(costs).toHaveLength(b.costs.length);
      expect(() => upgradeBuilding(s, b.id, T0)).toThrow(/fully/);
    }
    expect(s.buildings).toEqual({ barn: 5, incubator: 3, kitchen: 3, permit: 1, workshop: 3, camper: 1 });
    expect(s.gold).toBe(300_000 - BUILDINGS.flatMap((b) => b.costs).reduce((a, c) => a + c, 0));
    expect(() => upgradeBuilding({ ...game(["ranch-buildings"]), gold: 0 }, "barn", T0)).toThrow(/need/);
  });

  it("barn raises the roster limit, incubator adds slots, kitchen cuts food prices and boosts food", () => {
    const s = game(["raising-care", "ranch-buildings"]);
    expect(rosterLimit(s)).toBe(30);
    expect(incubatorSlots(s)).toBe(1);
    const built = { ...s, buildings: { barn: 3, incubator: 2, kitchen: 2, permit: 0, workshop: 0, camper: 0 } };
    expect(rosterLimit(built)).toBe(60);
    expect(incubatorSlots(built)).toBe(3);
    const kibble = content.items.get("kibble")!;
    const bait = content.items.get("half-a-sandwich")!;
    expect(shopPrice(built, kibble)).toBeLessThan(shopPrice(s, kibble));
    expect(shopPrice(built, bait)).toBe(shopPrice(s, bait));
    built.inventory = { kibble: 1 };
    s.inventory = { kibble: 1 };
    const uid = s.roster[0]!.uid;
    const plain = feedMonster(s, content, uid, "kibble", T0).roster[0]!.care.food;
    const boosted = feedMonster(built, content, uid, "kibble", T0).roster[0]!.care.food;
    expect(boosted).toBeGreaterThan(plain);
  });
});

describe("tourney rules", () => {
  it("enforces family-only rules generically and keeps the tiny rule working", () => {
    const s = game(["eggs", "area-corner-store"], [["puffball", 15], ["fizzlet", 15], ["pretzel-knot", 15], ["root-bear", 15]]);
    const cup = content.tourneys.get("concession-classic")!;
    const [, puff, fizz, pretzel, bear] = s.roster;
    expect(teamProblem(s, content, cup, [puff!.uid, pretzel!.uid])).toBeNull();
    expect(teamProblem(s, content, cup, [puff!.uid, fizz!.uid])).toMatch(/Only Snack Aisle monsters/);
    const picnic = content.tourneys.get("picnic-cup")!;
    expect(teamProblem(s, content, picnic, [fizz!.uid])).toBeNull();
    expect(teamProblem(s, content, picnic, [bear!.uid])).toMatch(/tiny/);
  });
});

describe("save version 3", () => {
  it("migrates a version 2 save", () => {
    const v2 = structuredClone(v2Fixture) as Record<string, unknown>;
    expect(v2.version).toBe(2);
    const out = deserialize(JSON.stringify(v2));
    expect(out.version).toBe(CURRENT_SAVE_VERSION);
    expect(out.buildings).toEqual({ barn: 0, incubator: 0, kitchen: 0, permit: 0, workshop: 0, camper: 0 });
    expect(out.incubator).toEqual([]);
    expect(out.settings.autoFeed).toBe(true);
    expect(out.careTickAt).toBe((v2.lastSeenAt as number) + HOUR);
    for (const m of out.roster) {
      expect(m.battlesWon).toBe(0);
      expect(m.holdEvolution).toBe(false);
      expect(m.cooldowns).toEqual({ play: 0, train: 0 });
      expect(m.care).toEqual({ food: 50, mood: 50, discipline: 50, fitness: 50 });
    }
    // Everything else survives, and the migrated save keeps playing.
    expect(out.roster.map((m) => m.species)).toEqual((v2.roster as { species: string }[]).map((m) => m.species));
    expect(out.gold).toBe(v2.gold);
    const later = advance(out, content, out.lastSeenAt + HOUR).state;
    expect(later.parties[0]!.battles).toBeGreaterThan((v2.parties as { battles: number }[])[0]!.battles);
    expect(deserialize(serialize(later))).toEqual(later);
  });

  it("chains from version 1", () => {
    expect(migrate({ version: 1, roster: [{ species: "fizzlet" }], gold: 1 })).toMatchObject({ version: CURRENT_SAVE_VERSION, incubator: [], roster: [{ battlesWon: 0 }] });
  });
});

describe("League 2 pacing", () => {
  it("clears the County Fair Cup final in about 6 to 8 hours of simple play", () => {
    const r = simulatePlaythrough(content, "pacing-test", 600);
    expect(r.clearedAt["backyard-brawl-2"]).toBeLessThanOrEqual(120);
    expect(r.clearedAt["county-fair-1"]).toBeGreaterThan(r.clearedAt["backyard-brawl-2"]!);
    expect(r.clearedAt["county-fair-3"]).toBeGreaterThanOrEqual(240);
    expect(r.clearedAt["county-fair-3"]).toBeLessThanOrEqual(540);
    // The bot raised and hatched along the way.
    expect(r.finalState.roster.some((m) => content.species.get(m.species)!.family === "hometown")).toBe(true);
  });
});

describe("review fixes", () => {
  it("starts the care clock fresh when a tourney unlocks raising, without back-charging decay", () => {
    // Care locked, no parties: careTickAt stays at load time + 1h while hours pass.
    const s = game(["area-fairgrounds", "fusion-same-family", "gear-slot-1", "area-corner-store"], [["root-bear", 40], ["grape-ape", 40], ["cheddar-charger", 40]]);
    const later = T0 + 5 * HOUR;
    const team = s.roster.slice(1, 4).map((m) => m.uid);
    const { state } = runTourney(s, content, "county-fair-1", team, later);
    expect(state.unlocks).toContain("raising-care");
    expect(state.careTickAt).toBe(later + CARE_TICK_MS);
    const after = advance(state, content, later + 1000).state;
    expect(after.roster[0]!.care.food).toBe(50);
  });
});
