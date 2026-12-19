# Monster Ranch: Americana

A browser idle monster-taming game. You scout, tame, raise, fuse and gear monsters drawn from small everyday American life (soda pop, junk drawers, backyards, corner stores), then enter tourney gauntlets by hand where your team fights on its own with no healing between battles.

Status: **v1.0.0, feature complete** (see CHANGELOG.md). Station parties in areas to train and recruit (online and offline), level up, fuse same-family monsters, equip gear and clear the Backyard Brawl. The County Fair Cup then unlocks raising (care, feeding, branched evolution), eggs and the incubator, and ranch upgrades. Its final opens League 3, the Route 66 Rally, with Road Trip and Weather monsters (the first rank B), cross-family fusion, the 3x3 trait grid, the area rotation board, and new gold sinks. The Route 66 final opens League 4, the Bayou Bash, with Folklore monsters and swamp critters, skill inheritance picking, gear crafting at the Workshop with an offline craft queue, and a daily side quest board. The Bayou Bash final opens League 5, the Gold Rush Open, with the Garage family, mine monsters and the first rank A, duplicate fusion and plus levels, gear enhancement with charm sockets, and expeditions that run for hours while you're away. The Gold Rush final opens League 6, the Big Apple Invitational, with the Subway and Block and Bodega families, special fusion recipes, Field Guide re-summoning and a second gear slot. The Big Apple final opens League 7, the Tornado Alley Classic, with the County Road and Storm Cellar families, battle weather and terrain, gear sets, a 4x4 trait grid and relics. The Tornado Alley final opens League 8, the Hollywood Showdown, with the Drive-In Night and Video Rental Night families, star ranks past level 99, six legendary dens and Seasons. The Hollywood final opens League 9, the Space Coast Grand Prix, with the Backyard Stargazing and Science Fair families, mutation fusion with catalysts, triple fusion into legendaries and six rank X mythics, and a mythic gear slot. The Space Coast final opens League 10, the Liberty League Finals, with the Summer Camp family, a seventh mythic, a no-repeats rule across its three rounds and a champion moment; winning it opens the post-game: weekly rotating cups, Ascension stars 6-10 and the daily Marathon. Seasonal events (Fourth of July, Thanksgiving week, Snow Day) run on the calendar once League 2 is cleared.

## Running it

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests, including full content validation
npm run typecheck
npm run build      # static build in dist/, runs from any path
npm run balance    # headless balance report (npm run balance -- <level> <seeds>)
npm run pacing     # bot playthroughs: minutes to clear each main tourney
npm run a11y       # build, then axe-core accessibility + 360 px layout check in headless Chromium (about a minute)
npm run bench:advance  # time an 8-hour offline catch-up at four points in the game
npm run art:sheet  # render every portrait to PNG contact sheets for art review
```

## How to play

Pick a starter, put monsters in a scouting party and let them fight on their own, online or off. Tame what they meet, raise and fuse your favourites, and gear them up. When a team is ready, enter a tourney by hand; it fights several battles in a row with no healing. Each tourney you clear unlocks the next system, and the in-game guide and Help & Glossary tab explain each one as it arrives.

## Deploying

The build is static and uses relative paths, so `dist/` runs from any host. `.github/workflows/deploy.yml` publishes it to GitHub Pages. For now it runs only when started by hand from the Actions tab, after Pages is enabled (Settings > Pages > Source: GitHub Actions).

## Credits and licensing

All art is generated procedurally from species data in `src/ui/art/`, and the optional sound is synthesized with WebAudio, so the game ships no third-party art or audio. Monsters draw on everyday places and objects; no real brands or people are depicted.

`npm run a11y` is not part of `npm test` because it builds and drives a browser. It needs Playwright with Chromium available to `require("playwright")` (it doesn't install browsers). It serves `dist/` with `vite preview`, audits a new game (with the guide) and a seeded late-game save (`tests/fixtures/save-v10.json` plus the post-game unlocks): the check-in dialog, every tab, a monster's details, a help popover and high-contrast mode at 130% text, using the WCAG 2.1 A/AA and best-practice rules. It then loads every tab at 360x740 and fails on horizontal scrolling. Any serious or critical violation fails the run; screenshots go to `$TMPDIR/monstertaming-a11y`.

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
| `src/content/special-recipes.json` | Special fusion recipes: named parent pairs, the child they make, a Field Guide hint and an optional recipe chain |
| `src/content/grand-recipes.json`, `src/engine/grandfusion.ts` | Grand Fusion (post-game): four-parent grand recipes, their conditions, discovery and inheritance |
| `src/engine/resummon.ts` | Field Guide re-summon: cost by rank, barn check |
| `src/content/weather.json`, `terrains.json` | Battle weather (element boosts and dampens) and terrains |
| `src/engine/weather.ts` | Daily area weather, battle conditions for areas and tourney fights |
| `src/content/gear-sets.json` | Gear sets and their 2-piece bonuses (pieces name their set in `items.json`) |
| `src/engine/relics.ts` | Relics: team-wide passives brought into tourneys |
| `src/content/events.json`, `src/engine/events.ts` | Seasonal events: yearly windows, bonus spawns, event shop; event quests live in `quests.json` |
| `src/engine/fieldguide.ts` | Field Guide completion by family and the 50%/100% family rewards |
| `src/engine/stars.ts` | Star ranks: rank-up costs, cap and checks (the +5% per star lives in `stats.ts`) |
| `src/content/dens.json`, `src/engine/dens.ts` | Legendary dens: when each opens, the boss fight, Gold Stars and the tame roll |
| `src/engine/seasons.ts`, `src/engine/perks.ts` | Seasons: closing, the token formula and permanent perks |
| `src/content/fusion-chart.json` | Cross-family fusion chart: which family a pair of families makes |
| `src/content/bingo.json` | Trait grid bingo bonuses by tag |
| `src/engine/fusion.ts` | Same- and cross-family fusion, recipes, plus levels, skill and trait inheritance, fusion finder |
| `src/engine/mutation.ts` | Mutation fusion: catalysts, the element rule and mutation rolls |
| `src/engine/traitgrid.ts` | 3x3 trait grid, bingo detection, swap and auto-arrange |
| `src/engine/rotation.ts` | Area rotation board: daily featured area and weekly event spawns |
| `src/engine/member.ts` | Battle entry for an owned monster with care and bingo bonuses |
| `src/engine/gear.ts` | Gear pieces (instances), equipping, enhancement +1..+10, charm sockets, `gainItem` for every reward path |
| `src/engine/gearMath.ts` | Enhancement math shared by the battle simulator and the gear screens |
| `src/content/expeditions.json` | Expedition destinations: power, gold/XP/finds per hour, loot table, optional unlock |
| `src/engine/expeditions.ts` | Expeditions: start, recall, power and duration scaling, return in the idle loop |
| `src/content/crafting.json` | Gear crafting recipes (materials + gold, tier, `hidden` flag) |
| `src/content/quests.json` | Side quest templates the daily board draws from |
| `src/engine/crafting.ts` | Gear crafting, Workshop tiers and discount, craft queue |
| `src/engine/quests.ts` | Daily side quest board: draw, progress events, claiming, auto-claim |
| `src/engine/tourney.ts` | Manual tourney gauntlets with HP carry-over, entry restrictions, unlocks and item prizes |
| `src/engine/liberty.ts` | League 10 no-repeats rule, recorded teams, champion moment |
| `src/engine/gauntlet.ts` | Shared no-healing gauntlet runner for weekly cups and the Marathon |
| `src/engine/cups.ts`, `src/content/cups.json` | Post-game weekly rotating cups |
| `src/engine/ascension.ts` | Ascension stars 6-10 |
| `src/engine/marathon.ts` | Post-game daily Marathon gauntlet |
| `src/engine/calendar.ts` | Seven-day calendar (pure functions over content and date) |
| `src/engine/care.ts` | Care stats: hourly decay, auto-feed, Feed/Play/Train |
| `src/engine/evolution.ts` | Branched evolution conditions, automatic evolution, hold toggle |
| `src/engine/eggs.ts` | Incubator and hatching |
| `src/engine/buildings.ts` | Barn, Incubator, Kitchen and Expansion Permit; roster limit |
| `src/engine/shop.ts` | Gold Shop for food and bait |
| `src/engine/sim/playthrough.ts` | Pacing bot used by `npm run pacing` and tests |
| `src/engine/save/` | Save versioning, migrations, export/import strings |
| `src/platform/storage.ts` | IndexedDB save store with localStorage fallback |
| `src/ui/` | React screens: Ranch (with care panel and incubator), Areas, Fusion, Shop and Upgrades, Workshop, Gear, Expeditions, Quests, Tourneys, Field Guide, Help & Glossary, Battle Lab (dev), Save & Settings, check-in summary |
| `src/ui/tabs.ts`, `src/ui/badges.ts` | Tab groups, which tab each unlock lives in, and the pure badge selectors |
| `src/ui/onboarding.ts`, `src/ui/prefs.ts` | First-run guide steps, the "new system" card queue (pure), and UI preferences in localStorage |
| `src/ui/Info.tsx`, `src/ui/glossary.ts` | Tap/keyboard help popovers and the glossary behind them |
| `tests/` | Vitest suites |

The engine never imports UI code, so the same logic can run in tests and in a headless balance simulator later.

## How battles work

- Up to 6 monsters a side; 3 fight at once and the rest wait on the bench, entering in order as others faint.
- Turn order is by Agility with a little randomness. Each monster picks its own skill; the player's only control is the tactic (balanced, attack, support, conserve).
- Damage uses Attack vs Defense (physical) or Wisdom vs Wisdom (magic), level, element matchups (1.5x strong, 0.75x resisted, 0x no effect), crits and variance.
- Statuses are data-driven (`src/content/statuses.json`): stat changes, damage over time, lost turns, accuracy drops.
- HP and MP go in and come out of `runBattle`, so tourney gauntlets can carry damage between fights.
- Battles are deterministic for a seed; pass `log: false` for fast bulk or offline simulation.
- **Sudden death** (`SUDDEN_DEATH_*` in `sim.ts`). From round 30 every hit and damage-over-time tick is multiplied by 1.1^(round - 29), compounding (x1.10 in round 30, x1.21 in round 31, about x2.85 in round 40), and every heal (heal skills, regen, the turn-heal mythic gear) is halved. A `sudden-death` event marks round 30 in the log.
- **No draws.** The 40-round cap stays as a backstop: if both sides still stand, the side with the higher share of its total HP left (all its monsters, fainted ones counting as 0) wins, and an exact tie goes to side 1, the defender (the opponent in tourneys, dens, cups and the Marathon; the wild side in idle battles). The `end` event carries `onHp: true`. If both sides fall on the same hit (reflect), side 1 also takes it. The `"draw"` result stays in the type for old logs but `runBattle` no longer returns it.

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

## League 4 systems

- **Region South.** Cypress Bayou opens with `league-4`; Porch & Pier with Bayou Bash tier 1. The Folklore family (12 species, F-B) is locked behind `league-4`. Six swamp critters join the existing Critters family with a per-species `unlock: "league-4"`: they don't spawn and aren't fusion children until then (`speciesAvailable` in fusion.ts), so earlier Critters fusions are unchanged.
- **Bayou Bash** (League 4, tiers 1-3, five fights each, teams of 4/4/5). Every fight has a monster that spreads **Swamp Gas** (Grime DoT, 6% max HP a round). Side cup: **Crawdad Boil Invitational**, Critters or Splash (`restrict.match: "any"` admits a monster that passes any listed limit).
- **Skill inheritance** (tier 1). The Fusion screen lists the parents' skills as checkboxes. Slots = 2 + floor(average parent plus / 2), max 6. "Suggest" (and the pacing bot) picks the strongest damaging skills plus one heal or buff. Before the unlock the child gets 2 random parent skills, exactly as before.
- **Gear crafting** (tier 2). Recipes turn materials + gold into gear instantly. The Workshop (3 levels: 6,000 / 15,000 / 30,000 gold) opens tier 2 at level 1 and tier 3 at level 2, and takes 15% off crafting gold per level. Materials come from area drops and, once crafting is unlocked, from defeated wild monsters by family: each family in `families.json` has `drops: [{ item, chance }]`, rolled per defeated wild monster after a won idle battle (doubled in the featured area). Gear can carry passives in `gear.effects`, using the trait effect shapes (stat-mult, regen, element-resist, status-immune). The **craft queue** auto-crafts one chosen recipe from the idle loop (offline too) whenever materials and gold allow, until 5 are in the bag.
- **Side quest board** (tier 3). Each local day the board draws 3-5 requests (one per kind: deliver, area wins, hatch, fuse a family, craft) from `quests.json`, seeded by the save's `questSeed` and the day number. Progress counts idle wins, hatches, fusions and crafts; deliver quests only inspect the roster. Rewards are gold, materials, rare eggs, and some reveal `hidden` crafting recipes. Claim by hand or turn on auto-claim (claims from the idle loop, and before the board turns over at midnight).
- Save version 5 adds `buildings.workshop`, `crafting`, `quests` and `questSeed` (from `createdAt` for migrated saves).

## League 5 systems

- **Region Mountain West.** Prospector's Creek opens with `league-5`; the Old Mine Shaft with Gold Rush Open tier 1. The Garage family (12 species F-B plus rank A Grand Torque) is locked behind `league-5`. Five mine monsters join the Junk Drawer family with a per-species `unlock: "league-5"` (Pickaxolotl, Glowhat, Gold Panda, Bonanza Cart and rank A Mother Lode), and rank A Blizzardon (Weather) and Cloverleaf Colossus (Road Trip) do the same, so earlier fusions are unchanged. Rank A budgets: base 275, growth 21. Cross-family fusion of a B parent into a family that has an A child now makes rank A.
- **Gold Rush Open** (League 5, tiers 1-3, teams of five, five fights each, opponents level 52-66). Side cup: **Panning Contest**, Metal or Dirt monsters only.
- **Plus levels** (tier 1, `plus-levels`). Fusing two of the same species offers that species first (rank-up children stay possible): the child keeps the species with plus = max(parent plus) + 2. Other fusions stay at floor(average) + 1. Plus caps at 99 and adds 2% to every stat. Inherited skill slots get +1 per 4 plus on the higher parent, up to 8, and owned monsters bring up to 8 skills into battle (6 before).
- **Gear pieces, enhancement and sockets** (tier 2, `gear-enhancement`). Since save v6 every piece of gear is its own instance (`gearBag` for unequipped pieces, `monster.gear` for worn ones), so it can carry a level and charms; before the unlock pieces behave exactly like the old item gear. Enhancing costs gold (100 x level² x (1 + gear value / 10)) plus Scrap Bolts (+1..+5) and Gold Nuggets (+6..+10); each level adds 8% of the gear's stats. Some gear has 1-2 sockets; **charms** (new item kind) add a flat stat, a stat multiplier, an element resist or a status immunity. Charms drop in the Old Mine Shaft (only once enhancement unlocks) and are crafted at the Workshop (recipes with `unlock: "gear-enhancement"`).
- **Expeditions** (tier 3, `expeditions`). Send 1-3 monsters not in a scouting party to a destination in `expeditions.json` for 2, 8 or 24 hours. Rewards (gold, XP, finds rolled from the loot table: materials, charms, eggs) scale with (team power / destination power)^1.5, capped at 1.25 ratio and zero below 0.25, and with trip length (longer trips pay a little more per hour). The return is an idle-loop event in `advance`, so it lands offline too, regardless of the 8-hour offline cap. Away monsters can't scout, fuse, be released or enter tourneys. One slot; the Pop-up Camper (60,000 gold) adds a second. Two destinations wait for `league-6`.
- Save version 6 turns equipped and bag gear into pieces (a frozen list of v5 gear ids, since migrations never read live content), and adds `gearBag`, `nextGearId`, `expeditions` and `buildings.camper`.

## League 6 systems

- **Region Big Apple.** The Subway and Commute family (17 species, F-A) and the Block and Bodega family (18 species, F-A) are locked behind `league-6` and live in two city areas: the Subway Platform (`area-subway`, Big Apple tier 1) and Rooftops & Fire Escapes (`area-rooftops`, tier 2), each with weekly event spawns. New traits share a `city` tag (bingo: Bright Lights, ATK +8%).
- **Big Apple Invitational** (League 6, tiers 1-3, teams of five, five fights each, no healing). Tier 1 grants special recipes, Far Expeditions and the Subway Platform; tier 2 grants re-summon and the Rooftops; tier 3 grants the second gear slot and the `league-7` placeholder. Side cup: **Subway Series**, Subway or Spark monsters only.
- **Special recipes** (tier 1, `special-recipes`). `special-recipes.json` lists named pairs (species + species, or species + `family:`), order-independent. Once unlocked, a hit overrides the chart and every other recipe (species pairs beat family pairs; same-species pairs never hit). The first fusion of a recipe records it in `recipesFound`; the Field Guide lists found recipes and a hint for the rest, the Fusion screen marks a hit as a "???" special result until it's found, and the finder keeps unfound recipes secret.
- **Field Guide re-summon** (tier 2, `field-guide-resummon`). Any species in the Field Guide comes back at level 1 for gold: F 1,500 · E 3,000 · D 6,000 · C 12,000 · B 25,000 · A 60,000. Needs room in the barn.
- **Second gear slot** (tier 3, `gear-slot-2`). `monster.gear` is a two-entry array since save v7; slot 2 only takes gear once the unlock is owned. Equip, enhancement, sockets, battle stats (`gear2` on the battle entry), expedition power, holding evolutions and the UI all cover both slots. A piece can only be in one slot, and away monsters can't change gear.
- Save version 7 moves the old single piece into slot 1 and adds `recipesFound`.

## League 7 systems

- **Region Great Plains.** The County Road family (18 species, F-A) and the Storm Cellar and Pantry family (18 species, F-A) are locked behind `league-7`. The Prairie County Road opens with `league-7`; the Farmhouse Storm Cellar with Tornado Alley tier 1. Each has weekly event spawns. New trait tags: `plains` (Amber Waves, HP +8%) and `cellar` (Riding Out the Storm, DEF +8%).
- **Tornado Alley Classic** (League 7, tiers 1-3, teams of five, six fights each, no healing; opponents level 82-87, 87-92, 92-97). Every fight declares its weather and terrain. Tier 1 grants Weather and Terrain, Gear Sets and the Storm Cellar; tier 2 grants the 4x4 trait grid; tier 3 grants Relics and the `league-8` placeholder. Each tier also awards a relic. Side cup: **Storm Chaser Stakes**, County Road or Gust monsters only.
- **Weather and terrain** (tier 1, `weather-affinities`). Battles take an optional weather and terrain. A weather boosts some elements (attack and magic skills x1.2) and dampens others (x0.8), per `weather.json`; monsters whose species `terrain` matches the battle's terrain get +10% to every stat. Each area rolls one weather a local day from its `weather` table (seeded by area and day number) and has a fixed terrain; idle battles use them once the unlock is owned, and the rotation board shows each area's weather. Tourney fights that declare a weather always fight in it; declared terrain applies once the unlock is owned. The battle log's `start` event carries the weather, terrain and which monsters are on home terrain. Balance runs use clear weather and no terrain.
- **Gear sets** (tier 1, `gear-sets`). Gear items may name a `set`; two different pieces of one set in the two gear slots give the set's bonus (flat stats and trait-shaped effects). Six sets: Rain Gear, Miner's Kit, Bayou Angler, Commuter Kit, Storm Chaser, Pantry Shelf.
- **4x4 trait grid** (tier 2, `trait-grid-4x4`). On the grant every grid grows from 9 to 16 slots; a trait at row r, column c moves from r*3+c to r*4+c. Lines become 4 rows, 4 columns and 2 diagonals of four, each worth 1.25x the tag's bonus (+10% instead of +8%). Fused children inherit up to 6 parent traits (4 before). 3x3 grids behave exactly as before until then.
- **Relics** (tier 3, `relics`). Relic items (10) go into `state.relics` when gained (a duplicate pays 2,500 gold). Bring one relic per tourney team from the Tourneys tab: stat bonuses (optionally limited to a family or element), resists, regen, weather shield (skills ignore dampening) or a heal of HP/MP at the start of each tourney fight. Found in League 7 tourney prizes, the side cup, two new expedition destinations and two Workshop recipes.
- **Seasonal events** (`events.json`, gated on `league-3`, i.e. after the County Fair Cup). Fourth of July (July 1-7), Thanksgiving week (the fourth Thursday of November, three days either side) and Snow Day (December 15 - January 5, across New Year). While an event runs: a banner, its species spawn in every open area at that area's levels, an event shop sells an egg and a food, and an event quest goes on the board. Event species (13, in the Hometown family with an `event` field) are never fusion children. Event logic reads the game clock passed in, never `Date.now`.
- **Field Guide**: completion per family and for special recipes; claim 150 gold per family species at 50% and 600 per species at 100% (after the County Fair Cup).
- **Side quests**: 38 regular templates plus 3 event quests, with two new kinds, `fuse-rank` (fuse a monster of rank X or higher) and `enhance` (polish gear N times). Quests for families that aren't open yet are never drawn.
- Save version 8 adds `relics` and `guideRewards`.
- The pacing bot starts on January 11 (outside every event window), plays League 7, wears set pairs once gear sets open and brings a relic once relics open.

## League 8 systems

- **Region Southern California.** The Drive-In Night family (18 species, F-A) and the Video Rental Night family (18 species, F-A) are locked behind `league-8`. The Starlight Drive-In opens with `league-8`; the Strip Mall Video Store with Hollywood Showdown tier 1. Each has three weekly event spawns. New trait tags: `drivein` (Under the Stars, ATK +8%), `rental` (Friday Night In, DEF +8%) and `legend` (Local Legend, HP +8%). Three special recipes: Double Feature, Rubber Suit, Couch Potato.
- **Hollywood Showdown** (League 8, tiers 1-3, teams of five, six fights each, no healing; opponents level 95-99 since MAX_LEVEL stays 99, and difficulty climbs through opponent stars: tier 1 0-1, tier 2 1-2, tier 3 2-4). Fights may declare `stars` per opponent; the Tourneys tab shows the star range per fight. Tier 1 grants Star Ranks and the Video Store, tier 2 Legendary Dens, tier 3 Seasons and the `league-9` placeholder. Gold Star prizes: 15, 20, 20. Side cup: **Saturday Matinee Cup**, no fusions allowed (`restrict.noFused`).
- **Monster origins** (save v9). Each monster records how it joined: `starter`, `tamed`, `hatched`, `fused`, `summoned`, `legendary` or `unknown`. The no-fusions rule refuses `fused` and `summoned` (a re-summon is neither tamed nor hatched). The v8 to v9 migration marks monsters with plus > 0 as `fused` (plus only comes from fusion), `m1` as the starter, and everything else as `unknown`, which counts as allowed.
- **Star ranks** (tier 1, `star-ranks`). A level 99 monster ranks up for Gold Stars and gold: 2/20,000, 4/40,000, 6/70,000, 10/110,000, 15/160,000 for stars 1-5. Each star is +5% to every stat (in `computeStats`, so battle, expedition power and the bot all see it); the level stays 99. Fused children keep floor(average parent stars / 2). Gold Stars come from League 8 tourneys, legendary dens and the Studio Backlot Tour expedition.
- **Legendary dens** (tier 2, `legendary-dens`). Six rank S legendaries (the Roadside Legends family, `legendary: true`) each have one den in `dens.json`: an area plus weekdays and/or that area's daily weather. Open dens show on the Areas tab with a Challenge button; one fight against the boss (level 99, 5 stars, 3-4x HP) and two starred escorts, team of five. A win pays 3 Gold Stars (+5 the first time), 8,000 gold and a seeded 25% tame roll; the fourth win (or later) always tames it. One win per den per local day; the stored day never rolls back. With a full barn, or while one is already on the ranch, there is no roll (a released legendary can be won back). Legendaries never appear in the wild, in eggs or in recipes, can't be fusion parents or children, and can't be re-summoned. The family stays off the fusion chart.
- **Seasons** (tier 3, `seasons`). Closing the Season resets tourney clears for leagues 1-8, gold (to 10,000, +15,000 per Producer's Advance rank) and every monster's level (to 1). Unlocks, areas, stars, plus levels, skills, gear, traits, items, relics, eggs, dens and the Field Guide stay. It pays Season Tokens = floor((sum of league numbers of main tourneys cleared + 2 per side cup) / 4) + 3 per legendary den beaten this Season + floor(Field Guide % / 10); a full Season is 59. A tourney first cleared again in a later Season pays its full first-clear gold and XP but no unlocks or prize items (`season.pastClears`). Seven perks: Film School (+10% XP), Box Office (+10% gold), Late Show (+1 h offline cap), Second Unit (+1 scouting party), Warm Projector (eggs 15% faster), Rerun Rights (re-summon 20% cheaper), Producer's Advance (+15,000 stipend). Rank r costs r times the perk's base (3-15 tokens). The header shows the Season number.
- Save version 9 adds `stars` and `origin` on monsters, `dens` and `season`.
- The pacing bot plays League 8: it ranks up its top five (fewest stars first), sends spare monsters to the Gold Star expedition and tries open dens once an hour. It skips Seasons.

## League 9 systems

- **Region Florida's Space Coast.** The Backyard Stargazing family (18 species, F-A, `field`) and the Science Fair family (18 species, F-A, `indoors`) are locked behind `league-9`, with 33 fusion chart rows. The Launch-View Beach Lot opens with `league-9`, the Rocket Sign Motel with tier 1; each has weather and two weekly event spawns, and drops League 9 materials (Glow-Star Sticker, Tri-Fold Scrap, Moon Rock), Gold Stars (0.6%) and catalysts (0.1-0.15%). New trait tags `stargazer`, `sciencefair`, `mythic` and `mutant`. Three special recipes: Meteor Science, Grand Prize Telescope, Planet Report. Expedition: Roadside UFO Museum (power 7,500).
- **Space Coast Grand Prix** (League 9, tiers 1-3, teams of six, seven fights, no healing, level 99 opponents with stars 2-3 / 3-4 / 4-5, several mutated per tier). Tier 1 grants Mutation Fusion and the Rocket Motel, tier 2 Triple Fusion, tier 3 Mythic Gear and `league-10`. Side cup: **Model Rocket Club Cup**, one family only (`restrict.oneFamily`), teams of four. Seasons never reset League 9 (`SEASON_RESET_MAX_LEAGUE` stays 8, and the token formula counts leagues 1-8 only).
- **Mutation fusion** (tier 1, `mutation-fusion`, `src/engine/mutation.ts`). A two- or three-parent fusion may use one catalyst (Meteorite Shard dirt, Glow-Stick Goo glow, Static Balloon spark, Fizz Crystal fizz, Tinfoil Hat Scrap metal), which is used up. The child's `mutation` stores the catalyst, its battle elements (the catalyst's element joins as a second element, or replaces the second one; no change if it already has it), and one trait drawn from the catalyst's three-trait pool. A mutated monster gets +10% to every stat (`MUTATION_STAT_BONUS`). Mutations never stack and are never passed down. Element changes apply in battle only; family, entry rules and quests use the species.
- **Triple fusion** (tier 2, `triple-fusion`, `triple-recipes.json`). Eight recipes, order-independent, each parent level 50+: two make rank S legendaries (Lamplight Keeper, Jackalope King), six make the rank X mythics. A parent slot may be `family:<id>` (at most one per recipe); legendaries may be parents, mythics and event monsters may not. Recipes are secret until made; the Field Guide shows hints. The child gets floor(average stars / 2), floor(average plus) + 1, potentials from the best two parents, skills (slots of the two highest-plus parents) and traits drawn from all three parents. Monsters in a party or on an expedition must be recalled first.
- **Rank X mythics** (`space-age-mythics`, `mythic: true`): Saucerwing, Countdown Colossus, Freezedry Wyrm, Orrerion, Kaboomcano, Rocket Sentinel. Base 338-363, growth 24-26. Triple fusion only: never wild, in eggs, dens, two-parent recipes or the chart; they can't be fused again; re-summon (240,000 gold) opens for a mythic only once you've made one.
- **Mythic gear** (tier 3, `mythic-gear`). A third gear slot that only takes mythic gear (no stats, sockets, sets or polish). Six pieces crafted at the Workshop (tier 3 recipes, 240,000-300,000 gold, 20-30 Gold Stars plus League 9 materials): Countdown Clock (acts first in round 1), Bubble Helmet (survives one lethal hit per fight at 1 HP), Rooftop Antenna (no all-foe spread penalty), Freeze-Dried Pouch (heals 5% max HP after each of its own turns), Gold Foil Visor (reflects 15% of each hit), Space Blanket (immune to harmful statuses). Each piece once per team in tourneys and dens.
- Save version 10 adds `mythicGear` and `mutation` (both null) on monsters.
- The pacing bot plays League 9 with its top six, puts a held catalyst into its spare fusions, and saves gold for the next star before polishing gear once Gold Stars are in hand.

## League 10 systems

- **Region: hometown Fourth of July.** The Summer Camp family (18 species, F-A, `water`, locked behind `league-10`) has nine evolutions, 18 fusion chart rows, trait tag `camp`, and two special recipes (Campfire Tales: Fibberghost + Yarnspinner = Ghostorian; Potluck Supper: Trayceratops + Gourdgantua = Mess Hall Mammoth). Triple recipe Hometown Jubilee (Bonfiremaw + Ferrisaurus + Reveillion) makes **Jubileon**, the seventh rank X mythic (`jubilee-mythics`, base 360). New area Lake Lantern Camp & Bandstand (`league-10`, weather, three weekly events, Gold Stars 0.6%). 304 species in all.
- **Liberty League Finals** (League 10, tiers liberty-1..3, teams of six, seven fights, no healing, level 99 opponents at 4-5 stars with mutations and mythic gear; 3 foes in fights 1-6 and 4 in the final). `restrict.noRepeats`: a monster on the winning team of an earlier round can't enter a later one (`liberty.teams`, kept for good, by uid). Tier 1 grants `liberty-semifinals`, tier 2 `liberty-championship`, tier 3 `post-game`, sets `liberty.championAt`, posts the fireworks feed entry and shows the "Liberty League Champion" title in the header. First clears pay Liberty Medals (2/3/5) and Gold Stars (30/35/40). Seasons never reset League 10.
- **Weekly cups** (`post-game`, `cups.json`): six rule sets (one family, rank D and below, no mythic gear, one shared element, level 50 cap, no fused monsters), one per week starting Monday (`cupWeekOf`, week number mod 6), four fights, teams of six. The prize (25,000 gold, 15 Gold Stars, 1 Liberty Medal, 2 catalysts) pays once per week; the stored week never moves backward. Cup runs give no XP and don't count as battles won.
- **Ascension** (`post-game`): a level 99, 5-star monster can take Ascension stars 6-10 (`ascended` 1-5), each +4% to every stat. Costs per star: 1/2/3/4/5 Liberty Medals and 10/15/20/25/30 Gold Stars (15 medals and 100 Gold Stars in all). Medals come only from Liberty first clears, weekly cups and Marathon milestones. Fusing resets it (the child starts at 0).
- **Marathon** (`post-game`): endless no-healing gauntlet for a team of six, seeded by the day (`marathon-<day>-<fight>`), manual only. Foes scale with the fight number: 3-6 foes, 0-5 stars, ranks C/B up to A/S/X, mutation chance up to 80%, mythic gear from fight 50, extra HP from fight 80. One scored run per day (later runs are practice and change nothing), capped at 200 fights. Milestones on the day's best: 10 fights (20,000 gold + 3 Gold Stars), 20 (8 Gold Stars + 1 medal), 30 (1 medal + 1 catalyst), each once per day. Personal best is kept.
- **Calendar** (`area-rotation`): seven days ahead with the featured area, each area's weather, weekly events and dens, seasonal events, and (post-game) the week's cup.
- Save version 11 adds `ascended` on monsters, `liberty` and `postGame`.
- The pacing bot plays League 10 with its best six unused monsters per tier, re-summons rank A/B monsters to fill later rounds, trains only rank B+ trainees with level 99 escorts, keeps the next Liberty team off expeditions, and alternates balanced and attack tactics on Liberty attempts.

## Phase 7a balance pass

- **Expedition powers** (`expeditions.json`) were re-scaled to what real teams reach. Formula for the unlock-gated destinations: required power = 90% of the lowest three-monster expedition power any of the 11 pacing seeds had when it first cleared the tourney that grants the unlock, rounded down to 250. Bowling Alley 4,500 and Roller Rink 5,000 (Far Expeditions, Big Apple tier 1: lowest 5,053), One-Room Schoolhouse 5,750 (`league-7`, Big Apple final: 6,396), Storm Chaser Camp 6,000 (weather, Tornado Alley tier 1: 6,624), Studio Backlot 6,500 (star ranks, Hollywood tier 1: 7,214), Roadside UFO Museum 7,500 (mutation fusion, Space Coast tier 1: 8,461). The League 5 ladder below them keeps its order and rewards but now fits a League 5 team (expeditions open at 4,964): Grandma's Attic 2,500, Abandoned Drive-In 3,000, Lake Cabin 3,500, Ghost Town 4,000, Fire Lookout 4,250 (were 5,000-17,000, and 22,000-34,000 for the late ones).
- **Pacing bot** (`src/engine/sim/playthrough.ts`, a measurement tool, not game logic). From League 7 it picks tourney teams by power x an element matchup score against every declared foe in the fight's weather (plus home terrain), and swaps one pick every six failed attempts. Before League 10 it re-summons rank A/B species from the Field Guide with spare gold (holding gear polish while it saves for one), preferring species that suit the next tourney and that it owns fewest of; from League 6 cross-family fusion ties go to species it owns fewest of. Once the core team is at the star cap, spare stars go to the next six. It brings the best HP fight-heal relic. From League 8 it releases rank F-D spares to keep 10 barn slots free, so it tames the rank B and A monsters (levels 95-99) in the newest areas. In League 10 it caps stars at 3 while gold is short (under 500,000), sends a weaker ready group of six to earlier Liberty rounds, sends a learner on each expedition with two escorts, crafts and wears one of each mythic piece only once its core team is at five stars (it used to craft four of every mythic piece and never wear them), and recruits until it has three spare rank B+ monsters beyond the six per round still to play. `npm run pacing:check` runs the 11 seeds and fails unless all clear the Liberty League final within 18,000 minutes.

## Recipe chains and Grand Fusion

- **Recipe chains** (`special-recipes.json`, `chain` field, needs `special-recipes`). 33 species + species recipes in ten chains of three or four steps, DQM style: each step's child is a parent of the next, and each child outranks both its parents, so the recipe is the only result. Chains start from the newest families (Ballpark, Car Show, Honky-Tonk, Friday Night Lights, Golden Age Studio, Mission Control, Grudge Match, Laundromat, School Days, Kitchen Drawer, Mall and Arcade, Yard Sale, Main Street) and end in older families' rank B and A monsters. A chain step only hits once both parents' own family and species unlocks are owned. The Field Guide marks chain steps (🔗 chain name, step n/m).
- **Recipe-only species** (`recipeOnly: true`). Ten monsters only a chain recipe makes: Bleacher Creature (Critters), Jukebox Haint (Folklore), Kustomizer (Garage), Tailgate Titan (Backyard), Concessionaire (Snack Aisle), Stratoswirl (Weather), Chairshot (Junk Drawer), Pop Quizzard (Soda Pop), Blue Plate (Road Trip), all rank B, and rank A Liberty Limited (Subway). Never wild, in eggs, from evolution or from the chart (`speciesAvailable`); `recipeChildAvailable` lets their recipe make them. Re-summon works once owned, as for every species. They use their family's portrait kit and keep the per-rank balance rule.
- **Grand Fusion** (`grand-fusion`, granted by the Liberty League final with `post-game`; saves that already cleared it get it from the tourney grant sync on load, so no save change). Four particular monsters (level 50+), in any order, fuse into a rank X Grand monster by one of eight recipes in `grand-recipes.json`. At most one slot may be `family:<id>`; legendaries, mythics and cup prizes may be parents; Grand monsters, event species, locked monsters and monsters in a party or on an expedition may not. A recipe can add conditions checked at fusion time, each refused with its own message: `plus` (a named parent at +N), `mutation` (a named parent mutated with a given catalyst), `holding` (a named parent wearing a gear item in either slot), `stars` (a named parent's stars, or all four together) and `event` (a seasonal event running by the game clock). The child gets floor(average stars / 2), floor(average plus) + 2, potentials from the best two parents, skills (slots of the two highest-plus parents) and traits pooled from all four (4 or 6, as the grid allows). All four are used up and their gear goes to the bag.
- **Discovery.** Grand recipes are secret until made (`recipesFound`). The Field Guide shows each recipe's hint and, once two of its four slots can be filled from the ranch, those parents' names. The Fusion tab has a Grand Fusion panel: four pickers, the recipe's condition checklist, a preview (plus and stars) and owned-parent progress for every recipe.
- **Grand monsters** (Grand Americana family, `mythic` and `grand`, off the chart): Star-Spangled Slugger (Grand Slam, Fourth of July), Turkey Bowl Titan (Turkey Bowl, Thanksgiving week), Silver Screen Sovereign (Silver Screen, Premierion +10, with the Screen Phantom legendary), Giant Leap (One Giant Leap, Perseidragon mutated with a Meteorite Shard, with the Saucerwing mythic), Mother Road Monarch (Mother Road, Kustomizer holding Fuzzy Dice), Hall of Famer (Hall of Fame Induction, a Grudge Match slot and 10 stars across the four), Barn Dance Baron (Barn Dance, Snow Day and Jukebox Haint +5, with the Great Twine legendary), Spirit of '76 (Hometown Parade, Jubileon at 3 stars). They never fuse again, never spawn, and re-summon (400,000 gold) only once made. Portraits use a shield body, a sash, eagle wings, bunting and a torch, under a stars-and-stripes ring.
- **Balance.** The same-rank check scores Grand monsters in their own group, and the X vs S check leaves them out; `runGrandVersus` pits random Grand trios against random mythic trios at level 99: no Grand monster above 70%, average between 50% and 70%. Grand monsters stay out of Marathon opponent pools and can't enter one-family cups or tourneys.

## Phase 7b polish

- **Navigation.** Tabs sit in five groups (🏡 Ranch: Ranch, Shop & Upgrades, Field Guide · 🗺️ World: Areas, Expeditions, Quests, Calendar · 🏆 Battle: Tourneys, Post-game · 🧪 Craft: Fusion, Workshop, Gear · ⚙️ More: Seasons, Help & Glossary, Save & Settings, Battle Lab). A tab appears once its system is unlocked, and a group once it has a tab. Both rows are ARIA tablists: arrow keys, Home and End move along them. Under 420 px the group row shows icons over labels so all five fit at 360 px.
- **Badges.** A red dot on a tab (and its group) when something is waiting: an egg and a free incubator slot (Ranch), a free scouting party slot or an open legendary den (Areas), an expedition back since you last looked (Expeditions), finished quests with auto-claim off (Quests), the weekly cup prize or today's scored Marathon (Post-game), or an undismissed new-system card. The reason is in the dot's tooltip and screen reader text. Selectors are pure functions in `src/ui/badges.ts` (tested in `tests/ui-selectors.test.ts`).
- **First-run guide.** Six steps in a card pinned to the bottom of the screen (never a modal, so the idle loop and every control keep working): the starter, sending a scouting party, taming, the manual first tourney gate, offline play, and where help lives. Next/Back move to the step's tab and outline the real element. Skip ends it; Save & Settings replays it. Players with a save that already cleared a tourney don't get it pushed on them.
- **New-system cards.** Each unlock gained gets one card (name and description from `unlocks.json`, plus the group and tab it lives in), oldest first, with "Take me there", "Got it" and "Dismiss all". The first time a save is seen (new game, import, or an old save) its current unlocks are the baseline and get no cards. Save & Settings lists past cards under What's new and the rest under "Systems unlocked earlier".
- **Help.** Every stat abbreviation, Lv, temperament, element, status, rank, star, ascended star, plus level, mutation badge, care stat and polish level is a dotted-underline button with a popover; system terms get a small "i" button. Popovers open on tap, click, Enter or Space, close on Escape (focus returns) or a tap elsewhere, and stay inside the viewport. Help & Glossary lists all terms with search.
- **Accessibility** (WCAG 2.1 AA as the bar). Visible focus rings, a skip link, modal dialogs that take and return focus, trap Tab and close on Escape, a polite live region for tourney, den, cup, Marathon and fusion results and for the offline check-in summary, labels on every select and input, toggle buttons with `aria-pressed`, progress bars with values. Text colors were darkened to 4.5:1 or better (active purple #9b30c0, errors #b71c1c, stars #8a6100, polish pips #b35c00, borders #8a7a50); element chips pick black or white text by luminance and carry an icon and name; locked and claimed items no longer fade text with opacity. Animations and transitions stop under `prefers-reduced-motion`. Save & Settings has text size (100/115/130%) and high contrast, kept in localStorage (no save change).
- **Confirmations.** Release, Fuse, Triple fuse, calling an expedition home early and importing a save now ask first (inline, keyboard and touch friendly). Closing the Season already did; New game still needs RESET typed.
- **Performance.** `main.tsx` is a 7 kB entry that lazy-loads the game; every tab but the Ranch is its own chunk (prefetched when idle), and React, Zod, species JSON and other content JSON are separate chunks (largest 247 kB; was one 969 kB file). The Areas countdown ticks in its own component instead of re-rendering the screen every second, and Ranch cards are memoized on the serialized monster. The idle tick no longer re-renders every second when the quest board is dated later than today (clock moved back). `npm run bench:advance` times an 8-hour catch-up: 36-92 ms on the dev machine, so `advance` was left unchanged.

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
