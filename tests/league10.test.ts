import { content } from "../src/content";
import { ASCENSION_COSTS, MAX_ASCENDED, ascend, ascendCost, ascendProblem, fullStarLabel } from "../src/engine/ascension";
import type { MemberInput } from "../src/engine/battle/types";
import { CALENDAR_DAYS, calendar } from "../src/engine/calendar";
import { CUP_REWARD, LIBERTY_MEDAL, cupCatalyst, cupForWeek, cupProblem, cupWeekOf, currentCup, currentCupWeek, runCup } from "../src/engine/cups";
import { denOpensOn } from "../src/engine/dens";
import { activeEvents } from "../src/engine/events";
import { candidatesForSpecies, tripleRecipeFor } from "../src/engine/fusion";
import { runGauntlet } from "../src/engine/gauntlet";
import { newGear } from "../src/engine/gear";
import { CHAMPION_TITLE, isChampion, usedInEarlierRounds } from "../src/engine/liberty";
import { MARATHON_MAX_FIGHTS, MARATHON_MILESTONES, marathonFight, marathonProblem, runMarathon } from "../src/engine/marathon";
import { ownedMember } from "../src/engine/member";
import { Rng } from "../src/engine/rng";
import { dayNumber, featuredArea, visibleEventsOn } from "../src/engine/rotation";
import { deserialize } from "../src/engine/save/codec";
import { CURRENT_SAVE_VERSION } from "../src/engine/save/migrations";
import { closeSeason } from "../src/engine/seasons";
import { GOLD_STAR } from "../src/engine/stars";
import { createMonster, createNewGame, type GameState } from "../src/engine/state";
import { ASCENSION_STAT_BONUS, computeStats } from "../src/engine/stats";
import { runTourney, teamProblem } from "../src/engine/tourney";
import { areaWeather } from "../src/engine/weather";
import { advance, isAreaOpen } from "../src/engine/world";
import { simulatePlaythrough } from "../src/engine/sim/playthrough";
import v10Fixture from "./fixtures/save-v10.json";

/** A Monday in mid-January, outside every event window. */
const T0 = new Date(2027, 0, 11, 15, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const L9 = [
  "area-corner-store", "scout-party-2", "fusion-same-family", "gear-slot-1", "area-fairgrounds", "family-hometown", "raising-care", "eggs", "ranch-buildings",
  "league-3", "fusion-cross-family", "area-rest-stop", "trait-grid", "area-rotation", "league-4", "skill-inheritance", "area-porch-pier",
  "gear-crafting", "side-quests", "league-5", "plus-levels", "area-old-mine", "gear-enhancement", "expeditions", "league-6",
  "special-recipes", "expeditions-far", "area-subway", "field-guide-resummon", "area-rooftops", "gear-slot-2", "league-7",
  "weather-affinities", "gear-sets", "area-storm-cellar", "trait-grid-4x4", "relics", "league-8", "star-ranks", "area-video-store",
  "legendary-dens", "seasons", "league-9", "mutation-fusion", "area-rocket-motel", "triple-fusion", "mythic-gear",
];
const L10 = [...L9, "league-10"];
const POST = [...L10, "liberty-semifinals", "liberty-championship", "post-game"];

const sp = (id: string) => content.species.get(id)!;
const t = (id: string) => content.tourneys.get(id)!;
const CAMP = content.bundle.species.filter((s) => s.family === "summer-camp");
const STRONG_IDS = [
  ...content.bundle.species.filter((s) => s.mythic).map((s) => s.id),
  ...content.bundle.species.filter((s) => s.legendary).map((s) => s.id),
  "perseidragon", "creaturama", "bodega-sphinx", "trophytron", "candle-keeper",
];

function game(unlocks: string[] = L10, specs: [string, number][] = [], at = T0): GameState {
  const s = createNewGame(content, "league10", at);
  s.unlocks = [...unlocks];
  const rng = Rng.fromSeed("extra10");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, at));
  for (const m of s.roster) if (!s.discovered.includes(m.species)) s.discovered.push(m.species);
  return s;
}
/** 18 maxed monsters (plus 99, five stars): enough to clear all three Liberty tiers. */
function strongGame(unlocks: string[] = L10, at = T0) {
  const s = game(unlocks, STRONG_IDS.map((id) => [id, 99] as [string, number]), at);
  for (const m of s.roster.slice(1)) {
    m.plus = 99;
    m.stars = 5;
  }
  return s;
}
/** Roster uids by group of six (index 1.. skips the starter). */
const six = (s: GameState, n: number) => s.roster.slice(1 + 6 * n, 7 + 6 * n).map((m) => m.uid);

describe("League 10 content", () => {
  it("brings the game to at least 300 species", () => {
    expect(content.bundle.species.length).toBeGreaterThanOrEqual(300);
  });

  it("adds the Summer Camp family: 17-18 species F through A with evolutions, terrain and fusion chart entries", () => {
    expect(CAMP.length).toBeGreaterThanOrEqual(17);
    expect(CAMP.length).toBeLessThanOrEqual(18);
    expect(new Set(CAMP.map((s) => s.rank))).toEqual(new Set(["F", "E", "D", "C", "B", "A"]));
    expect(new Set(CAMP.map((s) => s.tone))).toEqual(new Set(["cute", "cool", "funny"]));
    expect(CAMP.filter((s) => s.evolutions.length >= 1).length).toBeGreaterThanOrEqual(5);
    expect(CAMP.every((s) => s.terrain)).toBe(true);
    expect(content.families.get("summer-camp")!.unlock).toBe("league-10");
    const pairs = content.bundle.fusionChart.filter((e) => e.families.includes("summer-camp"));
    // 18 at League 10, plus one row for each of the six everyday families filled afterwards
    // and each of the seven Americana families.
    expect(pairs.length).toBe(31);
    expect(pairs.some((e) => e.result === "summer-camp")).toBe(true);
    // A cross-family pair with a camp parent follows the chart.
    expect(candidatesForSpecies(content, sp("smorelet"), sp("fizzlet"), L10).every((c) => c.family === "summer-camp")).toBe(true);
  });

  it("adds two camp special recipes and a triple recipe for a new rank X mythic", () => {
    const camp = new Set(CAMP.map((s) => s.id));
    const specials = content.bundle.specialRecipes.filter((r) => camp.has(r.child));
    expect(specials).toHaveLength(2);
    const triple = content.bundle.tripleRecipes.find((r) => r.child === "jubileon")!;
    expect(sp("jubileon")).toMatchObject({ rank: "X", mythic: true, family: "jubilee-mythics" });
    expect(tripleRecipeFor(content, triple.parents.map(sp))!.id).toBe(triple.id);
    const base = Object.values(sp("jubileon").baseStats).reduce((a, b) => a + b, 0);
    expect(base).toBeGreaterThanOrEqual(335);
    expect(base).toBeLessThanOrEqual(365);
  });

  it("has the Liberty League Finals: three tiers of seven fights at level 99, teams of six, 4-5 stars, mutations, mythic gear and no repeats", () => {
    for (const tier of [1, 2, 3]) {
      const x = t(`liberty-${tier}`);
      expect(x).toMatchObject({ league: 10, tier, teamSize: 6, track: "main", restrict: { noRepeats: true } });
      expect(x.fights).toHaveLength(7);
      expect(x.rules.join(" ")).toMatch(/No repeats/);
      for (const f of x.fights) for (const m of f.team) {
        expect(m.level).toBe(99);
        expect(m.stars).toBeGreaterThanOrEqual(4);
        expect(m.stars).toBeLessThanOrEqual(5);
      }
      const foes = x.fights.flatMap((f) => f.team);
      expect(foes.filter((m) => m.mutation).length).toBeGreaterThanOrEqual(3);
      expect(foes.filter((m) => m.mythicGear).length).toBeGreaterThanOrEqual(2);
      // One of each mythic piece per opposing team.
      for (const f of x.fights) {
        const worn = f.team.map((m) => m.mythicGear).filter(Boolean);
        expect(new Set(worn).size).toBe(worn.length);
      }
    }
    expect(content.unlocks.get("league-10")!.description).not.toMatch(/coming soon/i);
  });

  it("adds a lakeside camp area with weather and weekly events, opened by League 10", () => {
    const a = content.areas.get("lakeside-camp")!;
    expect(a.unlock).toBe("league-10");
    expect(a.weather!.length).toBeGreaterThan(1);
    expect(a.encounters.some((e) => e.event && e.schedule?.days)).toBe(true);
    expect(isAreaOpen(game(L9), content, "lakeside-camp")).toBe(false);
    expect(isAreaOpen(game(L10), content, "lakeside-camp")).toBe(true);
  });

  it("has a pool of at least six weekly cups with different rules", () => {
    const cups = content.bundle.cups;
    expect(cups.length).toBeGreaterThanOrEqual(6);
    const kinds = new Set(cups.flatMap((c) => Object.keys(c.restrict)));
    for (const k of ["oneFamily", "maxRank", "noMythicGear", "oneElement", "levelCap", "noFused"]) expect(kinds).toContain(k);
  });
});

describe("Liberty League Finals tier grants and the champion", () => {
  it("is locked before League 10, and each tier grants the next on a first clear", () => {
    const before = strongGame(L9);
    expect(() => runTourney(before, content, "liberty-1", six(before, 0), T0)).toThrow(/locked/);
    let s = strongGame();
    const r1 = runTourney(s, content, "liberty-1", six(s, 0), T0);
    expect(r1.run.won).toBe(true);
    expect(r1.run.granted).toEqual(["liberty-semifinals"]);
    expect(r1.run.items).toContainEqual({ item: LIBERTY_MEDAL, count: 2 });
    s = r1.state;
    expect(() => runTourney(s, content, "liberty-3", six(s, 2), T0)).toThrow(/locked/);
    const r2 = runTourney(s, content, "liberty-2", six(s, 1), T0);
    expect(r2.run.granted).toEqual(["liberty-championship"]);
    expect(isChampion(r2.state)).toBe(false);
    const r3 = runTourney(r2.state, content, "liberty-3", six(s, 2), T0 + HOUR);
    expect(r3.run.won).toBe(true);
    expect(r3.run.granted).toEqual(["post-game", "grand-fusion"]);
    expect(r3.state.inventory[LIBERTY_MEDAL]).toBe(10);
  });

  it("crowns the champion once: flag, title and a celebratory feed entry", () => {
    let s = strongGame(["liberty-semifinals", "liberty-championship", ...L10]);
    s.liberty.teams = { "liberty-1": six(s, 0), "liberty-2": six(s, 1) };
    const out = runTourney(s, content, "liberty-3", six(s, 2), T0);
    s = out.state;
    expect(isChampion(s)).toBe(true);
    expect(s.liberty.championAt).toBe(T0);
    expect(s.feed[0]!.text).toMatch(new RegExp(CHAMPION_TITLE));
    expect(s.feed[0]!.text).toMatch(/Fireworks/);
    // A re-clear doesn't crown again or move the date.
    const again = runTourney(s, content, "liberty-3", six(s, 2), T0 + DAY).state;
    expect(again.liberty.championAt).toBe(T0);
    expect(again.feed.filter((f) => f.text.includes(CHAMPION_TITLE))).toHaveLength(1);
  });
});

describe("no repeats from earlier rounds", () => {
  it("bars a tier's winning team from every later tier, for good", () => {
    let s = strongGame();
    const first = six(s, 0);
    s = runTourney(s, content, "liberty-1", first, T0).state;
    expect(s.liberty.teams["liberty-1"]).toEqual(first);
    expect(teamProblem(s, content, t("liberty-2"), first)).toMatch(/No repeats/);
    expect(teamProblem(s, content, t("liberty-2"), [...six(s, 1).slice(0, 5), first[0]!])).toMatch(/No repeats/);
    expect(() => runTourney(s, content, "liberty-2", first, T0)).toThrow(/No repeats/);
    expect(teamProblem(s, content, t("liberty-2"), six(s, 1))).toBeNull();
    // The first round itself can be re-entered for practice by its winners, and that changes nothing.
    expect(teamProblem(s, content, t("liberty-1"), first)).toBeNull();
    const re = runTourney(s, content, "liberty-1", six(s, 1), T0).state;
    expect(re.liberty.teams["liberty-1"]).toEqual(first);
    s = runTourney(s, content, "liberty-2", six(s, 1), T0).state;
    expect(usedInEarlierRounds(s, content, t("liberty-3"))).toEqual(new Set([...first, ...six(s, 1)]));
    expect(teamProblem(s, content, t("liberty-3"), six(s, 1))).toMatch(/No repeats/);
    expect(teamProblem(s, content, t("liberty-3"), six(s, 2))).toBeNull();
    // Seasons never reset League 10 or the no-repeats record.
    s.clearedTourneys.push("hollywood-3");
    s.unlocks.push("seasons");
    const closed = closeSeason(s, content, T0).state;
    expect(closed.clearedTourneys).toEqual(expect.arrayContaining(["liberty-1", "liberty-2"]));
    expect(closed.liberty.teams).toEqual(s.liberty.teams);
  });

  it("doesn't record a team that lost", () => {
    const s = game(L10, [["smorelet", 5], ["skeeto", 5]]);
    const out = runTourney(s, content, "liberty-1", s.roster.slice(1).map((m) => m.uid), T0);
    expect(out.run.won).toBe(false);
    expect(out.state.liberty.teams).toEqual({});
  });

  it("passes opponent mythic gear into battle", () => {
    const s = strongGame();
    const run = runTourney(s, content, "liberty-1", six(s, 0), T0).run;
    // An opponent's Bubble Helmet (endure) keeps it standing at 1 HP once.
    const i = t("liberty-1").fights.findIndex((f) => f.team.some((m) => m.mythicGear === "bubble-helmet"));
    expect(run.fights[i]!.result.log.some((e) => e.t === "endure" && e.target.startsWith("1-"))).toBe(true);
  });
});

describe("weekly cups", () => {
  it("turns over at local midnight on Monday and picks the cup deterministically, cycling the pool", () => {
    const sunday = new Date(2027, 0, 17, 23, 59).getTime();
    const monday = new Date(2027, 0, 18, 0, 0).getTime();
    expect(cupWeekOf(new Date(monday))).toBe(cupWeekOf(new Date(sunday)) + 1);
    expect(cupWeekOf(new Date(T0))).toBe(cupWeekOf(new Date(sunday)));
    const w = cupWeekOf(new Date(T0));
    expect(cupForWeek(content, w)).toBe(cupForWeek(content, w));
    const n = content.bundle.cups.length;
    expect(new Set(Array.from({ length: n }, (_, i) => cupForWeek(content, w + i).id)).size).toBe(n);
    expect(cupForWeek(content, w + n)).toBe(cupForWeek(content, w));
  });

  it("is inert before post-game", () => {
    const s = strongGame();
    expect(currentCup(s, content, T0)).toBeNull();
    expect(cupProblem(s, content, six(s, 0), T0)).toMatch(/Liberty League Finals/);
    expect(() => runCup(s, content, six(s, 0), T0)).toThrow(/Liberty League Finals/);
  });

  /** A time in a week whose cup is the "plain folks" (no mythic gear) cup, so any strong team may enter. */
  const plainWeekAt = () => {
    for (let i = 0; i < 12; i++) if (cupForWeek(content, cupWeekOf(new Date(T0 + i * WEEK))).id === "plain-folks") return T0 + i * WEEK;
    throw new Error("no plain-folks week");
  };

  it("pays its rewards once per week; winning again pays nothing", () => {
    const at = plainWeekAt();
    const s = strongGame(POST, at);
    const week = cupWeekOf(new Date(at));
    const first = runCup(s, content, six(s, 0), at);
    expect(first.run.won).toBe(true);
    expect(first.run.paid).toBe(true);
    expect(first.state.gold - s.gold).toBe(CUP_REWARD.gold);
    expect(first.state.inventory[GOLD_STAR] ?? 0).toBe(CUP_REWARD.goldStars);
    expect(first.state.inventory[LIBERTY_MEDAL]).toBe(CUP_REWARD.libertyMedals);
    expect(first.state.inventory[cupCatalyst(content, week)]).toBe(CUP_REWARD.catalysts);
    const second = runCup(first.state, content, six(s, 0), at + HOUR);
    expect(second.run.won).toBe(true);
    expect(second.run.paid).toBe(false);
    expect(second.state.gold).toBe(first.state.gold);
    expect(second.state.inventory).toEqual(first.state.inventory);
  });

  it("never rolls the week backward: a clock set back can't win an old week again", () => {
    const at = plainWeekAt();
    const s = strongGame(POST, at);
    const won = runCup(s, content, six(s, 0), at).state;
    const week = won.postGame.cup.week;
    expect(week).toBe(cupWeekOf(new Date(at)));
    const back = at - 2 * WEEK;
    expect(currentCupWeek(won, back)).toBe(week);
    expect(currentCup(won, content, back)!.id).toBe("plain-folks");
    const again = runCup(won, content, six(s, 0), back);
    expect(again.run.paid).toBe(false);
    expect(again.state.postGame.cup.week).toBe(week);
    // A later week is a new week, with its prize unclaimed.
    expect(currentCupWeek(won, at + WEEK)).toBe(week + 1);
    expect(won.postGame.cup.wonWeek).toBeLessThan(currentCupWeek(won, at + WEEK));
  });

  it("checks each rule: rank cap, one family, one element, no fusions, level cap and no mythic gear", () => {
    const atFor = (id: string) => {
      for (let i = 0; i < 12; i++) if (cupForWeek(content, cupWeekOf(new Date(T0 + i * WEEK))).id === id) return T0 + i * WEEK;
      throw new Error(id);
    };
    const little = game(POST, [["bonfiremaw", 99], ["smorelet", 99]], atFor("little-league"));
    expect(cupProblem(little, content, [little.roster[1]!.uid], atFor("little-league"))).toMatch(/rank D and below/);
    expect(cupProblem(little, content, [little.roster[2]!.uid], atFor("little-league"))).toBeNull();
    const fam = game(POST, [["smorelet", 99], ["fizzlet", 99], ["skeeto", 99]]);
    expect(cupProblem(fam, content, fam.roster.slice(1).map((m) => m.uid), atFor("family-reunion"))).toMatch(/One family/);
    expect(cupProblem(fam, content, [fam.roster[1]!.uid, fam.roster[3]!.uid], atFor("family-reunion"))).toBeNull();
    const el = game(POST, [["smorelet", 99], ["toastmallow", 99], ["skeeto", 99]]);
    expect(cupProblem(el, content, el.roster.slice(1).map((m) => m.uid), atFor("true-colors"))).toMatch(/share an element/);
    expect(cupProblem(el, content, [el.roster[1]!.uid, el.roster[2]!.uid], atFor("true-colors"))).toBeNull();
    const home = game(POST, [["smorelet", 99]]);
    home.roster[1]!.origin = "fused";
    expect(cupProblem(home, content, [home.roster[1]!.uid], atFor("homegrown"))).toMatch(/No fusions/);
    // Level cap: a level 99 monster fights at level 50.
    const jv = strongGame(POST);
    const run = runCup(jv, content, six(jv, 0), atFor("junior-varsity")).run;
    const start = run.fights[0]!.result.log[0]!;
    expect(start.t === "start" && start.combatants.filter((c) => c.side === 0).every((c) => c.level === 50)).toBe(true);
    // No mythic gear: duplicate pieces don't block entry, and no piece acts in battle.
    const plain = strongGame(POST);
    for (const m of plain.roster.slice(1, 3)) m.mythicGear = newGear(plain, "bubble-helmet");
    expect(cupProblem(plain, content, six(plain, 0), atFor("plain-folks"))).toBeNull();
    const pr = runCup(plain, content, six(plain, 0), atFor("plain-folks")).run;
    expect(pr.fights.flatMap((f) => f.result.log).some((e) => e.t === "endure" && e.target.startsWith("0-"))).toBe(false);
  });
});

describe("Ascension", () => {
  const ready = (unlocks = POST) => {
    const s = game(unlocks, [["bonfiremaw", 99]]);
    const m = s.roster[1]!;
    m.stars = 5;
    s.inventory[LIBERTY_MEDAL] = 100;
    s.inventory[GOLD_STAR] = 1000;
    return { s, uid: m.uid };
  };

  it("is inert before post-game", () => {
    const { s, uid } = ready(L10);
    expect(ascendProblem(s, content, uid)).toMatch(/Liberty League Finals/);
    expect(() => ascend(s, content, uid, T0)).toThrow(/Liberty League Finals/);
    s.roster[1]!.ascended = 3;
    expect(ownedMember(s, content, s.roster[1]!).ascended).toBeUndefined();
    s.unlocks = POST;
    expect(ownedMember(s, content, s.roster[1]!).ascended).toBe(3);
  });

  it("costs rising Liberty Medals and Gold Stars, caps at ten stars and needs five stars at level 99", () => {
    expect(ASCENSION_COSTS.map((c) => c.medals)).toEqual([1, 2, 3, 4, 5]);
    expect(ASCENSION_COSTS.map((c) => c.goldStars)).toEqual([10, 15, 20, 25, 30]);
    let { s, uid } = ready();
    for (let i = 0; i < MAX_ASCENDED; i++) {
      const before = s;
      s = ascend(s, content, uid, T0);
      expect(before.inventory[LIBERTY_MEDAL]! - (s.inventory[LIBERTY_MEDAL] ?? 0)).toBe(ASCENSION_COSTS[i]!.medals);
      expect(before.inventory[GOLD_STAR]! - (s.inventory[GOLD_STAR] ?? 0)).toBe(ASCENSION_COSTS[i]!.goldStars);
    }
    expect(s.roster[1]!.ascended).toBe(5);
    expect(s.inventory[LIBERTY_MEDAL]).toBe(100 - 15);
    expect(s.inventory[GOLD_STAR]).toBe(1000 - 100);
    expect(ascendCost(5)).toBeNull();
    expect(ascendProblem(s, content, uid)).toMatch(/10 stars/);
    expect(fullStarLabel(5, 5)).toBe("★★★★★✪✪✪✪✪");
    const four = ready();
    four.s.roster[1]!.stars = 4;
    expect(ascendProblem(four.s, content, four.uid)).toMatch(/5-star/);
    const low = ready();
    low.s.roster[1]!.level = 98;
    expect(ascendProblem(low.s, content, low.uid)).toMatch(/level 99/);
    const poor = ready();
    poor.s.inventory[LIBERTY_MEDAL] = 0;
    expect(ascendProblem(poor.s, content, poor.uid)).toMatch(/Liberty Medal/);
  });

  it("adds 4% to every stat per ascended star", () => {
    const { s } = ready();
    const m = s.roster[1]!;
    const base = computeStats(sp(m.species), m);
    const up = computeStats(sp(m.species), { ...m, ascended: 5 });
    for (const k of ["hp", "atk", "def", "wis", "agi"] as const) expect(up[k] / base[k]).toBeCloseTo(1 + 5 * ASCENSION_STAT_BONUS, 2);
  });
});

describe("Marathon mode", () => {
  it("is inert before post-game", () => {
    const s = strongGame();
    expect(marathonProblem(s, content, six(s, 0))).toMatch(/Liberty League Finals/);
    expect(() => runMarathon(s, content, six(s, 0), T0)).toThrow(/Liberty League Finals/);
  });

  it("builds each day's fights from the day seed alone, and scales them up", () => {
    const day = dayNumber(new Date(T0));
    expect(marathonFight(content, day, 7)).toEqual(marathonFight(content, day, 7));
    expect(marathonFight(content, day + 1, 7)).not.toEqual(marathonFight(content, day, 7));
    const early = marathonFight(content, day, 0).fight.team;
    const late = marathonFight(content, day, 90);
    expect(late.fight.team.length).toBeGreaterThan(early.length);
    expect(late.fight.team.every((m) => m.stars === 5 && m.level === 99)).toBe(true);
    expect(late.hpMult).toBeGreaterThan(1);
  });

  it("pays one scored run a day; later runs and practice runs change nothing", () => {
    const s = game(POST, [["bonfiremaw", 99], ["ghostorian", 99], ["lakeloon", 99]]);
    const uids = s.roster.slice(1).map((m) => m.uid);
    const practice = runMarathon(s, content, uids, T0, { practice: true });
    expect(practice.run.scored).toBe(false);
    expect(practice.state).toBe(s);
    const scored = runMarathon(s, content, uids, T0);
    expect(scored.run.scored).toBe(true);
    expect(scored.run.wins).toBe(practice.run.wins);
    expect(scored.state.postGame.marathon).toEqual({ day: dayNumber(new Date(T0)), best: scored.run.wins, personalBest: scored.run.wins });
    const again = runMarathon(scored.state, content, uids, T0 + HOUR);
    expect(again.run.scored).toBe(false);
    expect(again.state).toBe(scored.state);
    // The day never rolls back: yesterday (by the clock) is still today's scored day.
    expect(runMarathon(scored.state, content, uids, T0 - DAY).run.scored).toBe(false);
    // Tomorrow scores again.
    expect(runMarathon(scored.state, content, uids, T0 + DAY).run.scored).toBe(true);
  });

  it("pays every milestone the scored run reached and keeps the personal best", () => {
    const s = strongGame(POST);
    const out = runMarathon(s, content, six(s, 0), T0);
    const reached = MARATHON_MILESTONES.filter((m) => out.run.wins >= m.wins);
    expect(out.run.wins).toBeGreaterThanOrEqual(20);
    expect(out.run.milestones).toEqual(reached.map((m) => m.wins));
    expect(out.state.gold - s.gold).toBe(reached.reduce((a, m) => a + m.gold, 0));
    expect(out.state.inventory[LIBERTY_MEDAL]).toBe(reached.reduce((a, m) => a + m.libertyMedals, 0));
    expect(out.state.postGame.marathon.personalBest).toBe(out.run.wins);
    // A worse scored run the next day keeps the personal best.
    const weak = structuredClone(out.state);
    const small = runMarathon(weak, content, [weak.roster[0]!.uid], T0 + DAY);
    expect(small.run.wins).toBeLessThan(out.run.wins);
    expect(small.state.postGame.marathon.best).toBe(small.run.wins);
    expect(small.state.postGame.marathon.personalBest).toBe(out.run.wins);
    expect(small.run.newPersonalBest).toBe(false);
  });

  it("stops at the fight cap", () => {
    const s = strongGame(POST);
    const full = runMarathon(s, content, six(s, 0), T0, { practice: true });
    expect(full.run.fought).toBeLessThanOrEqual(MARATHON_MAX_FIGHTS);
    expect(full.run.capped).toBe(false);
    expect(full.run.fights.length).toBeLessThanOrEqual(3);
    // A run that never loses ends at the cap (a shorter cap stands in for 200 here; a longer one is ignored).
    const capped = runMarathon(s, content, six(s, 0), T0, { maxFights: 4 });
    expect(capped.run).toMatchObject({ capped: true, wins: 4, fought: 4 });
    expect(runMarathon(s, content, [s.roster[0]!.uid], T0, { maxFights: 10_000, practice: true }).run.fought).toBeLessThanOrEqual(MARATHON_MAX_FIGHTS);
  });
});

describe("post-game gauntlets and fainted monsters", () => {
  it("never sends a fainted monster into a later fight", () => {
    const fight = { name: "Test", team: [{ species: "perseidragon", level: 40 }] };
    const team: MemberInput[] = [
      { species: "fizzlet", level: 1, uid: "weak" },
      { species: "perseidragon", level: 99, uid: "strong", stars: 5 },
      { species: "perseidragon", level: 99, uid: "strong2", stars: 5 },
    ];
    const out = runGauntlet(content, POST, team, (i) => (i < 3 ? { fight, seed: i + 1 } : null));
    const fainted = new Set<string>();
    for (const f of out.fights) {
      const start = f.result.log[0]!;
      if (start.t === "start") for (const k of fainted) expect(start.combatants.some((c) => c.key === k)).toBe(false);
      for (const r of f.result.teams[0]) if (r.fainted) fainted.add(r.uid!);
    }
    // Keys are positional; check by uid that a fainted member is gone from later results.
    const firstDown = out.fights.findIndex((f) => f.result.teams[0].some((r) => r.fainted));
    if (firstDown >= 0 && firstDown < out.fights.length - 1) {
      const down = out.fights[firstDown]!.result.teams[0].filter((r) => r.fainted).map((r) => r.uid);
      for (const f of out.fights.slice(firstDown + 1)) for (const r of f.result.teams[0]) expect(down).not.toContain(r.uid);
    }
  });
});

describe("rotation calendar", () => {
  it("matches the rotation, weather, den, event and cup functions for a fixed date", () => {
    const at = new Date(2027, 6, 1, 9).getTime(); // a week that runs into the Fourth of July
    const s = strongGame(POST, at);
    const cal = calendar(s, content, at);
    expect(cal).toHaveLength(CALENDAR_DAYS);
    for (const [i, day] of cal.entries()) {
      const d = new Date(2027, 6, 1 + i);
      expect(day.date).toBe(d.getTime());
      expect(day.weekday).toBe(d.getDay());
      expect(day.featured).toBe(featuredArea(s, content, d));
      expect(day.seasonal).toEqual(activeEvents(s, content, new Date(2027, 6, 1 + i, 12).getTime()).map((e) => e.id));
      expect(day.cup).toBe(cupForWeek(content, cupWeekOf(d)).id);
      for (const a of day.areas) {
        expect(a.weather).toBe(areaWeather(content, a.area, d));
        expect(a.events).toEqual(visibleEventsOn(s, content, d).filter((e) => e.area === a.area));
        expect(a.dens).toEqual(a.open ? content.bundle.dens.filter((den) => den.area === a.area && denOpensOn(content, den, d)).map((den) => den.id) : []);
      }
    }
    expect(cal.some((d) => d.seasonal.includes("fourth-of-july"))).toBe(true);
    expect(cal.flatMap((d) => d.areas).some((a) => a.dens.length)).toBe(true);
    // Before post-game there is no cup row; before weather there is no weather.
    const early = calendar(game(["area-rotation"]), content, at);
    expect(early.every((d) => d.cup === null && d.areas.every((a) => a.weather === undefined && a.dens.length === 0))).toBe(true);
  });
});

describe("save version 11", () => {
  it("migrates a version 10 save: no ascended stars, empty finals record, fresh post-game state, and it plays on", () => {
    const v10 = v10Fixture as unknown as GameState;
    expect(v10.version).toBe(10);
    const out = deserialize(JSON.stringify(v10));
    expect(out.version).toBe(CURRENT_SAVE_VERSION);
    expect(CURRENT_SAVE_VERSION).toBe(11);
    expect(out.roster.every((m) => m.ascended === 0)).toBe(true);
    expect(out.roster.map((m) => m.stars)).toEqual(v10.roster.map((m) => m.stars));
    expect(out.liberty).toEqual({ teams: {}, championAt: null });
    expect(out.postGame).toEqual({ cup: { week: 0, wonWeek: -1 }, marathon: { day: 0, best: 0, personalBest: 0 } });
    expect(out.clearedTourneys).toEqual(v10.clearedTourneys);
    expect(out.unlocks).toContain("league-10");
    expect(isAreaOpen(out, content, "lakeside-camp")).toBe(true);
    const next = advance(out, content, out.lastSeenAt + 30 * HOUR).state;
    expect(next.parties[0]!.battles).toBeGreaterThan(10);
    const fresh = createNewGame(content, "v11", T0);
    expect(fresh.version).toBe(CURRENT_SAVE_VERSION);
    expect(fresh.roster[0]!.ascended).toBe(0);
    expect(deserialize(JSON.stringify(fresh))).toEqual(fresh);
  });
});

describe("League 10 pacing", () => {
  // Every one of the 11 pacing seeds should clear the Liberty League Finals within 300 hours of
  // bot time (`npm run pacing:check` runs all 11). These are the three slowest seeds at Phase 7a.
  for (const seed of ["pacing-1", "pacing-6", "pacing-10"]) {
    it(`clears the Liberty League Finals within 300 hours (bot time) on ${seed}`, () => {
      const r = simulatePlaythrough(content, seed, 18_000, { stopAfter: "liberty-3" });
      const at = r.clearedAt;
      expect(at["liberty-1"]).toBeGreaterThan(at["space-coast-3"]!);
      expect(at["liberty-2"]).toBeGreaterThan(at["liberty-1"]!);
      expect(at["liberty-3"]).toBeGreaterThan(at["liberty-2"]!);
      expect(at["liberty-3"]).toBeLessThanOrEqual(18_000);
      expect(isChampion(r.finalState)).toBe(true);
    }, 240_000);
  }
});
