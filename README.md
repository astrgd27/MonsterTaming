# MonsterTaming

A browser idle monster-taming game. You scout, tame, raise, fuse and gear monsters drawn from small everyday American life (soda pop, junk drawers, backyards, corner stores), then enter tourney gauntlets by hand where your team fights on its own with no healing between battles.

Status: **Phase 4a (League 3 playable)**. Station parties in areas to train and recruit (online and offline), level up, fuse same-family monsters, equip gear and clear the Backyard Brawl. The County Fair Cup then unlocks raising (care, feeding, branched evolution), eggs and the incubator, and ranch upgrades. Its final opens League 3, the Route 66 Rally, with Road Trip and Weather monsters (the first rank B), cross-family fusion, the 3x3 trait grid, the area rotation board, and new gold sinks.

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
| `src/content/fusion-chart.json` | Cross-family fusion chart: which family a pair of families makes |
| `src/content/bingo.json` | Trait grid bingo bonuses by tag |
| `src/engine/fusion.ts` | Same- and cross-family fusion, recipes, plus levels, skill and trait inheritance, fusion finder |
| `src/engine/traitgrid.ts` | 3x3 trait grid, bingo detection, swap and auto-arrange |
| `src/engine/rotation.ts` | Area rotation board: daily featured area and weekly event spawns |
| `src/engine/member.ts` | Battle entry for an owned monster with care and bingo bonuses |
| `src/engine/gear.ts` | Gear slot |
| `src/engine/tourney.ts` | Manual tourney gauntlets with HP carry-over, entry restrictions, unlocks and item prizes |
| `src/engine/care.ts` | Care stats: hourly decay, auto-feed, Feed/Play/Train |
| `src/engine/evolution.ts` | Branched evolution conditions, automatic evolution, hold toggle |
| `src/engine/eggs.ts` | Incubator and hatching |
| `src/engine/buildings.ts` | Barn, Incubator, Kitchen and Expansion Permit; roster limit |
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

## League 3 systems

- **Cross-family fusion** (Route 66 Rally tier 1). Two families make the family named in `fusion-chart.json` (every pair of families with monsters must be listed; `load.ts` checks it). The child is one rank above the higher parent, capped at the highest rank in that family; if that exact rank is missing, the nearest rank below. A recipe for two exact species always wins; recipes with `family:` parents are offered as an extra choice. The Fusion screen previews every possible child and has a finder that lists owned pairs able to make any species in your Field Guide.
- **Trait grid** (tier 2). Each monster's traits sit on a 3x3 grid (innate traits first, empty slots allowed, no repeats). Three traits sharing a tag in a row, column or diagonal score that tag's bingo from `bingo.json` (+8% to one stat per line; lines add up). Fused children keep their innate traits and pick up to 4 of their parents' traits at random. Swap any two slots, or press Auto-arrange. Before the unlock the grid is hidden, traits still work and bingos don't count.
- **Area rotation board** (tier 3). Each local calendar day one open area is featured (day number mod open areas, in content order): encounters with weight 5 or less are 3x as likely, wins give +25% XP and drop chances double. Encounters with an `event` name are event spawns on their schedule; they only roll once the board unlocks. The Areas tab shows today plus six days.
- **Gold sinks**. Barn levels 4-5 (18,000 and 32,000 gold, 70 and 80 monsters), Incubator level 3 (16,000), Kitchen level 3 (9,000) and the Expansion Permit (25,000 gold once League 3 opens) for a third scouting party. Earlier level costs are unchanged so League 2 pacing holds.
- **Night Drive Derby** side cup: tourney `restrict.elements` admits monsters with at least one listed element.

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
