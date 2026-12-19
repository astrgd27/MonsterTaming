import type { ContentIndex } from "./data/load";
import type { Rank } from "./data/schema";
import { runBattle } from "./battle/sim";
import type { Tactic } from "./battle/types";
import { Rng } from "./rng";

export interface SpeciesRecord {
  species: string;
  rank: Rank;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
}

export interface BalanceReport {
  level: number;
  battles: number;
  avgRounds: number;
  /** Side 0's win rate with identical teams. Should be close to 0.5. */
  sideBias: number;
  /** Records of random same-rank 3v3 teams each species was on. */
  byRank: Record<string, SpeciesRecord[]>;
  /** Species whose same-rank win rate is above the threshold. */
  outliers: SpeciesRecord[];
}

export interface BalanceOptions {
  level?: number;
  seedsPerPair?: number;
  outlierThreshold?: number;
  tactic?: Tactic;
  /** Only score these ranks (all ranks when omitted). */
  ranks?: Rank[];
}

/**
 * Grand monsters (Grand Fusion, post-game) are endgame targets meant to beat the rank X mythics, so
 * the same-rank check scores them in their own group and the cross-rank check leaves them out;
 * runGrandVersus measures them against the mythics.
 */
export const GRAND_GROUP = "Grand";
const balanced = (content: ContentIndex) => content.bundle.species.filter((s) => !s.grand);

/**
 * Headless balance check: random same-rank 3v3 teams fight; each species is scored by
 * its teams' win rate. Also measures first-side bias with mirror matches.
 */
export function runBalance(content: ContentIndex, opts: BalanceOptions = {}): BalanceReport {
  const level = opts.level ?? 10;
  const seeds = opts.seedsPerPair ?? 20;
  const threshold = opts.outlierThreshold ?? 0.65;
  const tactic = opts.tactic ?? "balanced";
  let battles = 0;
  let totalRounds = 0;

  // Grand monsters only face each other here (their own "Grand" group), like the mythics do.
  const groupOf = (s: { rank: Rank; grand: boolean }) => (s.grand ? GRAND_GROUP : s.rank);
  const groups = new Map<string, string[]>();
  for (const s of content.bundle.species) {
    if (opts.ranks && !opts.ranks.includes(s.rank)) continue;
    groups.set(groupOf(s), [...(groups.get(groupOf(s)) ?? []), s.id]);
  }

  const byRank: Record<string, SpeciesRecord[]> = {};
  const rng = Rng.fromSeed(`balance-${level}`);
  for (const [rank, ids] of groups) {
    const rec = new Map(ids.map((id) => [id, { species: id, rank: content.species.get(id)!.rank, wins: 0, losses: 0, draws: 0, winRate: 0 }]));
    const size = Math.min(3, ids.length);
    // Random same-rank teams fight each other; a species' record is its teams' record.
    // Teams of 3 smooth out single element matchups, which is how the game is played.
    const games = ids.length * seeds * 2;
    for (let g = 0; g < games; g++) {
      const a = sample(rng, ids, size);
      const b = sample(rng, ids, size);
      const r = runBattle(content, {
        seed: `bal-${rank}-${g}`,
        log: false,
        teams: [
          { name: "A", tactic, members: a.map((species) => ({ species, level })) },
          { name: "B", tactic, members: b.map((species) => ({ species, level })) },
        ],
      });
      battles++;
      totalRounds += r.rounds;
      for (const id of a) {
        const x = rec.get(id)!;
        if (r.winner === 0) x.wins++;
        else if (r.winner === 1) x.losses++;
        else x.draws++;
      }
      for (const id of b) {
        const x = rec.get(id)!;
        if (r.winner === 1) x.wins++;
        else if (r.winner === 0) x.losses++;
        else x.draws++;
      }
    }
    const list = [...rec.values()];
    for (const r of list) {
      const n = r.wins + r.losses + r.draws;
      r.winRate = n ? r.wins / n : 0;
    }
    byRank[rank] = list.sort((x, y) => y.winRate - x.winRate);
  }

  // Mirror matches: identical 3v3 teams; side 0 should win about half.
  let side0 = 0;
  let decided = 0;
  const all = content.bundle.species.map((s) => s.id);
  for (let s = 0; s < 200; s++) {
    const pick = [all[s % all.length]!, all[(s * 7 + 3) % all.length]!, all[(s * 13 + 5) % all.length]!];
    const members = pick.map((species) => ({ species, level }));
    const r = runBattle(content, { seed: `mirror-${s}`, log: false, teams: [{ name: "A", tactic, members }, { name: "B", tactic, members }] });
    battles++;
    totalRounds += r.rounds;
    if (r.winner !== "draw") {
      decided++;
      if (r.winner === 0) side0++;
    }
  }

  const outliers = Object.values(byRank)
    .flat()
    .filter((r) => r.winRate > threshold && (groups.get(groupOf(content.species.get(r.species)!))?.length ?? 0) > 2);
  return { level, battles, avgRounds: totalRounds / battles, sideBias: decided ? side0 / decided : 0.5, byRank, outliers };
}

export interface VersusReport {
  level: number;
  battles: number;
  /** Share of battles the first rank's teams won (draws count as half). */
  winRate: number;
  /** Each first-rank species' record in those battles. */
  bySpecies: SpeciesRecord[];
}

/**
 * Cross-rank check: random 3v3 teams of rank `a` fight random teams of rank `b` (sides alternate).
 * Used to keep rank X mythics clearly ahead of the rank S legendaries without one mythic carrying
 * the result. Plain monsters only: no mutations, gear, stars or plus.
 */
export function runRankVersus(
  content: ContentIndex,
  opts: { level?: number; a: Rank; b: Rank; games?: number; tactic?: Tactic; aIds?: string[]; bIds?: string[] },
): VersusReport {
  const level = opts.level ?? 99;
  const games = opts.games ?? 400;
  const tactic = opts.tactic ?? "balanced";
  const ids = (rank: Rank) => balanced(content).filter((s) => s.rank === rank).map((s) => s.id);
  const as = opts.aIds ?? ids(opts.a);
  const bs = opts.bIds ?? ids(opts.b);
  const rec = new Map(as.map((id) => [id, { species: id, rank: opts.a, wins: 0, losses: 0, draws: 0, winRate: 0 }]));
  const rng = Rng.fromSeed(`versus-${opts.a}-${opts.b}-${level}`);
  let score = 0;
  for (let g = 0; g < games; g++) {
    const ta = sample(rng, as, Math.min(3, as.length));
    const tb = sample(rng, bs, Math.min(3, bs.length));
    const aFirst = g % 2 === 0;
    const teamA = { name: "A", tactic, members: ta.map((species) => ({ species, level })) };
    const teamB = { name: "B", tactic, members: tb.map((species) => ({ species, level })) };
    const r = runBattle(content, { seed: `versus-${g}`, log: false, teams: aFirst ? [teamA, teamB] : [teamB, teamA] });
    const aSide = aFirst ? 0 : 1;
    const outcome = r.winner === "draw" ? "draws" : r.winner === aSide ? "wins" : "losses";
    score += outcome === "wins" ? 1 : outcome === "draws" ? 0.5 : 0;
    for (const id of ta) rec.get(id)![outcome]++;
  }
  const bySpecies = [...rec.values()].map((r) => ({ ...r, winRate: (r.wins + r.draws / 2) / Math.max(1, r.wins + r.losses + r.draws) })).sort((x, y) => y.winRate - x.winRate);
  return { level, battles: games, winRate: score / games, bySpecies };
}

/**
 * Grand check: random 3v3 teams of Grand monsters fight random teams of rank X mythics (sides
 * alternate), plain monsters only. Grand monsters should beat the mythics more often than not
 * (an average of 50-70%) with none above 70%.
 */
export function runGrandVersus(content: ContentIndex, opts: { level?: number; games?: number; tactic?: Tactic } = {}): VersusReport {
  const grand = content.bundle.species.filter((s) => s.grand).map((s) => s.id);
  const mythic = content.bundle.species.filter((s) => s.rank === "X" && !s.grand).map((s) => s.id);
  return runRankVersus(content, { ...opts, a: "X", b: "X", aIds: grand, bIds: mythic });
}

function sample(rng: Rng, ids: string[], n: number): string[] {
  const pool = [...ids];
  const out: string[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]!);
  return out;
}

export function formatBalanceReport(r: BalanceReport): string {
  const lines = [
    `Balance report at level ${r.level}: ${r.battles} battles, avg ${r.avgRounds.toFixed(1)} rounds, side-0 bias ${(r.sideBias * 100).toFixed(1)}%`,
  ];
  for (const [rank, list] of Object.entries(r.byRank)) {
    lines.push(`\nRank ${rank}`);
    for (const s of list) lines.push(`  ${s.species.padEnd(18)} ${(s.winRate * 100).toFixed(0).padStart(3)}%  (${s.wins}-${s.losses}-${s.draws})`);
  }
  lines.push(r.outliers.length ? `\nOutliers: ${r.outliers.map((o) => o.species).join(", ")}` : "\nNo outliers.");
  return lines.join("\n");
}
