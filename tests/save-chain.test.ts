import fs from "node:fs";
import path from "node:path";
import { content } from "../src/content";
import { createNewGame, type GameState } from "../src/engine/state";
import { deserialize, exportSave, importSave } from "../src/engine/save/codec";
import { CURRENT_SAVE_VERSION } from "../src/engine/save/migrations";
import { advance } from "../src/engine/world";

const FIXTURES = path.join(__dirname, "fixtures");
const NOW = 1_800_300_000_000;

/** Launch safety: every save version ever shipped must load into the current game and keep playing. */
describe("save migration chain", () => {
  const versions = Array.from({ length: CURRENT_SAVE_VERSION - 1 }, (_, i) => i + 2);

  it("has a fixture for every save version from 2 to the current one", () => {
    for (const v of versions) expect(fs.existsSync(path.join(FIXTURES, `save-v${v}.json`)), `save-v${v}.json`).toBe(true);
  });

  it.each(versions)("save v%i loads through the migration chain to the current version and keeps running", (v) => {
    const raw = fs.readFileSync(path.join(FIXTURES, `save-v${v}.json`), "utf8");
    expect(JSON.parse(raw).version).toBe(v);
    const s = deserialize(raw);
    expect(s.version).toBe(CURRENT_SAVE_VERSION);
    // Shape every current system relies on.
    expect(Array.isArray(s.roster) && s.roster.length).toBeTruthy();
    for (const m of s.roster) {
      expect(content.species.has(m.species), m.species).toBe(true);
      expect(m.gear).toHaveLength(2);
      expect(typeof m.stars).toBe("number");
      expect(typeof m.ascended).toBe("number");
      expect(m.mutation === null || typeof m.mutation === "object").toBe(true);
    }
    expect(s.liberty).toBeDefined();
    expect(s.postGame).toBeDefined();
    expect(s.season).toBeDefined();
    // Migrated saves export, import and run the idle loop for a while.
    expect(importSave(exportSave(s))).toEqual(s);
    const later = advance(s, content, Math.max(NOW, s.lastSeenAt) + 2 * 60 * 60 * 1000).state;
    expect(later.version).toBe(CURRENT_SAVE_VERSION);
  });

  it("a fresh game's export string round-trips exactly", () => {
    const fresh: GameState = createNewGame(content, "launch", NOW);
    const text = exportSave(fresh);
    expect(text.startsWith("MTSAVE1:")).toBe(true);
    expect(importSave(text)).toEqual(fresh);
    expect(importSave(`  ${text}\n`)).toEqual(fresh);
  });
});
