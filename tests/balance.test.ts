import { content } from "../src/content";
import { formatBalanceReport, runBalance, runRankVersus } from "../src/engine/balance";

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

// With 240+ species these runs take several seconds each, more when test files run side by side.
describe("roster balance", { timeout: 30_000 }, () => {
  for (const level of [10, 15, 25]) {
    it(`keeps every species' same-rank team win rate under 70% at level ${level}`, () => {
      const r = runBalance(content, { level, seedsPerPair: 40, outlierThreshold: 0.7 });
      expect(r.outliers.map((o) => `${o.species} ${(o.winRate * 100).toFixed(0)}%`)).toEqual([]);
    });
  }
  // League 3 is fought around level 35, where B rank first shows up; C rank still matters there.
  it("keeps every B and C rank species' same-rank team win rate under 70% at level 35", () => {
    const r = runBalance(content, { level: 35, seedsPerPair: 40, outlierThreshold: 0.7, ranks: ["B", "C"] });
    expect(r.byRank.B!.length).toBeGreaterThanOrEqual(5);
    expect(r.outliers.map((o) => `${o.species} ${(o.winRate * 100).toFixed(0)}%`)).toEqual([]);
  });
  // League 4 (Bayou Bash) is fought around level 45, where B rank leads.
  it("keeps every B rank species' same-rank team win rate under 70% at level 45", () => {
    const r = runBalance(content, { level: 45, seedsPerPair: 40, outlierThreshold: 0.7, ranks: ["B"] });
    expect(r.byRank.B!.length).toBeGreaterThanOrEqual(7);
    expect(r.outliers.map((o) => `${o.species} ${(o.winRate * 100).toFixed(0)}%`)).toEqual([]);
  });
  // League 5 (Gold Rush Open) is fought around level 60, where rank A first shows up.
  it("keeps every A, B and C rank species' same-rank team win rate under 70% at level 60", () => {
    const r = runBalance(content, { level: 60, seedsPerPair: 40, outlierThreshold: 0.7, ranks: ["A", "B", "C"] });
    expect(r.byRank.A!.length).toBeGreaterThanOrEqual(3);
    expect(r.outliers.map((o) => `${o.species} ${(o.winRate * 100).toFixed(0)}%`)).toEqual([]);
  });
  // League 6 (Big Apple Invitational) is fought around level 75-80 with the city families' B and A ranks.
  it("keeps every A, B and C rank species' same-rank team win rate under 70% at level 75", () => {
    const r = runBalance(content, { level: 75, seedsPerPair: 40, outlierThreshold: 0.7, ranks: ["A", "B", "C"] });
    expect(r.byRank.A!.length).toBeGreaterThanOrEqual(6);
    expect(r.outliers.map((o) => `${o.species} ${(o.winRate * 100).toFixed(0)}%`)).toEqual([]);
  });
  // League 7 (Tornado Alley Classic) is fought around level 85-97 with the plains families' B and A ranks.
  // Balance runs in clear weather with no terrain.
  it("keeps every A, B and C rank species' same-rank team win rate under 70% at level 85", () => {
    const r = runBalance(content, { level: 85, seedsPerPair: 40, outlierThreshold: 0.7, ranks: ["A", "B", "C"] });
    expect(r.byRank.A!.length).toBeGreaterThanOrEqual(8);
    expect(r.outliers.map((o) => `${o.species} ${(o.winRate * 100).toFixed(0)}%`)).toEqual([]);
  });
  // League 8 (Hollywood Showdown) is fought at level 99, where stars take over from levels. Balance
  // runs with 0 stars; the movie-night families' B and A ranks join the pool.
  it("keeps every A and B rank species' same-rank team win rate under 70% at level 99 with 0 stars", () => {
    const r = runBalance(content, { level: 99, seedsPerPair: 40, outlierThreshold: 0.7, ranks: ["A", "B"] });
    expect(r.byRank.A!.length).toBeGreaterThanOrEqual(10);
    expect(r.outliers.map((o) => `${o.species} ${(o.winRate * 100).toFixed(0)}%`)).toEqual([]);
  });
  // Rank S legendaries only face each other here (they never meet F-A in a same-rank check).
  it("keeps every rank S legendary's win rate under 70% against the other legendaries at level 99", () => {
    const r = runBalance(content, { level: 99, seedsPerPair: 40, outlierThreshold: 0.7, ranks: ["S"] });
    expect(r.byRank.S!.length).toBe(6);
    expect(r.outliers.map((o) => `${o.species} ${(o.winRate * 100).toFixed(0)}%`)).toEqual([]);
  });
  // Rank X mythics (triple fusion only) also only face each other in the same-rank check.
  it("keeps every rank X mythic's win rate under 70% against the other mythics at level 99", () => {
    const r = runBalance(content, { level: 99, seedsPerPair: 40, outlierThreshold: 0.7, ranks: ["X"] });
    expect(r.byRank.X!.length).toBe(7);
    expect(r.outliers.map((o) => `${o.species} ${(o.winRate * 100).toFixed(0)}%`)).toEqual([]);
  });
  // Mythics should clearly beat legendaries, but not run them over: random 3v3 teams, plain monsters
  // (no mutations, mythic gear, stars or plus).
  it("has rank X teams beat rank S teams 60-80% of the time at level 99", () => {
    const r = runRankVersus(content, { level: 99, a: "X", b: "S", games: 400 });
    expect(r.winRate).toBeGreaterThan(0.6);
    expect(r.winRate).toBeLessThan(0.8);
  });
});
