import { content } from "../src/content";
import { cupForWeek, cupProblem, cupWeekOf, runCup } from "../src/engine/cups";
import { candidatesForSpecies, speciesAvailable } from "../src/engine/fusion";
import { resummonProblem } from "../src/engine/resummon";
import { Rng } from "../src/engine/rng";
import { createMonster, createNewGame, type GameState } from "../src/engine/state";
import { encounterPool, isAreaOpen } from "../src/engine/world";
import { PROPS, FAMILY_BODIES } from "../src/ui/art/props";

/** The seven Americana families: where they unlock and the new area each one brings. */
const AMERICANA: Record<string, { unlock: string; tourney: string; area: string; topRank: string }> = {
  ballpark: { unlock: "family-ballpark", tourney: "route-66-1", area: "little-league-field", topRank: "A" },
  "car-show": { unlock: "family-car-show", tourney: "route-66-3", area: "route-66", topRank: "A" },
  "honky-tonk": { unlock: "family-honky-tonk", tourney: "bayou-bash-2", area: "saturday-night-honky-tonk", topRank: "A" },
  "friday-night": { unlock: "family-friday-night", tourney: "tornado-alley-1", area: "small-town-stadium", topRank: "A" },
  "golden-age": { unlock: "family-golden-age", tourney: "hollywood-1", area: "studio-backlot", topRank: "A" },
  "mission-control": { unlock: "family-mission-control", tourney: "space-coast-1", area: "mission-control-room", topRank: "A" },
  "grudge-match": { unlock: "post-game", tourney: "liberty-3", area: "county-armory", topRank: "A" },
};
const RANKS = ["F", "E", "D", "C", "B", "A"];
const members = (fam: string) => content.bundle.species.filter((s) => s.family === fam);
const sp = (id: string) => content.species.get(id)!;
const ALL_UNLOCKS = content.bundle.unlocks.map((u) => u.id);
/** A Monday in mid-January, outside every seasonal event window. */
const T0 = new Date(2027, 0, 11, 15, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
const WEEK = 7 * 24 * HOUR;

/** Unlock keys the player owns once the given tourney is cleared (same walk as families-fill.test.ts). */
function unlocksThrough(tourneyId: string): Set<string> {
  const owned = new Set<string>();
  const byGrant = new Map<string, string>();
  for (const t of content.bundle.tourneys) for (const g of t.grants) byGrant.set(g, t.id);
  const visit = (id: string) => {
    const t = content.tourneys.get(id)!;
    if (t.requires && byGrant.has(t.requires)) visit(byGrant.get(t.requires)!);
    for (const m of content.bundle.tourneys) if (m.track === "main" && (m.league < t.league || (m.league === t.league && m.tier < t.tier))) m.grants.forEach((g) => owned.add(g));
    t.grants.forEach((g) => owned.add(g));
  };
  visit(tourneyId);
  return owned;
}

function game(unlocks: Iterable<string>, specs: [string, number][] = [], at = T0): GameState {
  const s = createNewGame(content, "americana", at);
  s.unlocks = [...unlocks];
  const rng = Rng.fromSeed("americana-extra");
  for (const [species, level] of specs) s.roster.push(createMonster(s, content, species, level, rng, at));
  for (const m of s.roster) if (!s.discovered.includes(m.species)) s.discovered.push(m.species);
  return s;
}

/** Every family species that can turn up in the wild across a week of hours, given these unlocks. */
function wildSpecies(s: GameState, fam: string): Set<string> {
  const out = new Set<string>();
  for (const a of content.bundle.areas) {
    if (!isAreaOpen(s, content, a.id)) continue;
    for (let h = 0; h < 7 * 24; h += 1) {
      for (const e of encounterPool(s, content, a.id, T0 + h * HOUR)) if (sp(e.species).family === fam) out.add(e.species);
    }
  }
  return out;
}

describe("Americana families", () => {
  for (const [fam, spec] of Object.entries(AMERICANA)) {
    describe(fam, () => {
      it("has 14-16 species from rank F to A, branching evolutions, every tone and a family drop", () => {
        const list = members(fam);
        expect(list.length).toBeGreaterThanOrEqual(14);
        expect(list.length).toBeLessThanOrEqual(16);
        const ranks = new Set(list.map((s) => s.rank));
        for (const r of RANKS) expect(ranks.has(r as never), `${fam} rank ${r}`).toBe(true);
        expect(list.every((s) => RANKS.indexOf(s.rank) <= RANKS.indexOf(spec.topRank))).toBe(true);
        expect(list.some((s) => s.evolutions.length >= 2)).toBe(true);
        expect(new Set(list.map((s) => s.tone))).toEqual(new Set(["cute", "cool", "funny"]));
        expect(content.families.get(fam)!.drops.length).toBeGreaterThan(0);
      });

      it("keeps the rank stat budgets", () => {
        const base = { F: 90, E: 105, D: 140, C: 180, B: 225, A: 275 } as Record<string, number>;
        const growth = { F: 12, E: 13, D: 15, C: 17, B: 19, A: 21 } as Record<string, number>;
        for (const s of members(fam)) {
          expect(Math.abs(Object.values(s.baseStats).reduce((a, v) => a + v, 0) - base[s.rank]!), s.id).toBeLessThanOrEqual(11);
          expect(Math.abs(Object.values(s.growth).reduce((a, v) => a + v, 0) - growth[s.rank]!), s.id).toBeLessThanOrEqual(2);
        }
      });

      it(`is unlocked by ${spec.tourney}, and the unlock says where to find it`, () => {
        expect(content.families.get(fam)!.unlock).toBe(spec.unlock);
        expect(content.bundle.tourneys.filter((t) => t.grants.includes(spec.unlock)).map((t) => t.id)).toEqual([spec.tourney]);
        const area = content.areas.get(spec.area)!;
        expect(content.unlocks.get(spec.unlock)!.description).toContain(area.name.split(" ").slice(0, 2).join(" "));
      });

      it("spawns in the wild once its unlock is earned, at levels that fit its league, and not before", () => {
        const owned = unlocksThrough(spec.tourney);
        const after = wildSpecies(game(owned), fam);
        expect(after.size, fam).toBeGreaterThanOrEqual(8);
        expect([...after].some((id) => sp(id).rank === "F")).toBe(true);
        // The new area's encounters sit inside the level range of the league that opens it.
        const area = content.areas.get(spec.area)!;
        const league = content.tourneys.get(spec.tourney)!.league;
        const levels = content.bundle.tourneys.filter((t) => t.league === league).flatMap((t) => t.fights.flatMap((f) => f.team.map((m) => m.level)));
        for (const e of area.encounters.filter((x) => sp(x.species).family === fam)) {
          expect(e.levels[1], `${area.id} ${e.species}`).toBeLessThanOrEqual(Math.max(...levels) + 5);
        }
        owned.delete(spec.unlock);
        expect(wildSpecies(game(owned), fam).size).toBe(0);
      });

      it("draws its own portrait motif kit, not the fallback", () => {
        expect(PROPS[fam]?.length).toBeGreaterThanOrEqual(4);
        expect(FAMILY_BODIES[fam]?.length).toBeGreaterThanOrEqual(1);
      });

      it("has a bingo tag on 3+ of its innate traits and 1-2 special recipes whose child outranks both parents", () => {
        const traits = new Set(members(fam).flatMap((s) => s.innateTraits));
        const tags = new Map<string, number>();
        for (const t of traits) for (const tag of content.traits.get(t)!.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
        const own = [...tags].filter(([tag, n]) => n >= 3 && content.bundle.bingo.some((b) => b.tag === tag));
        expect(own.length).toBeGreaterThanOrEqual(1);
        const recipes = content.bundle.specialRecipes.filter((r) => sp(r.child)?.family === fam);
        expect(recipes.length).toBeGreaterThanOrEqual(1);
        expect(recipes.length).toBeLessThanOrEqual(2);
        for (const r of recipes) {
          const [a, b] = r.parents.map(sp);
          const child = sp(r.child);
          for (const p of [a!, b!]) expect(RANKS.indexOf(child.rank), r.id).toBeGreaterThan(RANKS.indexOf(p.rank));
          // A forced result: the recipe is the only child offered.
          expect(candidatesForSpecies(content, a!, b!, ALL_UNLOCKS).map((c) => c.id)).toEqual([child.id]);
        }
      });

      it("has a fusion chart row for every pairing with another everyday family", () => {
        const others = content.bundle.families.filter((f) => !f.mythic && f.id !== fam && f.id !== "roadside-legends").map((f) => f.id);
        for (const o of others) {
          const row = content.bundle.fusionChart.find((e) => e.families.includes(fam) && e.families.includes(o));
          expect(row, `${fam} + ${o}`).toBeDefined();
          expect(row!.families).toContain(row!.result);
        }
      });
    });
  }
});

describe("Grudge Match (post-game)", () => {
  const PRE_POST = ALL_UNLOCKS.filter((u) => u !== "post-game" && u !== "grudge-match-champion");

  it("can't be met, fused or re-summoned before post-game", () => {
    const s = game(PRE_POST);
    expect(isAreaOpen(s, content, "county-armory")).toBe(false);
    expect(wildSpecies(s, "grudge-match").size).toBe(0);
    // No chart row makes a Grudge Match child without a Grudge Match parent.
    for (const e of content.bundle.fusionChart) if (e.result === "grudge-match") expect(e.families).toContain("grudge-match");
    // Nothing else hands them out.
    expect(content.bundle.items.some((it) => it.egg?.pool.some((p) => sp(p.species).family === "grudge-match"))).toBe(false);
    expect(resummonProblem(s, content, "foldy")).toMatch(/owned before/);
  });

  it("opens the County Armory with post-game", () => {
    const s = game(ALL_UNLOCKS);
    expect(isAreaOpen(s, content, "county-armory")).toBe(true);
    expect(wildSpecies(s, "grudge-match").size).toBeGreaterThanOrEqual(10);
    expect(wildSpecies(s, "grudge-match").has("undisputed")).toBe(false);
  });

  it("keeps the champion out of the wild, eggs, evolution, fusion and re-summon", () => {
    const u = sp("undisputed");
    expect(u).toMatchObject({ family: "grudge-match", rank: "A", cupPrize: true });
    expect(speciesAvailable(u, ALL_UNLOCKS)).toBe(false);
    expect(content.bundle.species.some((x) => x.evolutions.some((e) => e.to === u.id))).toBe(false);
    expect(resummonProblem(game(ALL_UNLOCKS), content, u.id)).toMatch(/Grudge Match Cup/);
    // The two rank A Grudge Match parents never fuse into it.
    expect(candidatesForSpecies(content, sp("headlinerhino"), sp("cagegrizzly"), ALL_UNLOCKS).map((c) => c.id)).not.toContain(u.id);
  });
});

describe("Grudge Match Cup", () => {
  const cup = content.bundle.cups.find((c) => c.id === "grudge-match")!;
  const weekAt = (k = 0) => {
    const n = content.bundle.cups.length;
    const found: number[] = [];
    for (let i = 0; found.length <= k && i < 4 * n; i++) if (cupForWeek(content, cupWeekOf(new Date(T0 + i * WEEK))).id === cup.id) found.push(T0 + i * WEEK);
    return found[k]!;
  };
  const GRUDGE = ["headlinerhino", "cagegrizzly", "moonsaulter"];
  const STRONG = ["perseidragon", "creaturama", "bodega-sphinx"];
  function strong(at: number, grudge = GRUDGE, others = STRONG) {
    const s = game(ALL_UNLOCKS.filter((u) => u !== "grudge-match-champion"), [...grudge, ...others].map((id) => [id, 99] as [string, number]), at);
    for (const m of s.roster.slice(1)) {
      m.plus = 99;
      m.stars = 5;
    }
    return s;
  }
  const team = (s: GameState) => s.roster.slice(1).map((m) => m.uid);

  it("joins the weekly rotation from week 2974 (2027-01-04), so earlier weeks keep their cups", () => {
    expect(content.bundle.cups[content.bundle.cups.length - 1]!.id).toBe("grudge-match");
    const older = content.bundle.cups.filter((c) => c.id !== "grudge-match");
    for (let w = 2900; w < 2974; w++) expect(cupForWeek(content, w).id).toBe(older[w % older.length]!.id);
    expect(cupWeekOf(new Date(2027, 0, 4))).toBe(2974);
    expect(cup.restrict.minFamily).toEqual({ family: "grudge-match", count: 3 });
    expect(weekAt(1) - weekAt(0)).toBe(content.bundle.cups.length * WEEK);
  });

  it("needs at least three Grudge Match monsters", () => {
    const at = weekAt();
    const two = strong(at, GRUDGE.slice(0, 2), [...STRONG, "trophytron"]);
    expect(cupProblem(two, content, team(two), at)).toMatch(/at least 3 Grudge Match/);
    const three = strong(at);
    expect(cupProblem(three, content, team(three), at)).toBeNull();
  });

  it("awards the champion on the first win only, once ever", () => {
    const at = weekAt();
    const s = strong(at);
    const first = runCup(s, content, team(s), at);
    expect(first.run.won).toBe(true);
    expect(first.run.prize).toBeDefined();
    const prize = first.state.roster.find((m) => m.uid === first.run.prize)!;
    expect(prize.species).toBe("undisputed");
    expect(first.state.unlocks).toContain("grudge-match-champion");
    expect(first.state.discovered).toContain("undisputed");
    const count = (g: GameState) => g.roster.filter((m) => m.species === "undisputed").length;
    expect(count(first.state)).toBe(1);
    // Same week again, and the next time the cup comes round: rewards maybe, champion never.
    const again = runCup(first.state, content, team(s), at + HOUR);
    expect(again.run.won).toBe(true);
    expect(again.run.prize).toBeUndefined();
    const later = runCup(again.state, content, team(s), weekAt(1));
    expect(later.run.won).toBe(true);
    expect(later.run.paid).toBe(true);
    expect(later.run.prize).toBeUndefined();
    expect(count(later.state)).toBe(1);
  });

  it("awards nothing extra on a loss", () => {
    const at = weekAt();
    const s = game(ALL_UNLOCKS.filter((u) => u !== "grudge-match-champion"), [["foldy", 5], ["belldinger", 5], ["maskling", 5]], at);
    const r = runCup(s, content, team(s), at);
    expect(r.run.won).toBe(false);
    expect(r.run.prize).toBeUndefined();
    expect(r.state.unlocks).not.toContain("grudge-match-champion");
  });
});
