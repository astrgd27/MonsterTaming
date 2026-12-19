import { content } from "../src/content";
import { runBalance } from "../src/engine/balance";
const cfg: [number, any][] = [[10, undefined], [15, undefined], [25, undefined], [35, ["B", "C"]], [45, ["B"]], [60, ["A", "B", "C"]], [75, ["A", "B", "C"]], [85, ["A", "B", "C"]], [99, ["A", "B"]]];
for (const [level, ranks] of cfg) {
  const r = runBalance(content, { level, seedsPerPair: 40, outlierThreshold: 0.66, ranks });
  console.log(level, r.outliers.map((o) => `${o.species} ${(o.winRate * 100).toFixed(0)}`).join(", "));
}
