# MonsterTaming

A browser idle monster-taming game. You scout, tame, raise, fuse and gear monsters drawn from small everyday American life (soda pop, junk drawers, backyards, corner stores), then enter tourney gauntlets by hand where your team fights on its own with no healing between battles.

Status: **Phase 3 (League 2 playable)**. Station parties in areas to train and recruit (online and offline), level up, fuse same-family monsters, equip gear and clear the Backyard Brawl. The County Fair Cup then unlocks raising (care, feeding, branched evolution), eggs and the incubator, and ranch upgrades.

## Running it

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests, including full content validation
npm run typecheck
npm run build      # static build in dist/, runs from any path
npm run balance    # headless balance report (npm run balance -- <level> <seeds>)
npm run pacing     # bot playthroughs: minutes to clear each main tourney
```

## Layout

| Path | What it holds |
| --- | --- |
| `src/content/*.json` | All game content: elements, families, skills, traits, items, areas, tourneys, recipes, unlocks |
| `src/content/species/*.json` | Species, one file per family |
| `src/engine/data/schema.ts` | Zod schemas for every content type |
| `src/engine/data/load.ts` | Validates content and checks every cross-reference |
| `src/engine/rng.ts` | Seeded, serializable RNG used for every random roll |
| `src/engine/state.ts` | Game state shape, monster creation, new game |
| `src/engine/stats.ts` | Stat formula (base + growth, potentials, temperament, plus level) |
| `src/engine/battle/` | Auto-battle simulator (`sim.ts`), monster AI and tactics (`ai.ts`), event types |
| `src/engine/balance.ts` | Headless balance runner used by `npm run balance` and tests |
| `src/engine/world.ts` | Areas, idle parties, encounters, taming, offline catch-up |
| `src/engine/leveling.ts` | XP curve, level-ups, learning skills |
| `src/engine/fusion.ts` | Same-family fusion, recipes, plus levels, inheritance |
| `src/engine/gear.ts` | Gear slot |
| `src/engine/tourney.ts` | Manual tourney gauntlets with HP carry-over, entry restrictions, unlocks and item prizes |
| `src/engine/care.ts` | Care stats: hourly decay, auto-feed, Feed/Play/Train |
| `src/engine/evolution.ts` | Branched evolution conditions, automatic evolution, hold toggle |
| `src/engine/eggs.ts` | Incubator and hatching |
| `src/engine/buildings.ts` | Barn, Incubator and Kitchen upgrades; roster limit |
| `src/engine/shop.ts` | Gold Shop for food and bait |
| `src/engine/sim/playthrough.ts` | Pacing bot used by `npm run pacing` and tests |
| `src/engine/save/` | Save versioning, migrations, export/import strings |
| `src/platform/storage.ts` | IndexedDB save store with localStorage fallback |
| `src/ui/` | React screens: Ranch (with care panel and incubator), Areas, Fusion, Shop and Upgrades, Tourneys, Field Guide, Battle Lab (dev), Save, check-in summary |
| `tests/` | Vitest suites |

The engine never imports UI code, so the same logic can run in tests and in a headless balance simulator later.

## How battles work

- Up to 6 monsters a side; 3 fight at once and the rest wait on the bench, entering in order as others faint.
- Turn order is by Agility with a little randomness. Each monster picks its own skill; the player's only control is the tactic (balanced, attack, support, conserve).
- Damage uses Attack vs Defense (physical) or Wisdom vs Wisdom (magic), level, element matchups (1.5x strong, 0.75x resisted, 0x no effect), crits and variance.
- Statuses are data-driven (`src/content/statuses.json`): stat changes, damage over time, lost turns, accuracy drops.
- HP and MP go in and come out of `runBattle`, so tourney gauntlets can carry damage between fights.
- Battles are deterministic for a seed; pass `log: false` for fast bulk or offline simulation.

## How raising works

- Unlocks with County Fair Cup tier 1 (`raising-care`). Before that, care is frozen and hidden.
- Every hour (offline too, capped at 8 hours like idle battles) food drops 4, mood 2 and fitness 1; discipline holds. Monsters out in a party get hungrier (food -6) but fitter (+1).
- Auto-feed (on by default): a monster at food 30 or lower eats a Ranch Kibble from the bag.
- Feed uses a food item (each shifts care differently); Play and Train have a 10-minute cooldown per monster.
- In battle, care average 70+ gives +5% stats; food under 20 gives -10%.
- Evolution is checked on level-up, on care changes and on each hourly tick. The first branch whose conditions all hold wins. A monster set to "hold evolution" never evolves.
- Eggs (tier 2) hatch in the incubator after real time, offline too; hatchlings start at level 1 with potentials of 8 or more. An egg waits if the barn is full.
- Wild monsters far below a monster's level give less XP (full up to a 3-level gap, then -12% per level, minimum 10%), so League 2 is reached by raising and evolving, not only by grinding.

## Adding a monster

1. Add an entry to the family file in `src/content/species/<family-id>.json` (family, elements, rank, stats, learnset, art). A new family file must also be imported in `src/content/index.ts`.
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
