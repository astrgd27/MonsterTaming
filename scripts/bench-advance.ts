/**
 * Offline catch-up benchmark: npm run bench:advance -- [stopAfter...]
 * Plays the pacing bot to a few points in the game, then times advance() over an 8-hour absence
 * and prints a fingerprint of the result so optimizations can be checked for identical output.
 */
import { createHash } from "node:crypto";
import { content } from "../src/content";
import { simulatePlaythrough } from "../src/engine/sim/playthrough";
import { advance } from "../src/engine/world";
import { serialize } from "../src/engine/save/codec";

const points = process.argv.slice(2).length ? process.argv.slice(2) : ["county-fair-3", "gold-rush-3", "hollywood-3", "liberty-3"];
const HOURS = 8;
for (const stop of points) {
  const r = simulatePlaythrough(content, "bench-0", 20_000, { stopAfter: stop });
  const s = r.finalState;
  const away = { ...s, lastSeenAt: s.lastSeenAt };
  const now = s.lastSeenAt + HOURS * 3_600_000;
  const runs: number[] = [];
  let out = advance(away, content, now);
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    out = advance(away, content, now);
    runs.push(performance.now() - t0);
  }
  const hash = createHash("sha256").update(serialize(out.state)).digest("hex").slice(0, 12);
  console.log(
    `${stop.padEnd(16)} roster ${String(s.roster.length).padStart(3)} parties ${s.parties.length} expeditions ${s.expeditions.active.length} · ` +
      `${out.summary.battles} battles · best ${Math.min(...runs).toFixed(0)} ms, median ${runs.sort((a, b) => a - b)[1]!.toFixed(0)} ms · state ${hash}`,
  );
}
