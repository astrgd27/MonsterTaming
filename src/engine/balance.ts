import type { ContentIndex } from "./data/load";
import type { Rank } from "./data/schema";
import { runBattle } from "./battle/sim";
import type { Tactic } from "./battle/types";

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
  /** 1v1 records against every other species of the same rank. */
  byRank: Record<string, SpeciesRecord[]>;
  /** Species whose same-rank win rate is above the threshold. */
  outliers: SpeciesRecord[];
}

export interface BalanceOptions {
  level?: number;
  seedsPerPair?: number;
  outlierThreshold?: number;
  tactic?: Tactic;
}

/**
 * Headless balance check: every species fights every other species of the same
 * rank 1v1, both sides, many seeds. Also measures first-side bias with mirror matches.
 */
export function runBalance(content: ContentIndex, opts: BalanceOptions = {}): BalanceReport {
  const level = opts.level ?? 10;
  const seeds = opts.seedsPerPair ?? 20;
  const threshold = opts.outlierThreshold ?? 0.65;
  const tactic = opts.tactic ?? "balanced";
  let battles = 0;
  let totalRounds = 0;

  const groups = new Map<string, string[]>();
  for (const s of content.bundle.species) groups.set(s.rank, [...(groups.get(s.rank) ?? []), s.id]);

  const byRank: Record<string, SpeciesRecord[]> = {};
  for (const [rank, ids] of groups) {
    const rec = new Map(ids.map((id) => [id, { species: id, rank: rank as Rank, wins: 0, losses: 0, draws: 0, winRate: 0 }]));
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        for (let s = 0; s < seeds; s++) {
          // Alternate sides so first-side bias cancels out.
          const flip = s % 2 === 1;
          const a = ids[flip ? j : i]!;
          const b = ids[flip ? i : j]!;
          const r = runBattle(content, {
            seed: `bal-${a}-${b}-${s}`,
            log: false,
            teams: [
              { name: a, tactic, members: [{ species: a, level }] },
              { name: b, tactic, members: [{ species: b, level }] },
            ],
          });
          battles++;
          totalRounds += r.rounds;
          const ra = rec.get(a)!;
          const rb = rec.get(b)!;
          if (r.winner === 0) (ra.wins++, rb.losses++);
          else if (r.winner === 1) (rb.wins++, ra.losses++);
          else (ra.draws++, rb.draws++);
        }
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
    .filter((r) => r.winRate > threshold && (groups.get(r.rank)?.length ?? 0) > 2);
  return { level, battles, avgRounds: totalRounds / battles, sideBias: decided ? side0 / decided : 0.5, byRank, outliers };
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
