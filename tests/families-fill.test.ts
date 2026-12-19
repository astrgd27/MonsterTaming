import { content } from "../src/content";
import { PROPS, FAMILY_BODIES } from "../src/ui/art/props";

/** The six everyday families that were declared at launch and filled afterwards. */
const FILLED: Record<string, { unlock: string; tourney: string; topRank: string }> = {
  laundromat: { unlock: "family-laundromat", tourney: "picnic-cup", topRank: "B" },
  "school-days": { unlock: "family-school-days", tourney: "county-fair-1", topRank: "B" },
  "kitchen-drawer": { unlock: "family-kitchen-drawer", tourney: "county-fair-3", topRank: "B" },
  "mall-arcade": { unlock: "family-mall-arcade", tourney: "route-66-2", topRank: "A" },
  "yard-sale": { unlock: "family-yard-sale", tourney: "bayou-bash-1", topRank: "B" },
  "main-street": { unlock: "family-main-street", tourney: "gold-rush-1", topRank: "A" },
};
const RANKS = ["F", "E", "D", "C", "B", "A"];
const members = (fam: string) => content.bundle.species.filter((s) => s.family === fam);

/** Unlock keys the player owns once the given tourney is cleared, following each tourney's requirement chain. */
function unlocksThrough(tourneyId: string): Set<string> {
  const owned = new Set<string>();
  const byGrant = new Map<string, string>();
  for (const t of content.bundle.tourneys) for (const g of t.grants) byGrant.set(g, t.id);
  const visit = (id: string) => {
    const t = content.tourneys.get(id)!;
    if (t.requires && byGrant.has(t.requires)) visit(byGrant.get(t.requires)!);
    // Main-track tourneys earlier in the same or lower league count as cleared too.
    for (const m of content.bundle.tourneys) if (m.track === "main" && (m.league < t.league || (m.league === t.league && m.tier < t.tier))) m.grants.forEach((g) => owned.add(g));
    t.grants.forEach((g) => owned.add(g));
  };
  visit(tourneyId);
  return owned;
}

describe("filled everyday families", () => {
  for (const [fam, spec] of Object.entries(FILLED)) {
    describe(fam, () => {
      it("has 14+ species from rank F up to its top rank, with branching evolutions and every tone", () => {
        const list = members(fam);
        expect(list.length).toBeGreaterThanOrEqual(14);
        const ranks = new Set(list.map((s) => s.rank));
        for (const r of RANKS.slice(0, RANKS.indexOf(spec.topRank) + 1)) expect(ranks.has(r as never), `${fam} rank ${r}`).toBe(true);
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

      it(`is unlocked by ${spec.tourney}`, () => {
        expect(content.families.get(fam)!.unlock).toBe(spec.unlock);
        expect(content.tourneys.get(spec.tourney)!.grants).toContain(spec.unlock);
        expect(content.bundle.tourneys.filter((t) => t.grants.includes(spec.unlock)).map((t) => t.id)).toEqual([spec.tourney]);
      });

      it("spawns in an area that is open once its unlock is earned", () => {
        const owned = unlocksThrough(spec.tourney);
        const open = content.bundle.areas.filter((a) => !a.unlock || owned.has(a.unlock));
        const wild = open.flatMap((a) => a.encounters.filter((e) => !e.event)).map((e) => content.species.get(e.species)!);
        const reachable = wild.filter((s) => s.family === fam && (!s.unlock || owned.has(s.unlock)));
        expect(reachable.length, fam).toBeGreaterThanOrEqual(4);
        expect(reachable.some((s) => s.rank === "F")).toBe(true);
      });

      it("draws its own portrait motif kit, not the fallback", () => {
        expect(PROPS[fam]?.length).toBeGreaterThanOrEqual(4);
        expect(FAMILY_BODIES[fam]?.length).toBeGreaterThanOrEqual(1);
      });

      it("has a bingo tag on at least 3 of its innate traits and 1-2 special recipes", () => {
        const traits = new Set(members(fam).flatMap((s) => s.innateTraits));
        const tags = new Map<string, number>();
        for (const t of traits) for (const tag of content.traits.get(t)!.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
        expect([...tags.values()].some((n) => n >= 3)).toBe(true);
        const recipes = content.bundle.specialRecipes.filter((r) => content.species.get(r.child)?.family === fam);
        expect(recipes.length).toBeGreaterThanOrEqual(1);
        expect(recipes.length).toBeLessThanOrEqual(2);
        for (const r of recipes) expect(r.parents.every((p) => !p.startsWith("family:"))).toBe(true);
      });
    });
  }

  it("lists every pairing with the filled families on the fusion chart, with a parent's family as the child", () => {
    for (const e of content.bundle.fusionChart) {
      if (e.families.some((f) => f in FILLED)) expect(e.families).toContain(e.result);
    }
  });

  it("keeps the rank A mall monster behind League 5", () => {
    for (const s of members("mall-arcade").filter((x) => x.rank === "A")) expect(s.unlock).toBe("league-5");
  });
});

describe("review fixes", () => {
  it("never forces a special recipe that would rank below a parent", async () => {
    const { candidatesForSpecies } = await import("../src/engine/fusion");
    const sp = (id: string) => content.species.get(id)!;
    const unlocks = content.bundle.unlocks.map((u) => u.id);
    const out = candidatesForSpecies(content, sp("trophytron"), sp("rackcycle"), unlocks).map((c) => c.id);
    expect(out[0]).toBe("tarnished-titan");
    expect(out.length).toBeGreaterThan(1);
  });

  it("leaves event spawns of locked families off the rotation board", async () => {
    const { visibleEventsOn, eventsOn } = await import("../src/engine/rotation");
    const { createNewGame } = await import("../src/engine/state");
    const s = createNewGame(content, "evt", Date.UTC(2027, 0, 4));
    s.unlocks = s.unlocks.filter((u) => u !== "family-laundromat");
    const days = Array.from({ length: 7 }, (_, i) => new Date(2027, 0, 4 + i));
    const sock = (list: { species: string }[]) => list.some((e) => content.species.get(e.species)!.family === "laundromat");
    expect(days.some((d) => sock(eventsOn(content, d)))).toBe(true);
    expect(days.some((d) => sock(visibleEventsOn(s, content, d)))).toBe(false);
  });
});
