import { content } from "../src/content";
import { formatBalanceReport, runBalance } from "../src/engine/balance";

describe("balance runner", () => {
  const report = runBalance(content, { level: 10, seedsPerPair: 10 });

  it("has no first-side advantage in mirror matches", () => {
    expect(report.sideBias).toBeGreaterThan(0.4);
    expect(report.sideBias).toBeLessThan(0.6);
  });

  it("keeps fights to a sensible length", () => {
    expect(report.avgRounds).toBeGreaterThan(3);
    expect(report.avgRounds).toBeLessThan(20);
  });

  it("covers every species and prints a report", () => {
    const covered = Object.values(report.byRank).flat().length;
    expect(covered).toBe(content.species.size);
    expect(formatBalanceReport(report)).toContain("Balance report");
  });
});

describe("roster balance", () => {
  for (const level of [10, 15, 25]) {
    it(`keeps every species' same-rank team win rate under 70% at level ${level}`, () => {
      const r = runBalance(content, { level, seedsPerPair: 40, outlierThreshold: 0.7 });
      expect(r.outliers.map((o) => `${o.species} ${(o.winRate * 100).toFixed(0)}%`)).toEqual([]);
    });
  }
});
