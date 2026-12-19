import { content, rawContent } from "../src/content";
import { loadContent } from "../src/engine/data/load";
import { runBattle } from "../src/engine/battle/sim";
import { buildingAvailable, upgradeBuilding } from "../src/engine/buildings";
import { QUEUE_KEEP, craftCost, craftGear, craftProblem, recipeVisible, runCraftQueue, setCraftQueue, visibleRecipes } from "../src/engine/crafting";
import { hatchSlot } from "../src/engine/eggs";
import { autoPickSkills, candidatesForSpecies, fuse, fusionCandidates, inheritableSkills, inheritSlots } from "../src/engine/fusion";
import { equipGearItem, gainItem, ownedCount } from "../src/engine/gear";
import { ownedMember } from "../src/engine/member";
import { autoClaim, claimQuest, deliverable, drawBoard, questDone, questEvent, questProgress, setAutoClaim, syncQuestDay } from "../src/engine/quests";
import { dayNumber } from "../src/engine/rotation";
import { deserialize } from "../src/engine/save/codec";
import { CURRENT_SAVE_VERSION } from "../src/engine/save/migrations";
import { Rng } from "../src/engine/rng";
import { simulatePlaythrough } from "../src/engine/sim/playthrough";
import { createMonster, createNewGame, type GameState, type QuestInstance } from "../src/engine/state";
import { entryProblem, runTourney } from "../src/engine/tourney";
import { advance, assignParty, encounterPool, isAreaOpen, nextEventAt } from "../src/engine/world";
import v4Fixture from "./fixtures/save-v4.json";

/** A Monday, 3pm local time. */
const T0 = new Date(2027, 0, 4, 15, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const L3 = ["area-corner-store", "scout-party-2", "fusion-same-family", "gear-slot-1", "area-fairgrounds", "raising-care", "eggs", "ranch-buildings", "league-3", "fusion-cross-family", "area-rest-stop", "trait-grid", "area-rotation"];
const L4 = [...L3, "league-4"];
const ALL = [...L4, "skill-inheritance", "area-porch-pier", "gear-crafting", "side-quests", "league-5"];

function game(unlocks: string[] = L4, specs: [string, number][] = []): GameState {
  const s = createNewGame(content, "league4", T0);
  s.unlocks = [...unlocks];
  const rng = Rng.fromSeed("extra");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, T0));
  for (const m of s.roster) if (!s.discovered.includes(m.species)) s.discovered.push(m.species);
  return s;
}
const sp = (id: string) => content.species.get(id)!;
const NEW_CRITTERS = ["skeeterling", "crawdaddle", "bellowfrog", "stiltwader", "whiskerdeep", "swampjaw"];

describe("League 4 content", () => {
  it("fills the Folklore family F through B with evolution branches, and adds six swamp critters F through B", () => {
    const folk = content.bundle.species.filter((s) => s.family === "folklore");
    expect(folk.length).toBeGreaterThanOrEqual(12);
    expect(new Set(folk.map((s) => s.rank))).toEqual(new Set(["F", "E", "D", "C", "B"]));
    expect(folk.some((s) => s.evolutions.length >= 2)).toBe(true);
    expect(content.families.get("folklore")!.unlock).toBe("league-4");
    const crit = NEW_CRITTERS.map(sp);
    expect(new Set(crit.map((s) => s.rank))).toEqual(new Set(["F", "E", "D", "C", "B"]));
    for (const c of crit) expect(c.unlock).toBe("league-4");
  });

  it("keeps the rank stat budgets", () => {
    const base = { F: 90, E: 105, D: 140, C: 180, B: 225 } as const;
    const growth = { F: 12, E: 13, D: 15, C: 17, B: 19 } as const;
    for (const s of content.bundle.species.filter((x) => x.family === "folklore" || NEW_CRITTERS.includes(x.id))) {
      const r = s.rank as keyof typeof base;
      const b = Object.values(s.baseStats).reduce((a, v) => a + v, 0);
      const g = Object.values(s.growth).reduce((a, v) => a + v, 0);
      expect(Math.abs(b - base[r]), s.id).toBeLessThanOrEqual(11);
      expect(Math.abs(g - growth[r]), s.id).toBeLessThanOrEqual(2);
    }
  });

  it("adds Swamp Gas and poison-heavy Bayou Bash tiers with the spec'd grants", () => {
    expect(content.statuses.get("swamp-gas")!.mods).toEqual([{ type: "dot", percent: 0.06 }]);
    const t = (id: string) => content.tourneys.get(id)!;
    expect(t("bayou-bash-1")).toMatchObject({ league: 4, tier: 1, requires: "league-4", teamSize: 4, grants: ["skill-inheritance", "area-porch-pier", "family-yard-sale"] });
    expect(t("bayou-bash-2")).toMatchObject({ tier: 2, requires: "area-porch-pier", teamSize: 4, grants: ["gear-crafting", "family-honky-tonk"] });
    expect(t("bayou-bash-3")).toMatchObject({ tier: 3, requires: "gear-crafting", teamSize: 5, grants: ["side-quests", "league-5"] });
    for (const id of ["bayou-bash-1", "bayou-bash-2", "bayou-bash-3"]) {
      expect(t(id).fights).toHaveLength(5);
      const levels = t(id).fights.flatMap((f) => f.team.map((m) => m.level));
      expect(Math.min(...levels)).toBeGreaterThanOrEqual(36);
      expect(Math.max(...levels)).toBeLessThanOrEqual(52);
      // Every fight has at least one monster that can spread Swamp Gas.
      for (const f of t(id).fights) {
        const gassy = f.team.some((m) => sp(m.species).learnset.some((l) => l.level <= m.level && content.skills.get(l.skill)!.status?.id === "swamp-gas"));
        expect(gassy, `${id} / ${f.name}`).toBe(true);
      }
    }
  });

  it("checks crafting recipes, hidden recipes and quest references", () => {
    const bad = structuredClone(rawContent);
    bad.crafting.push({ id: "secret", output: "rubber-band-ball", tier: 1, gold: 1, materials: [{ item: "crumbs", count: 1 }], hidden: true });
    expect(() => loadContent(bad)).toThrow(/hidden but no quest reveals it/);
    const notGear = structuredClone(rawContent);
    notGear.crafting[0]!.output = "kibble";
    expect(() => loadContent(notGear)).toThrow(/isn't gear or a charm/);
    const dropNotMaterial = structuredClone(rawContent);
    (dropNotMaterial.families[0] as { drops?: unknown[] }).drops = [{ item: "kibble", chance: 0.1 }];
    expect(() => loadContent(dropNotMaterial)).toThrow(/must be a material/);
  });

  it("has about 15 craftable gear pieces across three tiers, some with passives", () => {
    expect(content.bundle.crafting.length).toBeGreaterThanOrEqual(15);
    expect(new Set(content.bundle.crafting.map((r) => r.tier))).toEqual(new Set([1, 2, 3]));
    expect(content.bundle.crafting.filter((r) => (content.items.get(r.output)!.gear?.effects.length ?? 0) > 0).length).toBeGreaterThanOrEqual(5);
    expect(content.bundle.crafting.some((r) => r.hidden)).toBe(true);
  });
});

describe("before League 4 (inert layers)", () => {
  it("keeps the bayou areas, Folklore and the swamp critters out of reach", () => {
    const s = game(L3);
    expect(isAreaOpen(s, content, "cypress-bayou")).toBe(false);
    expect(isAreaOpen(s, content, "porch-pier")).toBe(false);
    // Critters cross-family fusions top out at Dumpster Duke until the swamp critters unlock.
    expect(candidatesForSpecies(content, sp("vendroid"), sp("dumpster-duke"), s.unlocks).map((c) => c.id)).toEqual(["dumpster-duke"]);
    expect(candidatesForSpecies(content, sp("vendroid"), sp("dumpster-duke"), L4).map((c) => c.id)).toEqual(["swampjaw"]);
    expect(content.tourneys.get("bayou-bash-1") && runTourneyLocked(s)).toBe(true);
  });

  it("shows swamp critters in the wild only once league-4 is owned", () => {
    const s = game(L4);
    const pool = encounterPool(s, content, "cypress-bayou", T0).map((e) => e.species);
    expect(pool).toContain("skeeterling");
    expect(pool).toContain("wisplet");
    const without = { ...s, unlocks: L3 };
    expect(encounterPool(without, content, "cypress-bayou", T0).some((e) => NEW_CRITTERS.includes(e.species) || sp(e.species).family === "folklore")).toBe(false);
  });

  it("picks two random inherited skills before skill inheritance, and refuses a hand-picked list", () => {
    const s = game(L4, [["root-bear", 30], ["grape-ape", 30]]);
    const [, a, b] = s.roster;
    a!.plus = 6;
    b!.plus = 6;
    const child = fusionCandidates(content, a!, b!, s.unlocks)[0]!;
    const out = fuse(s, content, a!.uid, b!.uid, child.id, T0).child;
    const own = child.learnset.filter((l) => l.level <= 1).length;
    expect(out.skills.length - own).toBe(2);
    expect(() => fuse(s, content, a!.uid, b!.uid, child.id, T0, ["crunch"])).toThrow(/Bayou Bash/);
  });

  it("does nothing for crafting before gear-crafting: no family drops, no queue, no Workshop", () => {
    const s = game(L4, [["foldzilla", 45], ["gullywasher", 45]]);
    expect(craftProblem(s, content, "rubber-band-ball")).toMatch(/unlocks/);
    expect(() => setCraftQueue(s, content, "rubber-band-ball")).toThrow(/unlocks/);
    expect(buildingAvailable(s, "workshop")).toBe(false);
    const queued = structuredClone(s);
    queued.crafting.queue = "rubber-band-ball";
    queued.inventory = { "rubber-band": 99, "bottle-cap": 99 };
    expect(runCraftQueue(queued, content, T0)).toBe(0);
    const p = assignParty(s, content, "rest-stop", [s.roster[1]!.uid, s.roster[2]!.uid], T0);
    const after = advance(p, content, T0 + 3 * HOUR).state;
    expect(after.inventory["storm-glass"] ?? 0).toBe(0);
    expect(after.inventory["pressed-penny"] ?? 0).toBeGreaterThan(0);
  });

  it("does nothing for side quests before side-quests: no board, events ignored, no claiming", () => {
    const s = game(L4);
    const after = advance(s, content, T0 + 2 * DAY).state;
    expect(after.quests.board).toEqual([]);
    expect(after.quests.day).toBe(0);
    const t = structuredClone(after);
    t.quests.board = [{ template: "craft-1", progress: 0, claimed: false }];
    questEvent(t, content, { type: "craft" });
    expect(t.quests.board[0]!.progress).toBe(0);
    expect(() => claimQuest(t, content, 0, T0)).toThrow(/opens/);
    expect(() => setAutoClaim(t, true)).toThrow(/opens/);
    expect(autoClaim(t, content, T0)).toBe(0);
  });
});

function runTourneyLocked(s: GameState) {
  try {
    runTourney(s, content, "bayou-bash-1", [s.roster[0]!.uid], T0);
    return false;
  } catch (e) {
    return /locked/.test(String(e));
  }
}

describe("League 4 unlocks", () => {
  it("opens Cypress Bayou with league-4 and Porch & Pier with tier 1", () => {
    const s = game(L4);
    expect(isAreaOpen(s, content, "cypress-bayou")).toBe(true);
    expect(isAreaOpen(s, content, "porch-pier")).toBe(false);
    expect(isAreaOpen({ ...s, unlocks: [...L4, "area-porch-pier"] }, content, "porch-pier")).toBe(true);
    expect(content.areas.get("cypress-bayou")!.region).toBe("South");
  });

  it("grants Bayou Bash tier 1 unlocks to a strong enough team", () => {
    const s = game(L4, [["roadside-rex", 70], ["thunderhead", 70], ["twine-titan", 70], ["haboomer", 70]]);
    const { state, run } = runTourney(s, content, "bayou-bash-1", s.roster.slice(1).map((m) => m.uid), T0);
    expect(run.won).toBe(true);
    expect(state.unlocks).toEqual(expect.arrayContaining(["skill-inheritance", "area-porch-pier"]));
  });

  it("admits Critters or Splash monsters to the Crawdad Boil Invitational", () => {
    const t = content.tourneys.get("crawdad-boil")!;
    expect(entryProblem(content, t, "trashbandit")).toBeNull(); // Critters, Grime
    expect(entryProblem(content, t, "gullywasher")).toBeNull(); // Weather, Splash
    expect(entryProblem(content, t, "swampjaw")).toBeNull(); // both
    expect(entryProblem(content, t, "foldzilla")).toMatch(/Critters or Splash/);
  });
});

describe("skill inheritance", () => {
  it("gives 2 + floor(average plus / 2) slots, at most 6", () => {
    expect(inheritSlots({ plus: 0 }, { plus: 0 })).toBe(2);
    expect(inheritSlots({ plus: 1 }, { plus: 2 })).toBe(2);
    expect(inheritSlots({ plus: 2 }, { plus: 2 })).toBe(3);
    expect(inheritSlots({ plus: 4 }, { plus: 5 })).toBe(4);
    expect(inheritSlots({ plus: 20 }, { plus: 20 })).toBe(6);
  });

  it("carries over exactly the chosen parent skills", () => {
    const s = game([...L4, "skill-inheritance"], [["root-bear", 30], ["grape-ape", 30]]);
    const [, a, b] = s.roster;
    a!.plus = 2;
    b!.plus = 2;
    const child = fusionCandidates(content, a!, b!, s.unlocks)[0]!;
    const pool = inheritableSkills(content, a!, b!, child.id);
    const pick = pool.slice(0, 3);
    const out = fuse(s, content, a!.uid, b!.uid, child.id, T0, pick).child;
    const own = child.learnset.filter((l) => l.level <= 1).map((l) => l.skill);
    expect(out.skills).toEqual([...own, ...pick.filter((x) => !own.includes(x))]);
    expect(() => fuse(s, content, a!.uid, b!.uid, child.id, T0, pool.slice(0, 4))).toThrow(/pass down 3/);
    expect(() => fuse(s, content, a!.uid, b!.uid, child.id, T0, ["big-stomp"])).toThrow(/parents' skills/);
  });

  it("lets the bot pick the strongest damaging skills plus one heal or buff", () => {
    const picked = autoPickSkills(content, ["tackle", "sugar-rush", "crunch", "soda-geyser", "recharge", "cheddar-charge", "grass-clipping"], 3);
    expect(picked).toEqual(["cheddar-charge", "soda-geyser", "recharge"]);
    expect(autoPickSkills(content, ["tackle", "crunch"], 4)).toEqual(["crunch", "tackle"]);
  });
});

describe("gear crafting", () => {
  const crafter = () => {
    const s = game([...L4, "gear-crafting"], [["foldzilla", 45]]);
    s.gold = 100_000;
    s.inventory = { "rubber-band": 20, "bottle-cap": 20, "spanish-moss": 20, "cypress-knot": 20, "garden-twine": 20, "screen-door-spring": 20 };
    return s;
  };

  it("turns materials and gold into gear instantly", () => {
    const s = crafter();
    const out = craftGear(s, content, "rubber-band-ball", T0);
    expect(ownedCount(out, content, "rubber-band-ball")).toBe(1);
    expect(out.inventory["rubber-band"]).toBe(12);
    expect(out.inventory["bottle-cap"]).toBe(17);
    expect(out.gold).toBe(100_000 - 400);
  });

  it("gates recipe tiers and discounts gold by Workshop level", () => {
    let s = crafter();
    expect(craftProblem(s, content, "cypress-walking-stick")).toMatch(/level 1 Workshop/);
    expect(buildingAvailable(s, "workshop")).toBe(true);
    s = upgradeBuilding(s, "workshop", T0);
    expect(craftProblem(s, content, "cypress-walking-stick")).toBeNull();
    expect(craftProblem(s, content, "screen-door-shield")).toMatch(/level 2 Workshop/);
    const r = content.crafting.get("cypress-walking-stick")!;
    expect(craftCost(s, r)).toBe(Math.round(r.gold * 0.85));
    s = upgradeBuilding(upgradeBuilding(s, "workshop", T0), "workshop", T0);
    expect(craftCost(s, r)).toBe(Math.round(r.gold * 0.55));
    expect(craftProblem(s, content, "screen-door-shield")).toBeNull();
  });

  it("reports missing materials and gold", () => {
    const s = crafter();
    s.inventory = { "rubber-band": 1 };
    expect(craftProblem(s, content, "rubber-band-ball")).toMatch(/Needs 8 Rubber Band/);
    s.inventory = { "rubber-band": 8, "bottle-cap": 3 };
    s.gold = 10;
    expect(craftProblem(s, content, "rubber-band-ball")).toMatch(/gold/);
  });

  it("runs the craft queue from the idle loop, offline too, and stops at the keep limit", () => {
    let s = crafter();
    s.inventory = { "rubber-band": 100, "bottle-cap": 100 };
    s = setCraftQueue(s, content, "rubber-band-ball");
    s = assignParty(s, content, "cul-de-sac", [s.roster[1]!.uid], T0);
    const { state, summary } = advance(s, content, T0 + 5 * HOUR);
    expect(ownedCount(state, content, "rubber-band-ball")).toBe(QUEUE_KEEP);
    expect(summary.crafted["rubber-band-ball"]).toBe(QUEUE_KEEP);
    expect(state.gold).toBeLessThan(100_000 + summary.gold);
  });

  it("drops crafting materials from defeated wild monsters by family once unlocked", () => {
    let s = game([...L4, "gear-crafting"], [["foldzilla", 50], ["gullywasher", 50]]);
    s = assignParty(s, content, "rest-stop", [s.roster[1]!.uid, s.roster[2]!.uid], T0);
    const after = advance(s, content, T0 + 8 * HOUR).state;
    expect(after.inventory["storm-glass"] ?? 0).toBeGreaterThan(0);
  });

  it("applies gear passives in battle", () => {
    const foes = { name: "Swamp", members: [{ species: "lanternwick", level: 30 }, { species: "bellowfrog", level: 30 }, { species: "whiskerdeep", level: 30 }] };
    const gassed = (gear: string | null) => {
      let n = 0;
      for (let i = 0; i < 20; i++) {
        const r = runBattle(content, { seed: `gas-${i}`, teams: [{ name: "Us", members: [{ species: "haboomer", level: 40, gear }] }, foes] });
        n += r.log.filter((e) => e.t === "status" && e.status === "swamp-gas" && e.target === "0-0").length;
      }
      return n;
    };
    expect(gassed(null)).toBeGreaterThan(0);
    expect(gassed("mosquito-net-veil")).toBe(0);
    const regen = runBattle(content, {
      seed: "cushion",
      teams: [{ name: "Us", members: [{ species: "haboomer", level: 40, gear: "porch-swing-cushion" }] }, foes],
    });
    expect(regen.log.some((e) => e.t === "regen" && e.target === "0-0")).toBe(true);
    // The equipped piece reaches battle through the owned monster's entry.
    let s = game([...L4, "gear-crafting"], [["haboomer", 40]]);
    gainItem(s, content, "mosquito-net-veil");
    s = equipGearItem(s, content, s.roster[1]!.uid, "mosquito-net-veil");
    expect(ownedMember(s, content, s.roster[1]!).gear).toBe("mosquito-net-veil");
  });
});

describe("side quest board", () => {
  const Q = [...L4, "gear-crafting", "side-quests"];

  it("isn't due every tick when the board is from a later day (clock moved back)", () => {
    const s = game(Q);
    s.lastSeenAt = T0;
    s.quests.day = dayNumber(new Date(T0)) - 1;
    expect(nextEventAt(s)).toBe(T0);
    s.quests.day = dayNumber(new Date(T0)) + 3;
    expect(nextEventAt(s)).toBeGreaterThan(T0);
    // The board is kept (never redrawn backward) once advance runs.
    const board = drawBoard(s, content, new Date(T0 + 3 * DAY));
    s.quests.board = board;
    expect(advance(s, content, T0 + 1000).state.quests.board).toEqual(board);
  });

  it("draws 3-5 requests, one per kind, the same for the same save and day", () => {
    const s = game(Q);
    const day = new Date(T0);
    const a = drawBoard(s, content, day);
    expect(drawBoard(s, content, new Date(T0 + 6 * HOUR))).toEqual(a);
    expect(a.length).toBeGreaterThanOrEqual(3);
    expect(a.length).toBeLessThanOrEqual(5);
    expect(new Set(a.map((q) => content.quests.get(q.template)!.kind)).size).toBe(a.length);
    for (const q of a) if (content.quests.get(q.template)!.kind === "area-wins") expect(isAreaOpen(s, content, q.area!)).toBe(true);
    const week = Array.from({ length: 7 }, (_, i) => JSON.stringify(drawBoard(s, content, new Date(T0 + i * DAY))));
    expect(new Set(week).size).toBeGreaterThan(1);
    const other = { ...s, questSeed: s.questSeed + 1 };
    const weekOther = Array.from({ length: 7 }, (_, i) => JSON.stringify(drawBoard(other, content, new Date(T0 + i * DAY))));
    expect(weekOther).not.toEqual(week);
  });

  it("refreshes the board each calendar day from the idle loop", () => {
    const s = game(Q);
    const one = advance(s, content, T0 + HOUR).state;
    expect(one.quests.day).toBe(dayNumber(new Date(T0 + HOUR)));
    expect(one.quests.board).toEqual(drawBoard(s, content, new Date(T0)));
    const two = advance(one, content, T0 + DAY).state;
    expect(two.quests.day).toBe(dayNumber(new Date(T0 + DAY)));
  });

  function withBoard(board: QuestInstance[], specs: [string, number][] = []) {
    const s = game(Q, specs);
    s.quests = { day: dayNumber(new Date(T0)), board, autoClaim: false };
    return s;
  }

  it("tracks wins in an area, hatches, fusions and crafts", () => {
    let s = withBoard(
      [
        { template: "area-wins-50", area: "cul-de-sac", progress: 0, claimed: false },
        { template: "hatch-2", progress: 0, claimed: false },
        { template: "fuse-folklore", progress: 0, claimed: false },
        { template: "craft-1", progress: 0, claimed: false },
      ],
      [["foldzilla", 50], ["wisplet", 20], ["charmlet", 20]],
    );
    s = assignParty(s, content, "cul-de-sac", [s.roster[1]!.uid], T0);
    s = advance(s, content, T0 + 70 * 60_000).state;
    expect(s.quests.board[0]!.progress).toBe(50);
    expect(questDone(s, content, s.quests.board[0]!)).toBe(true);

    s.incubator = [{ egg: "bayou-egg", placedAt: T0, hatchAt: T0 }, { egg: "bayou-egg", placedAt: T0, hatchAt: T0 }];
    const rng = Rng.fromSeed("h");
    hatchSlot(s, content, 0, T0, rng);
    hatchSlot(s, content, 0, T0, rng);
    expect(questProgress(s, content, s.quests.board[1]!)).toEqual({ have: 2, need: 2 });

    const w = s.roster.find((m) => m.species === "wisplet")!;
    const c = s.roster.find((m) => m.species === "charmlet")!;
    const kid = fusionCandidates(content, w, c, s.unlocks)[0]!;
    s = fuse(s, content, w.uid, c.uid, kid.id, T0).state;
    expect(s.quests.board[2]!.progress).toBe(1);

    s.inventory = { ...s.inventory, "rubber-band": 8, "bottle-cap": 3 };
    s.gold = 1000;
    s = craftGear(s, content, "rubber-band-ball", T0);
    expect(s.quests.board[3]!.progress).toBe(1);
  });

  it("pays rewards on claim and only inspects delivered monsters", () => {
    const s = withBoard([{ template: "deliver-splash", progress: 0, claimed: false }], [["gullywasher", 31]]);
    const t = content.quests.get("deliver-splash")!;
    expect(deliverable(s, content, t)).toBe(s.roster[1]!.uid);
    const out = claimQuest(s, content, 0, T0);
    expect(out.gold).toBe(s.gold + t.reward.gold);
    expect(out.inventory["fishing-lure"]).toBe(2);
    expect(out.roster).toHaveLength(s.roster.length);
    expect(out.quests.board[0]!.claimed).toBe(true);
    expect(() => claimQuest(out, content, 0, T0)).toThrow(/Already/);
    const weak = withBoard([{ template: "deliver-splash", progress: 0, claimed: false }], [["gullywasher", 20]]);
    expect(() => claimQuest(weak, content, 0, T0)).toThrow(/isn't finished/);
  });

  it("reveals a hidden recipe when its quest is claimed", () => {
    const s = withBoard([{ template: "craft-1", progress: 1, claimed: false }, { template: "fuse-folklore", progress: 1, claimed: false }]);
    const r = content.crafting.get("gator-tooth-necklace")!;
    expect(r.hidden).toBe(true);
    expect(recipeVisible(s, r)).toBe(false);
    expect(visibleRecipes(s, content).map((x) => x.id)).not.toContain(r.id);
    expect(craftProblem(s, content, r.id)).toMatch(/Unknown/);
    const out = claimQuest(s, content, 1, T0);
    expect(out.crafting.known).toEqual(["gator-tooth-necklace"]);
    expect(visibleRecipes(out, content).map((x) => x.id)).toContain(r.id);
    // A recipe already known isn't paid twice.
    const again = structuredClone(out);
    again.quests.board[1] = { template: "fuse-folklore", progress: 1, claimed: false };
    expect(claimQuest(again, content, 1, T0).crafting.known).toEqual(["gator-tooth-necklace"]);
  });

  it("auto-claims finished quests from the idle loop when the toggle is on", () => {
    let s = withBoard([{ template: "area-wins-50", area: "cul-de-sac", progress: 0, claimed: false }], [["foldzilla", 50]]);
    s = setAutoClaim(s, true);
    s = assignParty(s, content, "cul-de-sac", [s.roster[1]!.uid], T0);
    const { state, summary } = advance(s, content, T0 + 70 * 60_000);
    expect(state.quests.board[0]!.claimed).toBe(true);
    expect(summary.questsClaimed).toBe(1);
    expect(state.inventory["spanish-moss"]).toBeGreaterThanOrEqual(4);
  });

  it("auto-claims leftovers before a new day's board replaces them", () => {
    const s = withBoard([{ template: "craft-1", progress: 1, claimed: false }]);
    s.quests.autoClaim = true;
    const gold = s.gold;
    syncQuestDay(s, content, T0 + DAY);
    expect(s.gold).toBe(gold + content.quests.get("craft-1")!.reward.gold);
    expect(s.quests.day).toBe(dayNumber(new Date(T0 + DAY)));
  });

  it("never rolls the board back to an earlier day (no re-claiming)", () => {
    const s = withBoard([{ template: "craft-1", progress: 1, claimed: true }]);
    const today = s.quests.day;
    const board = structuredClone(s.quests.board);
    syncQuestDay(s, content, T0 - DAY);
    expect(s.quests.day).toBe(today);
    expect(s.quests.board).toEqual(board);
  });
});

describe("save version 5", () => {
  it("migrates a version 4 save: Workshop, crafting and quest board start empty, quest seed is stable", () => {
    const v4 = v4Fixture as unknown as Record<string, unknown> & { buildings: object; roster: unknown[] };
    expect(v4.version).toBe(4);
    const out = deserialize(JSON.stringify(v4));
    expect(out.version).toBe(CURRENT_SAVE_VERSION);
    expect(CURRENT_SAVE_VERSION).toBeGreaterThanOrEqual(5);
    expect(out.buildings).toEqual({ ...v4.buildings, workshop: 0, camper: 0 });
    expect(out.crafting).toEqual({ queue: null, known: [] });
    expect(out.quests).toEqual({ day: 0, board: [], autoClaim: false });
    expect(typeof out.questSeed).toBe("number");
    expect(deserialize(JSON.stringify(v4)).questSeed).toBe(out.questSeed);
    // Gear became instances in v6 (and two slots in v7), v9 added stars and origins, v10 mythic gear and mutations, v11 ascended stars; everything else on the roster is untouched.
    expect(out.roster.map(({ stars: _s, origin: _o, mythicGear: _g, mutation: _m, ascended: _a, ...m }) => ({ ...m, gear: m.gear[0]?.item ?? null }))).toEqual(v4.roster);
    expect(out.roster.every((m) => m.gear.length === 2 && m.gear[1] === null)).toBe(true);
    // The migrated save plays on.
    const next = advance(out, content, out.lastSeenAt + HOUR).state;
    expect(next.parties[0]!.battles).toBeGreaterThan(10);
  });
});

describe("League 4 pacing", () => {
  it("clears the Bayou Bash final in roughly a day of play, after the Route 66 Rally", () => {
    const r = simulatePlaythrough(content, "pacing-test", 2400);
    const at = r.clearedAt;
    expect(at["bayou-bash-1"]).toBeGreaterThan(at["route-66-3"]!);
    expect(at["bayou-bash-2"]).toBeGreaterThan(at["bayou-bash-1"]!);
    expect(at["bayou-bash-3"]).toBeGreaterThan(at["bayou-bash-2"]!);
    expect(at["bayou-bash-3"]).toBeGreaterThanOrEqual(1000);
    expect(at["bayou-bash-3"]).toBeLessThanOrEqual(1800);
    expect(r.finalState.unlocks).toEqual(expect.arrayContaining(ALL));
    expect(r.finalState.buildings.workshop).toBeGreaterThan(0);
  }, 30_000);
});
