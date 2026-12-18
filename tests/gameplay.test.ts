import { content } from "../src/content";
import { equipGear, gainItem } from "../src/engine/gear";
import { fuse, fusionCandidates, fusionProblem } from "../src/engine/fusion";
import { grantXp, xpToNext } from "../src/engine/leveling";
import { migrate } from "../src/engine/save/migrations";
import { isScheduleActive } from "../src/engine/schedule";
import { simulatePlaythrough } from "../src/engine/sim/playthrough";
import { createMonster, createNewGame, type GameState } from "../src/engine/state";
import { runTourney, tourneyStatus } from "../src/engine/tourney";
import { ENCOUNTER_MS, OFFLINE_CAP_MS, advance, assignParty, recallParty, releaseMonster } from "../src/engine/world";
import { Rng } from "../src/engine/rng";

const T0 = Date.UTC(2027, 0, 4, 15, 0, 0);

function withMonsters(specs: [string, number][]): GameState {
  const s = createNewGame(content, "test", T0);
  const rng = Rng.fromSeed("extra");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, T0));
  return s;
}

describe("leveling", () => {
  it("levels up and learns skills at the right level", () => {
    const s = withMonsters([["fizzlet", 3]]);
    const m = s.roster[1]!;
    expect(m.skills).not.toContain("bottle-rocket");
    const up = grantXp(content, m, xpToNext(3));
    expect(up?.level).toBe(4);
    expect(m.skills).toContain("bottle-rocket");
  });
});

describe("schedules", () => {
  it("handles hour ranges that wrap past midnight", () => {
    const at = (h: number) => new Date(2027, 0, 4, h);
    expect(isScheduleActive({ hours: [20, 6] }, at(23))).toBe(true);
    expect(isScheduleActive({ hours: [20, 6] }, at(3))).toBe(true);
    expect(isScheduleActive({ hours: [20, 6] }, at(12))).toBe(false);
    expect(isScheduleActive({ days: [0] }, new Date(2027, 0, 3, 12))).toBe(true); // a Sunday
    expect(isScheduleActive({ days: [0] }, new Date(2027, 0, 4, 12))).toBe(false);
  });
});

describe("idle parties", () => {
  it("battle once a minute and earn XP and gold", () => {
    let s = createNewGame(content, "idle", T0);
    s = assignParty(s, content, "cul-de-sac", [s.roster[0]!.uid], T0);
    const { state, summary } = advance(s, content, T0 + 30 * ENCOUNTER_MS);
    expect(summary.battles).toBe(30);
    expect(summary.wins).toBeGreaterThan(10);
    expect(state.gold).toBeGreaterThan(s.gold);
    expect(state.roster[0]!.level).toBeGreaterThan(3);
  });

  it("gives the same result whether advanced in one step or many", () => {
    let s = createNewGame(content, "steps", T0);
    s = assignParty(s, content, "cul-de-sac", [s.roster[0]!.uid], T0);
    const once = advance(s, content, T0 + 20 * ENCOUNTER_MS).state;
    let many = s;
    for (let i = 1; i <= 20; i++) many = advance(many, content, T0 + i * ENCOUNTER_MS).state;
    expect(many.roster).toEqual(once.roster);
    expect(many.gold).toBe(once.gold);
  });

  it("caps offline progress at 8 hours", () => {
    let s = createNewGame(content, "offline", T0);
    s = assignParty(s, content, "cul-de-sac", [s.roster[0]!.uid], T0);
    const { summary } = advance(s, content, T0 + 3 * OFFLINE_CAP_MS);
    expect(summary.battles).toBe(OFFLINE_CAP_MS / ENCOUNTER_MS + 1);
  });

  it("won't put a monster in two parties or open a locked area", () => {
    let s = createNewGame(content, "rules", T0);
    const uid = s.roster[0]!.uid;
    expect(() => assignParty(s, content, "corner-store", [uid], T0)).toThrow(/isn't open/);
    s = { ...s, unlocks: ["area-corner-store", "scout-party-2"] };
    s = assignParty(s, content, "cul-de-sac", [uid], T0);
    expect(() => assignParty(s, content, "corner-store", [uid], T0)).toThrow(/another party/);
    s = recallParty(s, "cul-de-sac");
    expect(s.parties).toHaveLength(0);
  });

  it("won't release locked or busy monsters", () => {
    let s = createNewGame(content, "release", T0);
    expect(() => releaseMonster(s, content, s.roster[0]!.uid, T0)).toThrow(/Unlock/);
    s = withMonsters([["puffball", 5]]);
    const before = s.gold;
    s = releaseMonster(s, content, s.roster[1]!.uid, T0);
    expect(s.roster).toHaveLength(1);
    expect(s.gold).toBeGreaterThan(before);
  });
});

describe("fusion", () => {
  it("needs the unlock, level 10 and the same family", () => {
    const s = withMonsters([["fizzlet", 10], ["capsule", 10], ["puffball", 10], ["capsule", 5]]);
    const [, a, b, c, d] = s.roster;
    expect(fusionProblem(s, content, a!, b!)).toMatch(/unlocks/);
    const u = { ...s, unlocks: ["fusion-same-family"] };
    expect(fusionProblem(u, content, a!, b!)).toBeNull();
    expect(fusionProblem(u, content, a!, c!)).toMatch(/same family/);
    expect(fusionProblem(u, content, a!, d!)).toMatch(/level 10/);
  });

  it("makes a next-rank child of the same family with a plus level", () => {
    let s = withMonsters([["fizzlet", 10], ["capsule", 12]]);
    s = { ...s, unlocks: ["fusion-same-family"] };
    const [, a, b] = s.roster;
    const options = fusionCandidates(content, a!, b!);
    expect(options.map((o) => o.rank)).toEqual(options.map(() => "E"));
    expect(options.every((o) => o.family === "soda-pop")).toBe(true);
    const { state, child } = fuse(s, content, a!.uid, b!.uid, options[0]!.id, T0);
    expect(state.roster).toHaveLength(2);
    expect(child.plus).toBe(1);
    expect(child.level).toBe(1);
    expect(state.discovered).toContain(child.species);
  });

  it("uses a named recipe when one matches", () => {
    const s = withMonsters([["fizzlet", 10], ["batt-ree", 10]]);
    expect(fusionCandidates(content, s.roster[1]!, s.roster[2]!).map((c) => c.id)).toEqual(["vendroid"]);
  });
});

describe("gear", () => {
  it("equips from the bag and returns the old item", () => {
    let s = createNewGame(content, "gear", T0);
    s = { ...s, unlocks: ["gear-slot-1"] };
    gainItem(s, content, "bendy-straw");
    gainItem(s, content, "foil-cape");
    const [straw, cape] = s.gearBag;
    const uid = s.roster[0]!.uid;
    s = equipGear(s, content, uid, straw!.id);
    expect(s.gearBag.map((g) => g.item)).toEqual(["foil-cape"]);
    s = equipGear(s, content, uid, cape!.id);
    expect(s.gearBag.map((g) => g.item)).toEqual(["bendy-straw"]);
    expect(s.roster[0]!.gear).toEqual([cape, null]);
    expect(s.inventory["bendy-straw"]).toBeUndefined();
  });
});

describe("tourneys", () => {
  it("carries damage between fights and grants unlocks on first clear", () => {
    const s = withMonsters([["root-bear", 20], ["grape-ape", 20]]);
    const team = [s.roster[1]!.uid, s.roster[2]!.uid];
    const { state, run } = runTourney(s, content, "backyard-brawl-1", team, T0);
    expect(run.won).toBe(true);
    expect(run.fights).toHaveLength(3);
    expect(state.unlocks).toEqual(expect.arrayContaining(["area-corner-store", "scout-party-2"]));
    expect(tourneyStatus(state, content.tourneys.get("backyard-brawl-2")!)).toBe("open");
    // HP carries over: each fight after the first starts where the last ended.
    for (let i = 1; i < run.fights.length; i++) {
      const prevEnd = run.fights[i - 1]!.result.teams[0];
      const start = run.fights[i]!.result.log[0]!;
      if (start.t !== "start") throw new Error("missing start");
      for (const c of start.combatants.filter((c) => c.side === 0)) {
        const prev = prevEnd.find((p) => p.species === c.species)!;
        expect(c.hp).toBe(prev.hp);
      }
    }
  });

  it("stops at the first loss and keeps tourneys locked until required", () => {
    const s = createNewGame(content, "lose", T0);
    expect(() => runTourney(s, content, "backyard-brawl-2", [s.roster[0]!.uid], T0)).toThrow(/locked/);
    const weak = { ...s, roster: [{ ...s.roster[0]!, level: 1 }] };
    const { run } = runTourney(weak, content, "backyard-brawl-1", [weak.roster[0]!.uid], T0);
    if (!run.won) expect(run.fights.at(-1)!.result.winner).not.toBe(0);
  });

  it("enforces team size and special rules", () => {
    let s = withMonsters([["root-bear", 20], ["capsule", 10]]);
    s = { ...s, unlocks: ["area-corner-store"] };
    expect(() => runTourney(s, content, "picnic-cup", [s.roster[1]!.uid], T0)).toThrow(/tiny/);
  });
});

describe("save migration", () => {
  it("upgrades a version 1 save", () => {
    const v1 = { version: 1, roster: [{ species: "fizzlet" }, { species: "fizzlet" }], gold: 5 };
    expect(migrate(v1, 2)).toMatchObject({ version: 2, parties: [], feed: [], discovered: ["fizzlet"], gold: 5 });
  });
});

describe("pacing", () => {
  it("clears League 1 in a reasonable time with simple play", () => {
    const r = simulatePlaythrough(content, "pacing-test", 600);
    expect(r.clearedAt["backyard-brawl-1"]).toBeLessThanOrEqual(60);
    expect(r.clearedAt["backyard-brawl-2"]).toBeLessThanOrEqual(240);
  });
});

describe("review fixes", () => {
  it("gives re-clears of a tourney no XP and only a token of gold", () => {
    const s = withMonsters([["root-bear", 20], ["grape-ape", 20]]);
    const team = [s.roster[1]!.uid, s.roster[2]!.uid];
    const first = runTourney(s, content, "backyard-brawl-1", team, T0);
    const again = runTourney(first.state, content, "backyard-brawl-1", team, T0);
    expect(again.run.won).toBe(true);
    expect(again.run.levelUps).toHaveLength(0);
    expect(again.run.gold).toBeLessThan(first.run.gold / 10);
    expect(again.state.roster.map((m) => m.xp)).toEqual(first.state.roster.map((m) => m.xp));
  });

  it("recovers parties after the clock jumps backward", () => {
    let s = createNewGame(content, "clock", T0);
    s = assignParty(s, content, "cul-de-sac", [s.roster[0]!.uid], T0 + 24 * 3600_000);
    const { summary, state } = advance(s, content, T0 + 5 * ENCOUNTER_MS);
    expect(state.parties[0]!.nextAt).toBeLessThanOrEqual(T0 + 6 * ENCOUNTER_MS);
    expect(advance(state, content, T0 + 7 * ENCOUNTER_MS).summary.battles + summary.battles).toBeGreaterThan(0);
  });

  it("doesn't spend bait when the barn is full", () => {
    let s = createNewGame(content, "fullbarn", T0);
    const rng = Rng.fromSeed("fill");
    while (s.roster.length < 30) s.roster.push(createMonster(s, content, "root-bear", 30, rng, T0));
    s = { ...s, inventory: { "half-a-sandwich": 5 } };
    s = assignParty(s, content, "cul-de-sac", s.roster.slice(1, 4).map((m) => m.uid), T0);
    const { state } = advance(s, content, T0 + OFFLINE_CAP_MS);
    expect(state.inventory["half-a-sandwich"]).toBe(5);
    expect(state.roster).toHaveLength(30);
  });
});
