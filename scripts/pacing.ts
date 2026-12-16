/** Headless pacing check: npm run pacing -- [runs] [maxMinutes] */
import { content } from "../src/content";
import { simulatePlaythrough } from "../src/engine/sim/playthrough";

const runs = Number(process.argv[2] ?? 10);
const maxMinutes = Number(process.argv[3] ?? 600);
const times: Record<string, number[]> = {};
const fusions: number[] = [];
const finalGold: number[] = [];
for (let i = 0; i < runs; i++) {
  const r = simulatePlaythrough(content, `pacing-${i}`, maxMinutes);
  for (const [id, t] of Object.entries(r.clearedAt)) (times[id] ??= []).push(t);
  fusions.push(r.fusions.length);
  finalGold.push(r.finalState.gold);
  if (i === 0) console.log(`Run 0: roster ${r.finalState.roster.length}, levels ${r.finalState.roster.map((m) => m.level).join(",")}, attempts ${JSON.stringify(r.attempts)}`);
}
for (const t of content.bundle.tourneys.filter((t) => t.track === "main")) {
  const list = (times[t.id] ?? []).sort((a, b) => a - b);
  const median = list[Math.floor(list.length / 2)];
  console.log(`${t.name.padEnd(36)} cleared in ${list.length}/${runs} runs, median ${median ?? "-"} min`);
}
const mid = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
console.log(`Cross-family fusions per run: median ${mid(fusions)}; gold on hand at the end: median ${mid(finalGold)}`);
