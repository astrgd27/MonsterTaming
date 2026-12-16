# MonsterTaming

A browser idle monster-taming game. You scout, tame, raise, fuse and gear monsters drawn from small everyday American life (soda pop, junk drawers, backyards, corner stores), then enter tourney gauntlets by hand where your team fights on its own with no healing between battles.

Status: **Phase 0 (foundations)**. The engine scaffolding, content pipeline and save system exist; scouting, battles and tourneys come next.

## Running it

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests, including full content validation
npm run typecheck
npm run build      # static build in dist/, runs from any path
```

## Layout

| Path | What it holds |
| --- | --- |
| `src/content/*.json` | All game content: elements, families, species, skills, traits, items, areas, tourneys, recipes, unlocks |
| `src/engine/data/schema.ts` | Zod schemas for every content type |
| `src/engine/data/load.ts` | Validates content and checks every cross-reference |
| `src/engine/rng.ts` | Seeded, serializable RNG used for every random roll |
| `src/engine/state.ts` | Game state shape, monster creation, new game |
| `src/engine/stats.ts` | Stat formula (base + growth, potentials, temperament, plus level) |
| `src/engine/save/` | Save versioning, migrations, export/import strings |
| `src/platform/storage.ts` | IndexedDB save store with localStorage fallback |
| `src/ui/` | React screens: Ranch, Field Guide (dev content viewer), Save |
| `tests/` | Vitest suites |

The engine never imports UI code, so the same logic can run in tests and in a headless balance simulator later.

## Adding a monster

1. Add an entry to `src/content/species.json` (family, elements, rank, stats, learnset, art).
2. Reference it from an area's `encounters`, a tourney team, an evolution or a recipe.
3. Run `npm test`. The content test lists every broken reference at once.

## Changing the save format

Bump `CURRENT_SAVE_VERSION` in `src/engine/save/migrations.ts`, add a migration from the previous version, and add a test. Old saves must always load.

## Defaults chosen for open design questions

These are easy to change later:

- **Art:** emoji placeholders with a family color until real art exists.
- **Monetization:** none; timers are tuned for patience, not spending.
- **Saves:** browser-only (IndexedDB) plus export/import strings; no accounts yet.
- **Fusion:** always succeeds (no failure or accident results).

The full design plan lives in the project's plan doc.
