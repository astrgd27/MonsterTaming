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
