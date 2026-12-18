/**
 * Save migrations. When GameState changes shape, bump CURRENT_SAVE_VERSION and add
 * a migration from the previous version. Migrations must be pure and never throw
 * on valid old saves. Every version gets a fixture test in tests/save.test.ts.
 */
export const CURRENT_SAVE_VERSION = 5;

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
  // Phase 3: care, evolution, eggs and ranch buildings.
  2: (s) => ({
    ...s,
    version: 3,
    roster: (s.roster ?? []).map((m: AnySave) => ({
      ...m,
      care: { food: 50, mood: 50, discipline: 50, fitness: 50, ...(m.care ?? {}) },
      battlesWon: m.battlesWon ?? 0,
      holdEvolution: m.holdEvolution ?? false,
      cooldowns: { play: 0, train: 0, ...(m.cooldowns ?? {}) },
    })),
    settings: { battleSpeed: 1, ...(s.settings ?? {}), autoFeed: s.settings?.autoFeed ?? true },
    careTickAt: (s.lastSeenAt ?? 0) + 60 * 60 * 1000,
    buildings: { barn: 0, incubator: 0, kitchen: 0, ...(s.buildings ?? {}) },
    incubator: s.incubator ?? [],
  }),
  // Phase 4a: trait lists become 3x3 trait grids (existing traits fill the first slots), and
  // the Expansion Permit joins the buildings.
  3: (s) => ({
    ...s,
    version: 4,
    roster: (s.roster ?? []).map((m: AnySave) => {
      const traits = [...new Set(((m.traits ?? []) as unknown[]).filter((t): t is string => typeof t === "string" && t.length > 0))].slice(0, 9);
      return { ...m, traits: Array.from({ length: 9 }, (_, i) => traits[i] ?? null) };
    }),
    buildings: { barn: 0, incubator: 0, kitchen: 0, ...(s.buildings ?? {}), permit: s.buildings?.permit ?? 0 },
  }),
  // Phase 4b: Workshop building, gear crafting (queue and revealed recipes) and the side quest
  // board. The quest seed comes from the save's creation time so it is stable per save.
  4: (s) => ({
    ...s,
    version: 5,
    buildings: { barn: 0, incubator: 0, kitchen: 0, permit: 0, ...(s.buildings ?? {}), workshop: s.buildings?.workshop ?? 0 },
    questSeed: typeof s.questSeed === "number" ? s.questSeed : seedFromTime(s.createdAt),
    crafting: { queue: null, known: [], ...(s.crafting ?? {}) },
    quests: { day: 0, board: [], autoClaim: false, ...(s.quests ?? {}) },
  }),
};

/** A 32-bit seed from a timestamp (FNV-1a over its digits). */
function seedFromTime(t: unknown): number {
  const str = String(typeof t === "number" ? t : 0);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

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
