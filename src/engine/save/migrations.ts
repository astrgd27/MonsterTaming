/**
 * Save migrations. When GameState changes shape, bump CURRENT_SAVE_VERSION and add
 * a migration from the previous version. Migrations must be pure and never throw
 * on valid old saves. Every version gets a fixture test in tests/save.test.ts.
 */
export const CURRENT_SAVE_VERSION = 2;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnySave = Record<string, any>;
export type Migration = (save: AnySave) => AnySave;

/** migrations[n] upgrades a version-n save to version n+1. */
export const MIGRATIONS: Record<number, Migration> = {
  // Phase 2: idle parties, Field Guide discoveries and the ranch feed.
  1: (s) => ({
    ...s,
    version: 2,
    parties: [],
    discovered: [...new Set((s.roster ?? []).map((m: { species: string }) => m.species))],
    feed: [],
  }),
};

export function migrate(save: AnySave, target = CURRENT_SAVE_VERSION, migrations = MIGRATIONS): AnySave {
  let current = save;
  if (typeof current.version !== "number") throw new Error("Save has no version");
  if (current.version > target) throw new Error(`Save is from a newer version (${current.version}) of the game`);
  while (current.version < target) {
    const step = migrations[current.version];
    if (!step) throw new Error(`No migration from save version ${current.version}`);
    const next = step(current);
    if (next.version !== current.version + 1) throw new Error(`Migration from ${current.version} did not bump version`);
    current = next;
  }
  return current;
}
