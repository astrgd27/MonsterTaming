/**
 * Save migrations. When GameState changes shape, bump CURRENT_SAVE_VERSION and add
 * a migration from the previous version. Migrations must be pure and never throw
 * on valid old saves. Every version gets a fixture test in tests/save.test.ts.
 */
export const CURRENT_SAVE_VERSION = 11;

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
  // Phase 4c: gear gets identity. Every equipped piece and every gear item in the bag becomes
  // its own instance (+0, empty sockets); gear leaves the inventory counts. Also the Pop-up
  // Camper building and the expedition board.
  5: (s) => {
    let next = typeof s.nextGearId === "number" ? s.nextGearId : 1;
    const make = (item: string) => ({ id: `g${next++}`, item, level: 0, charms: [] as (string | null)[] });
    const roster = (s.roster ?? []).map((m: AnySave) => ({
      ...m,
      gear: typeof m.gear === "string" && m.gear ? make(m.gear) : m.gear && typeof m.gear === "object" ? m.gear : null,
    }));
    const inventory: Record<string, number> = {};
    const gearBag: AnySave[] = Array.isArray(s.gearBag) ? [...s.gearBag] : [];
    for (const [item, n] of Object.entries((s.inventory ?? {}) as Record<string, number>)) {
      if (V5_GEAR.has(item)) for (let i = 0; i < n; i++) gearBag.push(make(item));
      else inventory[item] = n;
    }
    return {
      ...s,
      version: 6,
      roster,
      inventory,
      gearBag,
      nextGearId: next,
      buildings: { barn: 0, incubator: 0, kitchen: 0, permit: 0, workshop: 0, ...(s.buildings ?? {}), camper: s.buildings?.camper ?? 0 },
      expeditions: { active: [], log: [], ...(s.expeditions ?? {}) },
    };
  },
  // Phase 5a: two gear slots per monster (the old single piece moves into slot 1) and the list
  // of special fusion recipes found.
  6: (s) => ({
    ...s,
    version: 7,
    roster: (s.roster ?? []).map((m: AnySave) => {
      if (Array.isArray(m.gear)) return { ...m, gear: [m.gear[0] ?? null, m.gear[1] ?? null] };
      return { ...m, gear: [m.gear && typeof m.gear === "object" ? m.gear : null, null] };
    }),
    recipesFound: Array.isArray(s.recipesFound) ? s.recipesFound : [],
  }),
  // Phase 5b: relics owned and Field Guide family rewards claimed. Trait grids keep their 3x3
  // shape; they grow to 4x4 when the Tornado Alley Classic grants trait-grid-4x4.
  7: (s) => ({
    ...s,
    version: 8,
    relics: Array.isArray(s.relics) ? s.relics : [],
    guideRewards: Array.isArray(s.guideRewards) ? s.guideRewards : [],
  }),
  // Phase 6a: star tiers (0 for everyone), monster origins, legendary dens and Seasons. Older saves
  // never tracked origins, so the best guess is used: plus levels only ever come from fusion, so a
  // monster with plus > 0 was fused; m1 is the starter; everything else is "unknown", which the
  // no-fusions side cup lets in.
  8: (s) => ({
    ...s,
    version: 9,
    roster: (s.roster ?? []).map((m: AnySave) => ({
      ...m,
      stars: typeof m.stars === "number" ? m.stars : 0,
      origin: typeof m.origin === "string" ? m.origin : (m.plus ?? 0) > 0 ? "fused" : m.uid === "m1" ? "starter" : "unknown",
    })),
    dens: { wins: {}, lastWin: {}, tamed: [], ...(s.dens ?? {}) },
    season: { number: 1, tokens: 0, perks: {}, densBeaten: [], pastClears: [], ...(s.season ?? {}) },
  }),
  // Phase 6b: every monster gets an empty mythic gear slot and no mutation. Triple recipes found
  // go in the existing recipesFound list, so nothing else changes.
  9: (s) => ({
    ...s,
    version: 10,
    roster: (s.roster ?? []).map((m: AnySave) => ({
      ...m,
      mythicGear: m.mythicGear && typeof m.mythicGear === "object" ? m.mythicGear : null,
      mutation: m.mutation && typeof m.mutation === "object" ? m.mutation : null,
    })),
  }),
  // Phase 6c: no ascended stars yet, no Liberty League Finals teams or champion title, and fresh
  // weekly cup and Marathon records.
  10: (s) => ({
    ...s,
    version: 11,
    roster: (s.roster ?? []).map((m: AnySave) => ({ ...m, ascended: typeof m.ascended === "number" ? m.ascended : 0 })),
    liberty: { teams: {}, championAt: null, ...(s.liberty ?? {}) },
    postGame: {
      cup: { week: 0, wonWeek: -1, ...(s.postGame?.cup ?? {}) },
      marathon: { day: 0, best: 0, personalBest: 0, ...(s.postGame?.marathon ?? {}) },
    },
  }),
};

/** Every gear item that existed at save version 5 (frozen: migrations never read live content). */
const V5_GEAR = new Set([
  "bendy-straw", "foil-cape", "fuzzy-dice", "beaded-seat-cover", "rubber-band-ball", "bottle-cap-vest", "picnic-blanket-cape",
  "pressed-penny-pendant", "garden-gloves", "mosquito-net-veil", "cypress-walking-stick", "yellow-rain-slicker", "prize-rosette",
  "crawdad-claw-mitts", "screen-door-shield", "lucky-tackle-box", "campfire-lantern", "four-leaf-locket", "gator-tooth-necklace",
  "porch-swing-cushion",
]);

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
