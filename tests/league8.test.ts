import { content, rawContent } from "../src/content";
import { loadContent } from "../src/engine/data/load";
import { runBattle } from "../src/engine/battle/sim";
import { rosterLimit } from "../src/engine/buildings";
import {
  DEN_FIRST_WIN_GOLD_STARS,
  DEN_GOLD_STARS,
  DEN_GUARANTEED_WIN,
  activeDens,
  challengeDen,
  denOpensOn,
  denProblem,
} from "../src/engine/dens";
import { placeEgg } from "../src/engine/eggs";
import { candidatesForSpecies, childStars, fuse, fusionFinder, fusionProblem } from "../src/engine/fusion";
import { ownedMember } from "../src/engine/member";
import { PERKS } from "../src/engine/perks";
import { Rng } from "../src/engine/rng";
import { RESUMMON_COST, resummonCost, resummonProblem } from "../src/engine/resummon";
import { deserialize } from "../src/engine/save/codec";
import { CURRENT_SAVE_VERSION } from "../src/engine/save/migrations";
import { SEASON_STIPEND, buyPerk, buyPerkProblem, closeSeason, closeSeasonProblem, perkCost, seasonTokens } from "../src/engine/seasons";
import { median, medianRun, pacingRuns } from "./pacing-median";
import { GOLD_STAR, MAX_STARS, STAR_COSTS, rankUp, rankUpProblem } from "../src/engine/stars";
import { createMonster, createNewGame, type GameState } from "../src/engine/state";
import { STAR_STAT_BONUS, computeStats } from "../src/engine/stats";
import { guideTotals } from "../src/engine/fieldguide";
import { entryProblem, originProblem, runTourney, teamProblem } from "../src/engine/tourney";
import { areaWeather } from "../src/engine/weather";
import { OFFLINE_CAP_MS, advance, assignParty, isAreaOpen, offlineCap, partySlots } from "../src/engine/world";
import v8Fixture from "./fixtures/save-v8.json";

/** A Monday in mid-January, outside every event window. */
const T0 = new Date(2027, 0, 11, 15, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const L7 = [
  "area-corner-store", "scout-party-2", "fusion-same-family", "gear-slot-1", "area-fairgrounds", "family-hometown", "raising-care", "eggs", "ranch-buildings",
  "league-3", "fusion-cross-family", "area-rest-stop", "trait-grid", "area-rotation", "league-4", "skill-inheritance", "area-porch-pier",
  "gear-crafting", "side-quests", "league-5", "plus-levels", "area-old-mine", "gear-enhancement", "expeditions", "league-6",
  "special-recipes", "expeditions-far", "area-subway", "field-guide-resummon", "area-rooftops", "gear-slot-2", "league-7",
  "weather-affinities", "gear-sets", "area-storm-cellar", "trait-grid-4x4", "relics",
];
const L8 = [...L7, "league-8"];
const T1 = [...L8, "star-ranks", "area-video-store"];
const T2 = [...T1, "legendary-dens"];
const ALL = [...T2, "seasons", "league-9"];

function game(unlocks: string[] = L8, specs: [string, number][] = [], at = T0): GameState {
  const s = createNewGame(content, "league8", at);
  s.unlocks = [...unlocks];
  const rng = Rng.fromSeed("extra8");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, at));
  for (const m of s.roster) if (!s.discovered.includes(m.species)) s.discovered.push(m.species);
  return s;
}
const sp = (id: string) => content.species.get(id)!;
const t = (id: string) => content.tourneys.get(id)!;
const NEW = content.bundle.species.filter((s) => s.family === "drive-in" || s.family === "video-rental");
const LEGENDS = content.bundle.species.filter((s) => s.legendary);
/** A team that clears every League 8 tier. */
const STRONG: [string, number][] = [["creaturama", 99], ["rewyrm", 99], ["midnight-harvester", 99], ["candle-keeper", 99], ["concourse-colossus", 99]];
function strongGame(unlocks: string[]) {
  const s = game(unlocks, STRONG);
  for (const m of s.roster.slice(1)) {
    m.plus = 60;
    m.stars = 5;
  }
  return s;
}
const team = (s: GameState) => s.roster.slice(1).map((m) => m.uid);

describe("League 8 content", () => {
  it("adds two movie-night families of 17-18 species, F through A, with evolutions and terrain", () => {
    for (const fam of ["drive-in", "video-rental"]) {
      const list = NEW.filter((s) => s.family === fam);
      expect(list.length).toBeGreaterThanOrEqual(17);
      expect(list.length).toBeLessThanOrEqual(18);
      expect(new Set(list.map((s) => s.rank))).toEqual(new Set(["F", "E", "D", "C", "B", "A"]));
      expect(list.filter((s) => s.evolutions.length >= 2).length).toBeGreaterThanOrEqual(2);
      expect(new Set(list.map((s) => s.tone))).toEqual(new Set(["cute", "cool", "funny"]));
      expect(list.every((s) => s.terrain)).toBe(true);
      expect(content.families.get(fam)!.unlock).toBe("league-8");
    }
  });

  it("adds six rank S legendaries in their own family, each with one den", () => {
    expect(LEGENDS).toHaveLength(6);
    expect(LEGENDS.every((s) => s.rank === "S" && s.family === "roadside-legends" && s.evolutions.length === 0)).toBe(true);
    expect(content.families.get("roadside-legends")).toMatchObject({ legendary: true, unlock: "legendary-dens" });
    expect(new Set(content.bundle.dens.map((d) => d.species))).toEqual(new Set(LEGENDS.map((s) => s.id)));
    // Dens attach to both League 8 areas and to older ones.
    const areas = new Set(content.bundle.dens.map((d) => d.area));
    expect(areas.has("drive-in") && areas.has("video-store")).toBe(true);
    expect([...areas].filter((a) => a !== "drive-in" && a !== "video-store").length).toBeGreaterThanOrEqual(3);
    // Legendaries stay out of the wild, eggs, recipes and the fusion chart.
    expect(content.bundle.areas.some((a) => a.encounters.some((e) => sp(e.species).legendary))).toBe(false);
    expect(content.bundle.fusionChart.some((e) => [...e.families, e.result].includes("roadside-legends"))).toBe(false);
    const bad = structuredClone(rawContent);
    bad.areas[0]!.encounters.push({ species: "great-twine", weight: 1, levels: [1, 2] } as never);
    expect(() => loadContent(bad)).toThrow(/legendary great-twine can't be a wild encounter/);
  });

  it("brings the game to at least 235 species", () => {
    expect(content.species.size).toBeGreaterThanOrEqual(235);
  });

  it("keeps the rank stat budgets, with rank S at 330 base and 24 growth", () => {
    const base = { F: 90, E: 105, D: 140, C: 180, B: 225, A: 275, S: 330 } as const;
    const growth = { F: 12, E: 13, D: 15, C: 17, B: 19, A: 21, S: 24 } as const;
    for (const s of [...NEW, ...LEGENDS]) {
      const r = s.rank as keyof typeof base;
      expect(Math.abs(Object.values(s.baseStats).reduce((a, v) => a + v, 0) - base[r]), s.id).toBeLessThanOrEqual(11);
      expect(Math.abs(Object.values(s.growth).reduce((a, v) => a + v, 0) - growth[r]), s.id).toBeLessThanOrEqual(2);
    }
  });

  it("has the Hollywood Showdown: three tiers of six fights at level 95-99, teams of five, climbing opponent stars", () => {
    expect(t("hollywood-1")).toMatchObject({ league: 8, tier: 1, track: "main", requires: "league-8", teamSize: 5, grants: ["star-ranks", "area-video-store", "family-golden-age"] });
    expect(t("hollywood-2")).toMatchObject({ league: 8, tier: 2, requires: "area-video-store", teamSize: 5, grants: ["legendary-dens"] });
    expect(t("hollywood-3")).toMatchObject({ league: 8, tier: 3, requires: "legendary-dens", teamSize: 5, grants: ["seasons", "league-9"] });
    const stars: Record<string, [number, number]> = { "hollywood-1": [0, 1], "hollywood-2": [1, 2], "hollywood-3": [2, 4] };
    for (const [id, [lo, hi]] of Object.entries(stars)) {
      const tour = t(id);
      expect(tour.fights).toHaveLength(6);
      expect(tour.rules).toContain("No healing between fights");
      const members = tour.fights.flatMap((f) => f.team);
      expect(Math.min(...members.map((m) => m.level))).toBeGreaterThanOrEqual(95);
      expect(Math.max(...members.map((m) => m.level))).toBeLessThanOrEqual(99);
      const st = members.map((m) => m.stars ?? 0);
      expect(Math.min(...st)).toBe(lo);
      expect(Math.max(...st)).toBe(hi);
      expect(tour.items.some((i) => i.item === GOLD_STAR)).toBe(true);
    }
    expect(t("tornado-alley-3").grants).toContain("league-8");
    expect(content.unlocks.get("league-8")!.description).not.toMatch(/coming soon/i);
    // League 10 is the last league: nothing is left "coming soon".
    expect(content.bundle.unlocks.some((u) => /coming soon/i.test(u.description))).toBe(false);
  });

  it("adds two League 8 areas with weekly event spawns, special recipes and a Gold Star expedition", () => {
    for (const id of ["drive-in", "video-store"]) {
      const a = content.areas.get(id)!;
      expect(a.encounters.filter((e) => e.event && e.schedule?.days).length).toBeGreaterThanOrEqual(2);
      expect(a.terrain && a.weather?.length).toBeTruthy();
    }
    expect(content.areas.get("drive-in")!.unlock).toBe("league-8");
    expect(content.areas.get("video-store")!.unlock).toBe("area-video-store");
    const mine = content.bundle.specialRecipes.filter((r) => [r.child, ...r.parents].some((p) => NEW.some((s) => s.id === p)));
    expect(mine.length).toBeGreaterThanOrEqual(2);
    expect(content.bundle.expeditions.some((d) => d.unlock === "star-ranks" && d.loot.some((l) => l.item === GOLD_STAR))).toBe(true);
  });
});

describe("Hollywood Showdown tier grants", () => {
  it("is locked before League 8 and each tier grants its unlocks on a first clear", () => {
    const before = strongGame(L7);
    expect(() => runTourney(before, content, "hollywood-1", team(before), T0)).toThrow(/locked/);
    expect(isAreaOpen(before, content, "drive-in")).toBe(false);
    let s = strongGame(L8);
    expect(isAreaOpen(s, content, "drive-in")).toBe(true);
    expect(isAreaOpen(s, content, "video-store")).toBe(false);
    const r1 = runTourney(s, content, "hollywood-1", team(s), T0);
    expect(r1.run.won).toBe(true);
    expect(r1.run.granted).toEqual(["star-ranks", "area-video-store", "family-golden-age"]);
    expect(r1.state.inventory[GOLD_STAR]).toBe(15);
    s = r1.state;
    expect(isAreaOpen(s, content, "video-store")).toBe(true);
    const r2 = runTourney(s, content, "hollywood-2", team(s), T0);
    expect(r2.run.granted).toEqual(["legendary-dens"]);
    const r3 = runTourney(r2.state, content, "hollywood-3", team(s), T0);
    expect(r3.run.granted).toEqual(["seasons", "league-9"]);
    expect(r3.state.unlocks).toEqual(expect.arrayContaining(ALL));
  });

  it("passes opponent stars into battle", () => {
    const fight = t("hollywood-3").fights[5]!;
    const starred = fight.team.find((m) => (m.stars ?? 0) >= 3)!;
    const hp = (stars?: number) =>
      runBattle(content, { seed: 1, teams: [{ name: "A", members: [{ species: "fizzlet", level: 5 }] }, { name: "B", members: [{ species: starred.species, level: 99, stars }] }] }).teams[1][0]!.maxHp;
    expect(hp(starred.stars) / hp()).toBeCloseTo(1 + starred.stars! * STAR_STAT_BONUS, 2);
  });
});

describe("star ranks", () => {
  const ranked = (stars = 0, level = 99) => {
    const s = game(T1, [["creaturama", level]]);
    const m = s.roster[1]!;
    m.stars = stars;
    s.gold = 2_000_000;
    s.inventory[GOLD_STAR] = 200;
    return { s, uid: m.uid };
  };

  it("is inert before Star Ranks and needs a level 99 monster", () => {
    const { s, uid } = ranked();
    s.unlocks = L8;
    expect(rankUpProblem(s, content, uid)).toMatch(/Star ranks unlock/);
    expect(() => rankUp(s, content, uid, T0)).toThrow(/Star ranks unlock/);
    const low = ranked(0, 98);
    expect(rankUpProblem(low.s, content, low.uid)).toMatch(/level 99/);
  });

  it("costs Gold Stars and gold, rising per star, and caps at five", () => {
    let { s, uid } = ranked();
    for (let i = 0; i < MAX_STARS; i++) {
      const gold = s.gold;
      const stars = s.inventory[GOLD_STAR]!;
      s = rankUp(s, content, uid, T0);
      expect(s.gold).toBe(gold - STAR_COSTS[i]!.gold);
      expect(s.inventory[GOLD_STAR]).toBe(stars - STAR_COSTS[i]!.goldStars);
      expect(s.roster[1]!.stars).toBe(i + 1);
      expect(s.roster[1]!.level).toBe(99);
    }
    for (let i = 1; i < STAR_COSTS.length; i++) {
      expect(STAR_COSTS[i]!.gold).toBeGreaterThan(STAR_COSTS[i - 1]!.gold);
      expect(STAR_COSTS[i]!.goldStars).toBeGreaterThan(STAR_COSTS[i - 1]!.goldStars);
    }
    expect(rankUpProblem(s, content, uid)).toMatch(/Already at 5 stars/);
    const poor = ranked();
    poor.s.inventory[GOLD_STAR] = 1;
    expect(rankUpProblem(poor.s, content, poor.uid)).toMatch(/Needs 2 Gold Stars/);
    poor.s.inventory[GOLD_STAR] = 5;
    poor.s.gold = 10;
    expect(rankUpProblem(poor.s, content, poor.uid)).toMatch(/Needs 20000 gold/);
  });

  it("adds 5% to every stat per star, in battle too", () => {
    const { s, uid } = ranked(3);
    const m = s.roster.find((r) => r.uid === uid)!;
    const plain = computeStats(sp(m.species), { ...m, stars: 0 });
    const starred = computeStats(sp(m.species), m);
    for (const k of ["hp", "atk", "def", "wis", "agi"] as const) expect(starred[k] / plain[k]).toBeCloseTo(1.15, 2);
    expect(ownedMember(s, content, m).stars).toBe(3);
  });

  it("passes floor(average parent stars / 2) to a fused child", () => {
    expect(childStars({ stars: 5 }, { stars: 5 })).toBe(2);
    expect(childStars({ stars: 5 }, { stars: 2 })).toBe(1);
    expect(childStars({ stars: 1 }, { stars: 2 })).toBe(0);
    expect(childStars({ stars: 4 }, { stars: 4 })).toBe(2);
    const s = game(T1, [["rutbelly", 50], ["marqueen", 50]]);
    s.roster[1]!.stars = 4;
    s.roster[2]!.stars = 3;
    const child = candidatesForSpecies(content, sp("rutbelly"), sp("marqueen"), s.unlocks)[0]!;
    const out = fuse(s, content, s.roster[1]!.uid, s.roster[2]!.uid, child.id, T0);
    expect(out.child.stars).toBe(1);
    expect(out.child.origin).toBe("fused");
  });
});

describe("legendary dens", () => {
  const dateOf = (d: number) => new Date(T0 + d * DAY);

  it("open only on their weekdays and in their weather, and only once dens are owned", () => {
    for (const den of content.bundle.dens) {
      let open = 0;
      let shut = 0;
      for (let d = 0; d < 70; d++) {
        const date = dateOf(d);
        const want = (!den.days || den.days.includes(date.getDay())) && (!den.weather || den.weather.includes(areaWeather(content, den.area, date)));
        expect(denOpensOn(content, den, date), `${den.id} day ${d}`).toBe(want);
        if (want) open++;
        else shut++;
      }
      expect(open, den.id).toBeGreaterThan(0);
      expect(shut, den.id).toBeGreaterThan(0);
    }
    const lastReel = content.dens.get("last-reel")!;
    const day = Array.from({ length: 70 }, (_, d) => d).find((d) => denOpensOn(content, lastReel, dateOf(d)))!;
    const at = T0 + day * DAY;
    expect(activeDens(game(T2), content, at).map((d) => d.id)).toContain("last-reel");
    // Inert before the unlock, and a den in an area that isn't open stays shut.
    expect(activeDens(game(T1), content, at)).toEqual([]);
    expect(denProblem(game(T1), content, "last-reel", ["m1"], at)).toMatch(/Legendary dens open with/);
    const noArea = game(T2.filter((u) => u !== "league-8"));
    expect(activeDens(noArea, content, at).map((d) => d.id)).not.toContain("last-reel");
    // On a day it isn't open, it can't be challenged.
    const closed = Array.from({ length: 70 }, (_, d) => d).find((d) => !denOpensOn(content, lastReel, dateOf(d)))!;
    expect(denProblem(game(T2), content, "last-reel", ["m1"], T0 + closed * DAY)).toMatch(/isn't open today/);
  });

  /** The first day the twine den is open, and a strong team. */
  const twineDay = () => {
    const den = content.dens.get("twine-gazebo")!;
    const d = Array.from({ length: 14 }, (_, i) => i).find((i) => denOpensOn(content, den, dateOf(i)))!;
    return T0 + d * DAY;
  };

  it("pays Gold Stars on a win, once per den per day, and the day never rolls back", () => {
    const at = twineDay();
    const s = strongGame(T2);
    const r = challengeDen(s, content, "twine-gazebo", team(s), at);
    expect(r.run.won).toBe(true);
    expect(r.run.goldStars).toBe(DEN_GOLD_STARS + DEN_FIRST_WIN_GOLD_STARS);
    expect(r.state.inventory[GOLD_STAR]).toBe(DEN_GOLD_STARS + DEN_FIRST_WIN_GOLD_STARS);
    expect(r.state.dens.wins["twine-gazebo"]).toBe(1);
    expect(r.state.season.densBeaten).toEqual(["twine-gazebo"]);
    expect(denProblem(r.state, content, "twine-gazebo", team(s), at + HOUR)).toMatch(/Already won today/);
    // A clock set back a week can't reopen it.
    expect(denProblem(r.state, content, "twine-gazebo", team(s), at - 7 * DAY)).toMatch(/Already won today/);
    const next = Array.from({ length: 14 }, (_, i) => at + (i + 1) * DAY).find((x) => denOpensOn(content, content.dens.get("twine-gazebo")!, new Date(x)))!;
    expect(denProblem(r.state, content, "twine-gazebo", team(s), next)).toBeNull();
    const again = challengeDen(r.state, content, "twine-gazebo", team(s), next);
    expect(again.run.goldStars).toBe(DEN_GOLD_STARS);
  });

  it("rolls a deterministic seeded tame chance and always tames on the fourth win", () => {
    const at = twineDay();
    const s = strongGame(T2);
    // Same state, same result.
    expect(challengeDen(s, content, "twine-gazebo", team(s), at)).toEqual(challengeDen(s, content, "twine-gazebo", team(s), at));
    // Across RNG seeds some first wins tame and some don't (25%).
    let tamed = 0;
    let missState: GameState | null = null;
    for (let i = 0; i < 40; i++) {
      const x = structuredClone(s);
      x.rng = Rng.fromSeed(`den-${i}`).state();
      const r = challengeDen(x, content, "twine-gazebo", team(x), at);
      if (r.run.tamed) tamed++;
      else missState ??= x;
    }
    expect(tamed).toBeGreaterThan(2);
    expect(tamed).toBeLessThan(25);
    // A seed whose roll misses still tames when it's the fourth win.
    const fourth = structuredClone(missState!);
    expect(challengeDen(fourth, content, "twine-gazebo", team(fourth), at).run.tamed).toBeUndefined();
    fourth.dens.wins["twine-gazebo"] = DEN_GUARANTEED_WIN - 1;
    const r = challengeDen(fourth, content, "twine-gazebo", team(fourth), at);
    expect(r.run.wins).toBe(DEN_GUARANTEED_WIN);
    const legend = r.state.roster.find((m) => m.uid === r.run.tamed)!;
    expect(legend).toMatchObject({ species: "great-twine", level: 99, origin: "legendary", stars: 0 });
    expect(r.state.discovered).toContain("great-twine");
    expect(r.state.dens.tamed).toEqual(["twine-gazebo"]);
    // While one is on the ranch there are no more rolls, even on later wins.
    const after = structuredClone(r.state);
    after.dens.lastWin = {};
    const again = challengeDen(after, content, "twine-gazebo", team(fourth), at);
    expect(again.run.won).toBe(true);
    expect(again.run.tamed).toBeUndefined();
    // A full barn skips the roll too.
    const full = structuredClone(fourth);
    while (full.roster.length < rosterLimit(full)) full.roster.push(createMonster(full, content, "fizzlet", 5, new Rng(full.rng), T0));
    const f = challengeDen(full, content, "twine-gazebo", team(fourth), at);
    expect(f.run).toMatchObject({ won: true, barnFull: true });
    expect(f.run.tamed).toBeUndefined();
  });

  it("refuses legendaries in fusion, as fusion children and in re-summon", () => {
    const s = game(T2, [["great-twine", 99], ["twine-titan", 99], ["great-twine", 99]]);
    const [, legend, twin, legend2] = s.roster;
    expect(fusionProblem(s, content, legend!, twin!)).toMatch(/Legendaries can't be fused/);
    expect(fusionProblem(s, content, legend!, legend2!)).toMatch(/Legendaries can't be fused/);
    expect(() => fuse(s, content, legend!.uid, twin!.uid, "twine-titan", T0)).toThrow(/Legendaries/);
    expect(fusionFinder(s, content, "great-twine")).toEqual([]);
    // No pair of ordinary monsters can make a legendary.
    const a = content.bundle.species.filter((x) => x.rank === "A" && !x.event);
    for (const x of a) for (const y of a) expect(candidatesForSpecies(content, x, y, ALL).some((c) => c.legendary)).toBe(false);
    s.gold = 1_000_000;
    expect(resummonProblem(s, content, "great-twine")).toMatch(/Legendaries can't be re-summoned/);
  });
});

describe("Seasons", () => {
  /** A cleared-up save with every League 8 unlock, monsters with stars, plus, gear and traits. */
  const seasoned = () => {
    let s = strongGame(L8);
    for (const id of ["hollywood-1", "hollywood-2", "hollywood-3"]) s = runTourney(s, content, id, team(s), T0).state;
    for (const id of content.bundle.tourneys.filter((x) => x.league < 8).map((x) => x.id)) if (!s.clearedTourneys.includes(id)) s.clearedTourneys.push(id);
    s.roster[1]!.traits[0] = "carbonated";
    s = assignParty(s, content, "drive-in", team(s).slice(0, 3), T0);
    s.season.densBeaten = ["twine-gazebo", "last-reel"];
    return s;
  };

  it("is inert before the Seasons unlock", () => {
    const s = game(T2);
    expect(closeSeasonProblem(s)).toMatch(/Seasons unlock/);
    expect(() => closeSeason(s, content, T0)).toThrow(/Seasons unlock/);
    s.season.tokens = 100;
    expect(buyPerkProblem(s, "xp")).toMatch(/Seasons unlock/);
    expect(s.season).toEqual({ number: 1, tokens: 100, perks: {}, densBeaten: [], pastClears: [] });
  });

  it("pays tokens by the formula: league sum and side cups over 4, 3 per den, Field Guide % over 10", () => {
    const s = seasoned();
    const main = s.clearedTourneys.map((id) => t(id)).filter((x) => x.track === "main").reduce((a, x) => a + x.league, 0);
    const side = s.clearedTourneys.map((id) => t(id)).filter((x) => x.track === "side").length;
    expect(main).toBe(3 * (1 + 2 + 3 + 4 + 5 + 6 + 7 + 8) - 1);
    const want = Math.floor((main + 2 * side) / 4) + 3 * 2 + Math.floor(guideTotals(s, content).percent / 10);
    expect(seasonTokens(s, content)).toMatchObject({ mainLeagues: main, sideCups: side, dens: 2, total: want });
  });

  it("closes the Season: resets exactly tourney clears, gold and levels, and keeps everything else", () => {
    const s = seasoned();
    const tokens = seasonTokens(s, content).total;
    const { state: out, tokens: paid } = closeSeason(s, content, T0 + HOUR);
    expect(paid).toBe(tokens);
    expect(out.season).toMatchObject({ number: 2, tokens, densBeaten: [] });
    expect(out.season.pastClears.sort()).toEqual([...s.clearedTourneys].sort());
    expect(out.clearedTourneys).toEqual([]);
    expect(out.gold).toBe(SEASON_STIPEND);
    expect(out.roster.every((m) => m.level === 1 && m.xp === 0)).toBe(true);
    // Kept: unlocks and systems, stars, plus, gear, traits, skills, items, Field Guide, parties.
    expect(out.unlocks).toEqual(s.unlocks);
    for (const k of ["stars", "plus", "gear", "traits", "skills", "species", "potentials", "origin"] as const) {
      expect(out.roster.map((m) => m[k])).toEqual(s.roster.map((m) => m[k]));
    }
    for (const k of ["inventory", "relics", "discovered", "recipesFound", "gearBag", "dens", "parties", "buildings", "expeditions", "guideRewards"] as const) {
      expect(out[k]).toEqual(s[k]);
    }
    // Scouting areas stay open because unlocks are kept.
    expect(isAreaOpen(out, content, "video-store")).toBe(true);
  });

  it("re-clears pay first-clear gold and XP again but never re-grant unlocks or items", () => {
    const s = seasoned();
    const out = closeSeason(s, content, T0).state;
    const levelled = structuredClone(out);
    for (const m of levelled.roster.slice(1)) m.level = 99;
    const first = runTourney(strongGame(L8), content, "hollywood-1", team(s), T0).run;
    const again = runTourney(levelled, content, "hollywood-1", team(s), T0);
    expect(again.run).toMatchObject({ won: true, firstClear: true, granted: [], items: [] });
    expect(again.run.gold).toBe(first.gold);
    expect(again.state.unlocks).toEqual(out.unlocks);
    expect(again.state.inventory[GOLD_STAR] ?? 0).toBe(out.inventory[GOLD_STAR] ?? 0);
    expect(again.state.clearedTourneys).toEqual(["hollywood-1"]);
    // XP flows again: a level 1 team in an early cup levels up.
    const cup = runTourney(out, content, "backyard-brawl-1", team(out).slice(0, 3), T0);
    expect(cup.run).toMatchObject({ won: true, firstClear: true, granted: [], items: [] });
    expect(cup.run.levelUps.length).toBeGreaterThan(0);
  });

  it("can't be closed again until this Season's Showdown final is won", () => {
    const out = closeSeason(seasoned(), content, T0).state;
    expect(closeSeasonProblem(out)).toMatch(/Hollywood Showdown final this Season/);
    expect(() => closeSeason(out, content, T0)).toThrow(/this Season/);
    const unearned = seasoned();
    unearned.clearedTourneys = unearned.clearedTourneys.filter((id) => id !== "hollywood-3");
    expect(closeSeasonProblem(unearned)).toMatch(/this Season/);
  });

  it("idle catch-up still works right after closing", () => {
    const out = closeSeason(seasoned(), content, T0).state;
    const next = advance(out, content, T0 + 3 * HOUR).state;
    expect(next.parties[0]!.battles).toBeGreaterThan(100);
    expect(next.lastSeenAt).toBe(T0 + 3 * HOUR);
  });

  it("sells perks for tokens, rank by rank, and the perks apply", () => {
    let s = closeSeason(seasoned(), content, T0).state;
    s.season.tokens = 500;
    expect(PERKS.length).toBeGreaterThanOrEqual(6);
    expect(PERKS.length).toBeLessThanOrEqual(8);
    const xp = PERKS.find((p) => p.id === "xp")!;
    expect(perkCost(s, xp)).toBe(xp.cost);
    s = buyPerk(s, "xp", T0);
    expect(s.season.tokens).toBe(500 - xp.cost);
    expect(perkCost(s, xp)).toBe(xp.cost * 2);
    for (const id of ["offline", "offline", "scout", "eggs", "resummon", "gold"]) s = buyPerk(s, id, T0);
    expect(buyPerkProblem(s, "scout")).toMatch(/max rank/);
    const broke = structuredClone(s);
    broke.season.tokens = 0;
    expect(buyPerkProblem(broke, "stipend")).toMatch(/Needs 3 Season Tokens/);
    expect(offlineCap(s)).toBe(OFFLINE_CAP_MS + 2 * HOUR);
    expect(partySlots(s)).toBe(partySlots(seasoned()) + 1);
    expect(resummonCost(content, "fizzlet", s)).toBe(Math.round(RESUMMON_COST.F * 0.8));
    s.inventory["drive-in-egg"] = 1;
    const egg = placeEgg(s, content, "drive-in-egg", T0).incubator.at(-1)!;
    expect(egg.hatchAt - T0).toBe(Math.round(300 * 60_000 * 0.85));
    // Box Office: +10% gold on tourney prizes.
    const plain = runTourney(game(["area-corner-store"], [["creaturama", 99]]), content, "backyard-brawl-2", ["m2"], T0).run.gold;
    const perked = game(["area-corner-store"], [["creaturama", 99]]);
    perked.season.perks = { gold: 1 };
    expect(runTourney(perked, content, "backyard-brawl-2", ["m2"], T0).run.gold).toBe(Math.round(plain * 1.1));
    // Producer's Advance raises the next stipend.
    s.unlocks = ALL;
    s = buyPerk(s, "stipend", T0);
    s.clearedTourneys.push("hollywood-3");
    expect(closeSeason(s, content, T0).state.gold).toBe(SEASON_STIPEND + 15_000);
  });
});

describe("Saturday Matinee Cup (no fusions allowed)", () => {
  it("lets in tamed, hatched, starter and unknown-origin monsters but not fused or re-summoned ones", () => {
    const cup = t("saturday-matinee");
    expect(cup).toMatchObject({ track: "side", league: 8, requires: "league-8", restrict: { noFused: true } });
    expect(entryProblem(content, cup, "creaturama")).toBeNull();
    for (const origin of ["tamed", "hatched", "starter", "legendary", "unknown"] as const) expect(originProblem(cup, { origin })).toBeNull();
    expect(originProblem(cup, { origin: "fused" })).toMatch(/No fusions allowed/);
    expect(originProblem(cup, { origin: "summoned" })).toMatch(/No fusions allowed/);
    expect(originProblem(t("hollywood-1"), { origin: "fused" })).toBeNull();
    const s = strongGame(L8);
    s.roster[2]!.origin = "fused";
    expect(teamProblem(s, content, cup, [s.roster[1]!.uid, s.roster[2]!.uid])).toMatch(/No fusions allowed/);
    expect(() => runTourney(s, content, "saturday-matinee", [s.roster[2]!.uid], T0)).toThrow(/No fusions allowed/);
    const r = runTourney(s, content, "saturday-matinee", [s.roster[1]!.uid, s.roster[3]!.uid, s.roster[4]!.uid], T0);
    expect(r.run.won).toBe(true);
    expect(content.bundle.tourneys.filter((x) => x.track === "side").length).toBeGreaterThanOrEqual(8);
  });

  it("records where new monsters come from", () => {
    const s = createNewGame(content, "origins", T0);
    expect(s.roster[0]!.origin).toBe("starter");
    s.unlocks = [...ALL];
    s.gold = 1_000_000;
    s.inventory["rental-egg"] = 1;
    const placed = placeEgg(s, content, "rental-egg", T0);
    const hatched = advance(placed, content, T0 + 6 * HOUR).state;
    expect(hatched.roster.at(-1)!.origin).toBe("hatched");
  });
});

describe("save version 9", () => {
  it("migrates a version 8 save: no stars, origins by best guess, empty dens and Season 1, and it plays on", () => {
    const v8 = v8Fixture as unknown as GameState;
    expect(v8.version).toBe(8);
    const out = deserialize(JSON.stringify(v8));
    expect(out.version).toBe(CURRENT_SAVE_VERSION);
    expect(CURRENT_SAVE_VERSION).toBeGreaterThanOrEqual(9);
    expect(out.roster.every((m) => m.stars === 0)).toBe(true);
    for (const m of out.roster) {
      const before = v8.roster.find((r) => r.uid === m.uid)!;
      expect(m.origin).toBe(before.plus > 0 ? "fused" : m.uid === "m1" ? "starter" : "unknown");
    }
    expect(out.roster.some((m) => m.origin === "fused")).toBe(true);
    expect(out.dens).toEqual({ wins: {}, lastWin: {}, tamed: [] });
    expect(out.season).toEqual({ number: 1, tokens: 0, perks: {}, densBeaten: [], pastClears: [] });
    expect(out.roster.map((m) => m.traits)).toEqual(v8.roster.map((m) => m.traits));
    expect(out.roster.map((m) => m.gear)).toEqual(v8.roster.map((m) => m.gear));
    expect(out.unlocks).toContain("league-8");
    expect(isAreaOpen(out, content, "drive-in")).toBe(true);
    const next = advance(out, content, out.lastSeenAt + 30 * HOUR).state;
    expect(next.parties[0]!.battles).toBeGreaterThan(10);
    const fresh = createNewGame(content, "v9", T0);
    expect(fresh).toMatchObject({ version: CURRENT_SAVE_VERSION, dens: { tamed: [] }, season: { number: 1 } });
    expect(fresh.roster[0]).toMatchObject({ stars: 0, origin: "starter" });
    expect(deserialize(JSON.stringify(fresh))).toEqual(fresh);
  });
});

describe("League 8 pacing", () => {
  // Phase 7a: the bot now tames high-level rank B and A monsters in the League 8 areas, so the
  // design target is a median near 110 hours (`npm run pacing -- 11 18000`). Median of three
  // fixed seeds (see pacing-median.ts).
  it("clears the Hollywood Showdown final in order, roughly 110 hours in (bot time, median of 3 seeds)", () => {
    const runs = pacingRuns(content, "hollywood-3");
    for (const { clearedAt: at } of runs) {
      expect(at["hollywood-1"]).toBeGreaterThan(at["tornado-alley-3"]!);
      expect(at["hollywood-2"]).toBeGreaterThan(at["hollywood-1"]!);
      expect(at["hollywood-3"]).toBeGreaterThan(at["hollywood-2"]!);
    }
    expect(median(runs.map((r) => r.clearedAt["hollywood-3"]! - r.clearedAt["tornado-alley-3"]!))).toBeGreaterThanOrEqual(300);
    const t = median(runs.map((r) => r.clearedAt["hollywood-3"]));
    expect(t).toBeGreaterThanOrEqual(4400);
    expect(t).toBeLessThanOrEqual(8800);
    const r = medianRun(runs, "hollywood-3");
    expect(r.finalState.unlocks).toEqual(expect.arrayContaining(ALL));
    // The bot used star ranks to get past the level 99 ceiling.
    expect(r.finalState.roster.filter((m) => m.stars > 0).length).toBeGreaterThanOrEqual(5);
  }, 300_000);
});
