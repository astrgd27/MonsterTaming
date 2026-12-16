import { content } from "../src/content";
import { runBattle } from "../src/engine/battle/sim";
import { replayTo } from "../src/ui/battleText";

describe("battle replay", () => {
  it("ends with the same HP the simulator reports", () => {
    for (let i = 0; i < 20; i++) {
      const r = runBattle(content, {
        seed: `replay-${i}`,
        activeSlots: 2,
        teams: [
          { name: "A", members: [{ species: "fizzlet", level: 9 }, { species: "puffball", level: 9 }, { species: "firefly-jar", level: 9 }] },
          { name: "B", members: [{ species: "trashbandit", level: 9 }, { species: "porch-possum", level: 9 }, { species: "batt-ree", level: 9 }] },
        ],
      });
      const state = replayTo(r.log, r.log.length);
      expect(state.winner).toBe(r.winner);
      for (const side of r.teams) for (const m of side) expect(state.combatants.get(m.key)!.hp).toBe(m.hp);
      expect(state.lines.length).toBeGreaterThan(3);
    }
  });
});
