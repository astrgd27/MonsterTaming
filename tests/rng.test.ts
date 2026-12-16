import { Rng } from "../src/engine/rng";

describe("Rng", () => {
  it("gives the same sequence for the same seed", () => {
    const a = Rng.fromSeed("ranch-42");
    const b = Rng.fromSeed("ranch-42");
    const seqA = Array.from({ length: 100 }, () => a.nextUint32());
    const seqB = Array.from({ length: 100 }, () => b.nextUint32());
    expect(seqA).toEqual(seqB);
  });

  it("gives different sequences for different seeds", () => {
    const a = Rng.fromSeed("a");
    const b = Rng.fromSeed("b");
    expect(a.nextUint32()).not.toEqual(b.nextUint32());
  });

  it("resumes exactly from a saved state", () => {
    const a = Rng.fromSeed(7);
    for (let i = 0; i < 50; i++) a.next();
    const saved = a.state();
    const expected = Array.from({ length: 20 }, () => a.next());
    const resumed = new Rng(JSON.parse(JSON.stringify(saved)));
    expect(Array.from({ length: 20 }, () => resumed.next())).toEqual(expected);
  });

  it("keeps int() inside its bounds and covers them", () => {
    const r = Rng.fromSeed("bounds");
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = r.int(1, 6);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
    }
    expect(seen.size).toBe(6);
  });

  it("respects weights roughly", () => {
    const r = Rng.fromSeed("weights");
    let heavy = 0;
    for (let i = 0; i < 10000; i++) if (r.weighted([{ value: "a", weight: 9 }, { value: "b", weight: 1 }]) === "a") heavy++;
    expect(heavy / 10000).toBeGreaterThan(0.87);
    expect(heavy / 10000).toBeLessThan(0.93);
  });
});
