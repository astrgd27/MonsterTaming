/**
 * Headless balance runner.
 *   npm run balance               (level 10)
 *   npm run balance -- 25 40      (level 25, 40 seeds per pair)
 */
import { content } from "../src/content";
import { formatBalanceReport, runBalance } from "../src/engine/balance";

const level = Number(process.argv[2] ?? 10);
const seedsPerPair = Number(process.argv[3] ?? 20);
const start = performance.now();
const report = runBalance(content, { level, seedsPerPair });
console.log(formatBalanceReport(report));
console.log(`\nDone in ${((performance.now() - start) / 1000).toFixed(2)}s`);
process.exitCode = report.outliers.length ? 1 : 0;
