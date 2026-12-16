import "fake-indexeddb/auto";
import { content } from "../src/content";
import { createNewGame } from "../src/engine/state";
import { deserialize, exportSave, importSave, serialize } from "../src/engine/save/codec";
import { CURRENT_SAVE_VERSION, migrate } from "../src/engine/save/migrations";
import { IndexedDbStore } from "../src/platform/storage";

const NOW = 1_800_000_000_000;

describe("new game", () => {
  it("is deterministic for a seed", () => {
    expect(createNewGame(content, "seed", NOW)).toEqual(createNewGame(content, "seed", NOW));
  });

  it("starts with one locked starter at the current save version", () => {
    const s = createNewGame(content, "seed", NOW);
    expect(s.version).toBe(CURRENT_SAVE_VERSION);
    expect(s.roster).toHaveLength(1);
    expect(s.roster[0]!.locked).toBe(true);
  });
});

describe("save codec", () => {
  it("round-trips through JSON with no data loss", () => {
    const s = createNewGame(content, "rt", NOW);
    expect(deserialize(serialize(s))).toEqual(s);
  });

  it("round-trips through the export string", () => {
    const s = createNewGame(content, "export", NOW);
    s.roster[0]!.nickname = "Señor Fizz 🫧";
    expect(importSave(exportSave(s))).toEqual(s);
  });

  it("rejects a tampered export string", () => {
    const str = exportSave(createNewGame(content, "x", NOW));
    const tampered = str.slice(0, -4) + (str.endsWith("AAAA") ? "BBBB" : "AAAA");
    expect(() => importSave(tampered)).toThrow(/damaged/);
  });

  it("rejects text that is not a save", () => {
    expect(() => importSave("hello")).toThrow(/doesn't look like a save/);
  });
});

describe("migrations", () => {
  it("runs each step in order up to the target", () => {
    const migrations = {
      1: (s: Record<string, unknown>) => ({ ...s, version: 2, gems: 0 }),
      2: (s: Record<string, unknown>) => ({ ...s, version: 3, renamed: s.gold, gold: undefined }),
    };
    const out = migrate({ version: 1, gold: 50 }, 3, migrations);
    expect(out).toMatchObject({ version: 3, gems: 0, renamed: 50 });
  });

  it("refuses saves from a newer game version", () => {
    expect(() => migrate({ version: 99 })).toThrow(/newer version/);
  });

  it("refuses a gap in the migration chain", () => {
    expect(() => migrate({ version: 1 }, 3, {})).toThrow(/No migration/);
  });
});

describe("IndexedDB store", () => {
  it("saves, loads and removes a slot", async () => {
    const store = new IndexedDbStore();
    expect(await store.load("t")).toBeNull();
    await store.save("t", "data");
    expect(await store.load("t")).toBe("data");
    await store.remove("t");
    expect(await store.load("t")).toBeNull();
  });
});
