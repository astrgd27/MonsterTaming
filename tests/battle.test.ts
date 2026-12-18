import { content } from "../src/content";
import { DEFAULT_MAX_ROUNDS, SUDDEN_DEATH_ROUND, applyStatus, elementMultiplier, runBattle, suddenDeathDamage, suddenDeathHeal, tickStatuses, type BattleContext } from "../src/engine/battle/sim";
import type { BattleInput, Combatant, TeamInput } from "../src/engine/battle/types";

const team = (name: string, members: TeamInput["members"]): TeamInput => ({ name, members });

const basic = (seed: string | number): BattleInput => ({
  seed,
  teams: [
    team("Home", [{ species: "fizzlet", level: 8 }, { species: "trashbandit", level: 8 }, { species: "sprinkler-squid", level: 8 }]),
    team("Away", [{ species: "puffball", level: 8 }, { species: "twisttie", level: 8 }, { species: "batt-ree", level: 8 }]),
  ],
});

describe("runBattle", () => {
  it("always finishes with a result and a log", () => {
    const r = runBattle(content, basic("a"));
    expect([0, 1, "draw"]).toContain(r.winner);
    expect(r.log[0]!.t).toBe("start");
    expect(r.log.at(-1)!.t).toBe("end");
  });

  it("is deterministic for a seed", () => {
    expect(runBattle(content, basic("same"))).toEqual(runBattle(content, basic("same")));
  });

  it("varies with the seed", () => {
    const logs = new Set(Array.from({ length: 10 }, (_, i) => JSON.stringify(runBattle(content, basic(i)).log)));
    expect(logs.size).toBeGreaterThan(1);
  });

  it("makes a much stronger team win nearly always", () => {
    let wins = 0;
    for (let i = 0; i < 50; i++) {
      const r = runBattle(content, {
        seed: i,
        teams: [team("Strong", [{ species: "root-bear", level: 20 }]), team("Weak", [{ species: "puffball", level: 3 }, { species: "twisttie", level: 3 }])],
      });
      if (r.winner === 0) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(49);
  });

  it("carries HP and MP in and reports them out", () => {
    const r = runBattle(content, {
      seed: 1,
      teams: [team("Hurt", [{ species: "root-bear", level: 20, hp: 30, mp: 0 }]), team("Foe", [{ species: "puffball", level: 1 }])],
    });
    const start = r.log[0]!;
    if (start.t !== "start") throw new Error("no start event");
    expect(start.combatants[0]!.hp).toBe(30);
    expect(start.combatants[0]!.mp).toBe(0);
    expect(r.teams[0][0]!.hp).toBeLessThanOrEqual(30);
  });

  it("sends in the bench when an active monster faints", () => {
    const r = runBattle(content, {
      seed: 3,
      activeSlots: 1,
      teams: [
        team("Deep", [{ species: "puffball", level: 2 }, { species: "root-bear", level: 25 }]),
        team("Foe", [{ species: "trashbandit", level: 12 }]),
      ],
    });
    expect(r.log.some((e) => e.t === "switch-in" && e.target === "0-1")).toBe(true);
    expect(r.winner).toBe(0);
  });

  it("never lets a fainted monster act", () => {
    for (let i = 0; i < 30; i++) {
      const r = runBattle(content, basic(`f${i}`));
      const fainted = new Set<string>();
      for (const e of r.log) {
        if (e.t === "faint") fainted.add(e.target);
        if (e.t === "action") expect(fainted.has(e.actor)).toBe(false);
      }
    }
  });

  it("applies element matchups", () => {
    const ctx = { content } as BattleContext;
    const target = (species: string) => ({ species, resist: {} }) as unknown as Combatant;
    expect(elementMultiplier(ctx, "spark", target("pretzel-knot")).effect).toBe("none"); // Spark vs Dirt
    expect(elementMultiplier(ctx, "dirt", target("batt-ree")).mult).toBe(1.5); // Dirt vs Spark
    expect(elementMultiplier(ctx, "heat", target("sprinkler-squid")).mult).toBe(0.75); // Splash resists Heat
    expect(elementMultiplier(ctx, "spark", target("fizzlet")).mult).toBe(1.5); // Spark vs Fizz
    expect(elementMultiplier(ctx, "dirt", target("measurepede")).mult).toBe(1.5 * 1.5); // Dirt vs Metal/Spark
    expect(elementMultiplier(ctx, "none", target("fizzlet")).mult).toBe(1);
  });

  it("stops AI from picking skills that do nothing", () => {
    const r = runBattle(content, {
      seed: 9,
      teams: [team("Spark", [{ species: "batt-ree", level: 12, skills: ["power-surge"] }]), team("Dirt", [{ species: "pretzel-knot", level: 12 }])],
    });
    expect(r.log.some((e) => e.t === "action" && e.skill === "power-surge")).toBe(false);
  });

  it("respects status immunity from traits", () => {
    // Flat Fizzlet has Unflappable (immune to Dazed).
    for (let i = 0; i < 20; i++) {
      const r = runBattle(content, {
        seed: i,
        teams: [team("Daze", [{ species: "puffball", level: 15, skills: ["cheese-dust"] }]), team("Calm", [{ species: "flat-fizzlet", level: 15 }])],
      });
      expect(r.log.some((e) => e.t === "status" && e.target === "1-0" && e.status === "dazed")).toBe(false);
    }
  });

  it("heals hurt allies with a support tactic", () => {
    let heals = 0;
    for (let i = 0; i < 20; i++) {
      const r = runBattle(content, {
        seed: i,
        teams: [
          { name: "Medics", tactic: "support", members: [{ species: "sprinkler-squid", level: 12 }, { species: "root-bear", level: 12, hp: 70 }] },
          team("Foe", [{ species: "trashbandit", level: 12 }, { species: "puffball", level: 12 }]),
        ],
      });
      heals += r.log.filter((e) => e.t === "heal" && e.amount > 0).length;
    }
    expect(heals).toBeGreaterThan(0);
  });

  it("falls back to Scuffle when out of MP", () => {
    const r = runBattle(content, {
      seed: 2,
      teams: [team("Empty", [{ species: "batt-ree", level: 10, mp: 0, skills: ["recharge", "power-surge"] }]), team("Foe", [{ species: "puffball", level: 10 }])],
    });
    expect(r.log.some((e) => e.t === "action" && e.actor === "0-0" && e.skill === "scuffle")).toBe(true);
  });

  it("runs 10,000 battles in under 10 seconds without logs", () => {
    const start = performance.now();
    for (let i = 0; i < 10_000; i++) runBattle(content, { ...basic(i), log: false });
    expect(performance.now() - start).toBeLessThan(10_000);
  });
});

describe("review fixes", () => {
  it("keeps the spread penalty for every target of an all-enemies attack", () => {
    // Spill on two foes: every hit should be ~0.75x of a single-target hit, even after a KO.
    for (let i = 0; i < 30; i++) {
      const r = runBattle(content, {
        seed: `spread-${i}`,
        teams: [
          { name: "A", members: [{ species: "sprinkler-squid", level: 30, skills: ["spill"] }] },
          { name: "B", members: [{ species: "twisttie", level: 1, hp: 1 }, { species: "twisttie", level: 1 }] },
        ],
      });
      const first = r.log.findIndex((e) => e.t === "action");
      const hits = r.log.slice(first + 1).filter((e) => e.t === "damage").slice(0, 2);
      if (hits.length === 2 && hits[0]!.t === "damage" && hits[1]!.t === "damage" && !hits[0]!.crit && !hits[1]!.crit) {
        expect(hits[1]!.amount / Math.max(1, hits[0]!.amount)).toBeLessThan(1.3);
      }
    }
  });

  it("never applies a status through a no-effect hit", () => {
    for (let i = 0; i < 40; i++) {
      const r = runBattle(content, {
        seed: `noeffect-${i}`,
        teams: [
          { name: "Spark", members: [{ species: "batt-ree", level: 20, skills: ["power-surge"], mp: 999 }] },
          { name: "Dirt", members: [{ species: "pretzel-knot", level: 20 }] },
        ],
        maxRounds: 3,
      });
      expect(r.log.some((e) => e.t === "status" && e.target === "1-0" && e.status === "dazed")).toBe(false);
    }
  });

  it("counts status duration in the holder's own turns", () => {
    const ctx = { content, log: null } as unknown as BattleContext;
    const holder = { key: "1-0", statuses: [], immune: new Set() } as unknown as Combatant;
    // Put on by a foe: lasts exactly durationTurns (2) of the holder's turns.
    applyStatus(ctx, holder, "snoozing", false);
    tickStatuses(ctx, holder);
    expect(holder.statuses).toHaveLength(1);
    tickStatuses(ctx, holder);
    expect(holder.statuses).toHaveLength(0);
    // Self-buff applied during its own turn: that turn doesn't count, so 3 later turns benefit.
    applyStatus(ctx, holder, "pumped", true);
    for (let i = 0; i < 3; i++) {
      tickStatuses(ctx, holder);
      expect(holder.statuses).toHaveLength(1);
    }
    tickStatuses(ctx, holder);
    expect(holder.statuses).toHaveLength(0);
  });
});

describe("sudden death and the round cap", () => {
  it("raises damage 10% a round, compounding, from round 30 and halves healing", () => {
    expect(suddenDeathDamage(29)).toBe(1);
    expect(suddenDeathDamage(SUDDEN_DEATH_ROUND)).toBeCloseTo(1.1, 10);
    expect(suddenDeathDamage(31)).toBeCloseTo(1.21, 10);
    expect(suddenDeathDamage(DEFAULT_MAX_ROUNDS)).toBeCloseTo(Math.pow(1.1, 11), 10);
    expect(suddenDeathHeal(29)).toBe(1);
    expect(suddenDeathHeal(SUDDEN_DEATH_ROUND)).toBe(0.5);
  });

  it("never ends a lone tank against a lone tank in a draw", () => {
    for (let i = 0; i < 20; i++) {
      const r = runBattle(content, {
        seed: `tank-${i}`,
        teams: [
          team("A", [{ species: "great-twine", level: 99 }]),
          team("B", [{ species: "old-deepwater", level: 99 }]),
        ],
      });
      expect(r.winner).not.toBe("draw");
      if (r.rounds >= SUDDEN_DEATH_ROUND) expect(r.log.some((e) => e.t === "sudden-death")).toBe(true);
      const end = r.log.at(-1)!;
      if (end.t === "end" && end.onHp) {
        const share = (side: 0 | 1) => r.teams[side].reduce((a, m) => a + m.hp, 0) / r.teams[side].reduce((a, m) => a + m.maxHp, 0);
        expect(share(r.winner as 0 | 1)).toBeGreaterThanOrEqual(share(r.winner === 0 ? 1 : 0));
      }
    }
  });

  it("gives a fight still standing at the cap to the side with more HP left, ties to the defender", () => {
    // A cap of zero rounds: nobody acts, both sides keep all their HP, and the tie goes to side 1.
    const stuck = runBattle(content, {
      seed: "stuck",
      maxRounds: 0,
      teams: [team("A", [{ species: "pretzel-knot", level: 20 }]), team("B", [{ species: "pretzel-knot", level: 20 }])],
    });
    expect(stuck.winner).toBe(1);
    expect(stuck.log.at(-1)).toMatchObject({ t: "end", winner: 1, onHp: true });
    // The defender starts the fight hurt, so at a short cap the attacker has more of its HP left.
    const chip = runBattle(content, {
      seed: "chip",
      maxRounds: 2,
      teams: [
        team("A", [{ species: "great-twine", level: 99 }]),
        team("B", [{ species: "great-twine", level: 99, hp: 1000 }]),
      ],
    });
    expect(chip.winner).toBe(0);
  });
});
