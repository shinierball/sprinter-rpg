# Module and macro author guide

This page lists what a world macro or a module may use from the system, and says what you may rely on. It is the whole supported surface: the list is kept in `src/hooks/public-api.mjs`, and a check in the system's tests fails when this page leaves an entry out or when a listed entry is removed. Worked examples of registering content are in [engine-extension.md](engine-extension.md) and [content-themes.md](content-themes.md).

## 1. The promise

- **What is supported.** Only the entries on this page. They are on four roots, `game.cog`, `CONFIG.COG`, `window.cog` and the content registry, plus three hooks.
- **From which release.** The promise starts with the first release that ships the list. Earlier releases carry no promise about these names.
- **How an entry leaves.** A supported entry is removed, or changes what kind of value it is (a function becoming a class, a table becoming a list), only after one published release marked it deprecated and named the entry to use instead. Section 8 lists what is deprecated.
- **File paths are not supported.** Do not import a file from `systems/sprinter-rpg/`. Files move between releases. Everything a module needs from a file is an entry below.
- **Document methods are not covered yet.** Methods on actors and items (`rollSkill` and the rest) are internal until a later release lists them.
- **Everything else is internal.** Any name on these roots that this page does not list (the sheet and window classes, data models, the catalog views, helpers that exist on more than one root) may change or go in any release without notice. A line in a guide that names an internal says so.
- **Add nothing to the system's roots.** The system builds `game.cog`, `CONFIG.COG` and `window.cog` during `init` and may replace what a module put there. Register content through the hook (section 3); keep your own values in your own module's namespace.

## 2. The roots

| Root | What is on it | When it exists |
|---|---|---|
| `game.cog` | Functions and helpers. `game.sprinterRpg` is the same object. | From the system's `init`, before `sprinter-rpg.registerContent` fires. |
| `CONFIG.COG` | Tables a module may read or extend. | From the system's `init`, before `sprinter-rpg.registerContent` fires. |
| `window.cog` | Launchers and console helpers. | At the end of the system's `init`, so a macro always finds it. |
| The content registry | The `register*` calls and readers. | The argument of `sprinter-rpg.registerContent`; also on `game.cog` and `CONFIG.COG` as `content`. |

| Entry | What it is |
|---|---|
| `game.sprinterRpg` | The same object as `game.cog`. |
| `game.cog.content` | The content registry, the same object `sprinter-rpg.registerContent` passes. |

## 3. Registering content

Register from the `sprinter-rpg.registerContent` hook. The system fires it once during `init` and passes the content registry:

```js
Hooks.on('sprinter-rpg.registerContent', (registry) => {
  registry.registerScalar({
    id: 'my-module.applause',
    label: 'Applause meter',
    needs: ['actor'],
    resolve: ({ actor }) => Number(actor?.flags?.['my-module']?.applause) || 0
  });
});
```

- **Ids are prefixed** with your module id (`my-module.applause`) so they never collide with the system's.
- **Priority.** Every call takes `{ priority }` (default 10; the system's own content is 0). A higher priority replaces an existing id. An equal or lower one is refused.
- **Refusals are visible, never fatal.** A bad definition, or one that loses on priority, returns `false` and logs a `Sprinter RPG | register... refused` warning.
- **The registry calls**, each made on the hook's argument:

| Call | What it does |
|---|---|
| `registry.getBackgroundTable(...)` | One background table by key. |
| `registry.getCatalog(...)` | The entries of a catalog kind. |
| `registry.getReference(...)` | One reference entry. |
| `registry.getRowKind(...)` | One row kind by modifier array and id. |
| `registry.getScalar(...)` | One scalar by id. |
| `registry.getSpaceTypes(...)` | Every personal space type. |
| `registry.getSpaceUpgrades(...)` | The personal space upgrades. |
| `registry.getSpecies(...)` | One species by id. |
| `registry.getSpeciesList(...)` | Every registered species. |
| `registry.hasCatalog(...)` | Whether a catalog kind has any entries. |
| `registry.listReferences(...)` | The reference entries of a kind. |
| `registry.registerAdvancementRoute(...)` | Registers a way a Skill gains Ranks. |
| `registry.registerAuthorship(...)` | Adds an authorship mark (`human`, `ai` and `edited` are the system's own). |
| `registry.registerBackgroundMatrix(...)` | Registers the background rows of a species and stage. |
| `registry.registerBackgroundTable(...)` | Registers one background table. |
| `registry.registerBackgroundTables(...)` | Registers a map of background tables. |
| `registry.registerBossTier(...)` | Registers a boss tier and its `mob.tier.<id>` tag. |
| `registry.registerCatalog(...)` | Registers the entries of a catalog kind (skills, spells, items, mobs and the rest). |
| `registry.registerCharacterSheetPdf(...)` | Registers the fillable character sheet PDF. |
| `registry.registerEnchantmentCategory(...)` | Registers an enchantment category. |
| `registry.registerGearSet(...)` | Registers a gear set: `{ id, label, size, buff?, description? }`. Pieces carry the tag `set.<id>`; a wearer with `size` pieces on holds the Buff the set names. A world's own sets (the `gearSets` setting) replace a registered set of the same id. |
| `registry.registerHeritage(...)` | Registers a heritage. |
| `registry.registerImbalanceStage(...)` | Registers an AI Imbalance stage (house rule: what a stage of the GM's dial does to loot boxes and mobs). |
| `registry.registerLootBoxTier(...)` | Registers a loot box tier. |
| `registry.registerLootGenerator(...)` | Registers a loot generator. |
| `registry.registerMagicItemBase(...)` | Registers a base item for generated magic items. |
| `registry.registerMercenaries(...)` | Registers a list of mercenaries. |
| `registry.registerMercenary(...)` | Registers one mercenary. |
| `registry.registerPack(...)` | Registers a compendium pack under a category. |
| `registry.registerPopularityChange(...)` | Registers a Popularity change. |
| `registry.registerReferences(...)` | Registers reference entries of a kind. |
| `registry.registerRowKind(...)` | Registers a row kind on a modifier array. A kind may carry `appraise(row, ctx)`, which returns the `{ bonusLevel, category }` the row is worth in an item's price. |
| `registry.registerTriggerEvent(...)` | Experimental. Registers a condition an Event Triggers row may name: `(id, { label, hint, fields, limitable, rowMatches })`. `fields` are the row fields only this event reads (the row editor shows them on its rows only); `limitable: false` hides the row's limit; `rowMatches(row, context)` may refuse a row. Your module fires the event itself. |
| `registry.registerValueFacet(...)` | Registers a value facet: `{ id, order?, appraise(item, ctx) }` returns the effects of an item the row kinds do not price (a tag, a field of your own). Both hooks receive a context `ctx` with the resolvers `skillOf(ref)` (a Skill definition or null), `conditionOf(kind, ref)` (a buff or debuff definition, `kind` `'buffs'` or `'debuffs'`), `tagDef(id)` (a tag's definition, its `price` block included) and `tableResults(ref)` (`[{ weight, data }]`: a roll table's results as item data with their weights, or null when the table does not resolve, which leaves the effect unpriced), plus `depth` (0 at the top; a resolver returns null inside a named document) and `prices` (the Item Prices numbers). An entry may carry a `note`, which the price tooltip shows after its gold. |
| `registry.registerRuleFlag(...)` | Registers a rule flag. |
| `registry.registerRuleSkill(...)` | Registers a Skill the rules read by key. |
| `registry.registerScalar(...)` | Registers a scalar (a number a row scales by). |
| `registry.registerSize(...)` | Registers a creature size. |
| `registry.registerSourceSet(...)` | Gives a source set its label, symbol and release. |
| `registry.registerSourceTheme(...)` | Gives a stamp theme that is not a content theme its badge. |
| `registry.registerSpaceType(...)` | Registers a personal space type. |
| `registry.registerSpaceUpgrade(...)` | Registers a personal space upgrade. |
| `registry.registerSpecies(...)` | Registers a species for the crawler creator. |
| `registry.registerTag(...)` | Registers a tag, with its rows and flags. An optional `price: { level \| buildPoints, on: ['item'], key?, category?, freeWithSkillTag? }` says what the tag adds to an item's automatic worth (`buildPoints` are class-builder Build Points; a block that is not usable is ignored with a warning). |
| `registry.registerTagNamespace(...)` | Registers a tag namespace. |
| `registry.registerTheme(...)` | Registers a content theme. |
| `registry.registerUsedForm(...)` | Registers a form of used gear. |
| `registry.registerVehicleKind(...)` | Registers a vehicle kind. |
| `registry.rollBackgroundTable(...)` | Rolls a background table. |

## 4. Tables you may read or extend

These are on `CONFIG.COG`. A table is a plain object (or a list, or a number) that exists for the whole session; its rows are content, so you may read any row and add your own. Where a table has a `register*` call, use it: it also registers the tag and applies the priority rule. The content registry is on `CONFIG.COG` too:

| Entry | What it is |
|---|---|
| `CONFIG.COG.content` | The content registry, the same object as `game.cog.content`. |

| Table | What it is |
|---|---|
| `CONFIG.COG.achievementTiers` | The tiers an achievement can have, with their labels. |
| `CONFIG.COG.advancementRoutes` | The ways a Skill gains Ranks. Add a route with `registry.registerAdvancementRoute(`. |
| `CONFIG.COG.areaFootprints` | How many 5 ft spaces an area covers, by region kind; item worth prices an area by it. |
| `CONFIG.COG.areaRegionBuilders` | How an area shape is turned into a scene region. |
| `CONFIG.COG.bossMaps` | The map a boss tier drops. |
| `CONFIG.COG.bossTiers` | Boss tiers (stats per level, base Health Bars). Add one with `registry.registerBossTier(`. |
| `CONFIG.COG.cameraAudiences` | Who a camera shot is shown to. |
| `CONFIG.COG.challengeDegrees` | The degrees of difficulty a challenge can have. |
| `CONFIG.COG.chaseGround` | The kinds of ground a chase crosses. |
| `CONFIG.COG.checkTypes` | The kinds of check a roll can be. |
| `CONFIG.COG.contestKinds` | The kinds of contest the Racing & Chasing Tracker runs. |
| `CONFIG.COG.cureWindows` | How long a debuff can still be cured. |
| `CONFIG.COG.damageTypeRarity` | How rare each damage type is for loot. |
| `CONFIG.COG.damageTypes` | The list of damage types. |
| `CONFIG.COG.enchantmentCategories` | Groups of enchantments for generated magic items. Add one with `registry.registerEnchantmentCategory(`. |
| `CONFIG.COG.fanBoxMilestones` | The Fan Box milestone rule: `{ list, factor }`. A module may replace either value. |
| `CONFIG.COG.gearContributions` | What each kind of gear contributes to its wearer. |
| `CONFIG.COG.gearSlotLimbs` | Which limbs each gear slot needs. |
| `CONFIG.COG.gearSlots` | The slots gear can be worn in. |
| `CONFIG.COG.heritages` | Heritage entries a character can have. Add one with `registry.registerHeritage(`. |
| `CONFIG.COG.levelAwardPresets` | The presets the level award dialog offers. |
| `CONFIG.COG.lightDefaults` | The light a light source gives when a row says nothing else. |
| `CONFIG.COG.lockStates` | The states of a lock (locked, picked, broken). |
| `CONFIG.COG.lockTiers` | Lock tiers: how a lock's Difficulty is worked out and whether it needs tools. Add one with `game.cog.obstacles.registerLockTier(`. |
| `CONFIG.COG.lootBoxFx` | The opening effects of the Loot Box Showcase. A tier that names an `fx` lists it here and ships its own CSS. |
| `CONFIG.COG.imbalanceStages` | AI Imbalance stages (house rule). Add one with `registry.registerImbalanceStage(`. |
| `CONFIG.COG.lootBoxTiers` | Loot box tiers. Add one with `registry.registerLootBoxTier(`. |
| `CONFIG.COG.lootGenerators` | Loot generators. Add one with `registry.registerLootGenerator(`. |
| `CONFIG.COG.magicItemBases` | The base items a generated magic item is built on. Add one with `registry.registerMagicItemBase(`. |
| `CONFIG.COG.mobLootByFloor` | The gold a defeated mob carries, by Floor. |
| `CONFIG.COG.moveModes` | The kinds of Move a row may name (walk, swim, fly and the rest). |
| `CONFIG.COG.obstacleCheckKinds` | What settles a check card that carries an obstacle reference (a search, an avoid, a pick, a bash, a disarm). Add one with `game.cog.obstacles.registerObstacleCheckKind(`. |
| `CONFIG.COG.obstacleChecks` | The checks the Search window offers (Detect Trap, Perception, Investigation). Add one with `game.cog.obstacles.registerObstacleCheck(`. |
| `CONFIG.COG.outcomeConfig` | How roll outcomes are shown and counted. |
| `CONFIG.COG.outcomes` | The outcomes a roll can have. |
| `CONFIG.COG.petAttitudes` | A pet's attitude toward its handler. |
| `CONFIG.COG.petCheckKinds` | The checks a pet rolls. |
| `CONFIG.COG.petGuidance` | The guidance a handler can give a pet. |
| `CONFIG.COG.petRoles` | A pet's roles. |
| `CONFIG.COG.popularityChanges` | The standard Popularity changes. A module may replace the table. |
| `CONFIG.COG.raceClassUnlockFloor` | The Floor from which a crawler can pick a race and a class. |
| `CONFIG.COG.rollPenalties` | The penalties a roll can carry. |
| `CONFIG.COG.rowKinds` | The row kinds each modifier array accepts. Add one with `registry.registerRowKind(`. |
| `CONFIG.COG.ruleFlags` | The rule flags a tag may carry. Add one with `registry.registerRuleFlag(`. |
| `CONFIG.COG.ruleSkills` | The Skills the rules read by key. Add one with `registry.registerRuleSkill(`. |
| `CONFIG.COG.valueFacets` | What prices an item. Add one with `registry.registerValueFacet(`. |
| `CONFIG.COG.scalars` | The numbers a row may scale by. Add one with `registry.registerScalar(`. |
| `CONFIG.COG.searchRows` | The rows the Search window offers beside a found obstacle. Add one with `game.cog.obstacles.registerSearchRow(`. |
| `CONFIG.COG.sexOptions` | The options the sex field offers. Add one with `game.cog.registerSexOption(`. |
| `CONFIG.COG.situationDetectors` | The detectors that pre-tick a situation in the Attack Options window. Add one with `game.cog.registerSituationDetector(`. |
| `CONFIG.COG.sizes` | Creature sizes. Add one with `registry.registerSize(`. |
| `CONFIG.COG.spaceRules` | Personal space ranks and prices. A module may replace the table. |
| `CONFIG.COG.timeUnits` | The units of time a duration can use. |
| `CONFIG.COG.tokenDefaults` | The prototype token defaults for a new actor, by actor type. A module may edit a row. |
| `CONFIG.COG.transformCues` | The cues that say a transformation starts or ends. |
| `CONFIG.COG.trapConcealment` | How well hidden a trap, hidden door or cache is, and the degree a check must reach to find it. Add one with `game.cog.obstacles.registerConcealment(`. |
| `CONFIG.COG.trapKinds` | The kinds of trap and the fields each starts with. Add one with `game.cog.obstacles.registerTrapKind(`. |
| `CONFIG.COG.usedForms` | The forms of used gear. Add one with `registry.registerUsedForm(`. |
| `CONFIG.COG.vehicleCheckKinds` | The checks a vehicle rolls. |
| `CONFIG.COG.vehicleCheckResults` | The results of a vehicle check. |
| `CONFIG.COG.vehicleKinds` | Vehicle kinds. Add one with `registry.registerVehicleKind(`. |
| `CONFIG.COG.vehicleRoles` | The roles a crew member can take on a vehicle. |
| `CONFIG.COG.vehicleUpgradeKinds` | The kinds of vehicle upgrade. |
| `CONFIG.COG.zeroHealthOutcomes` | What happens at 0% Health, by actor type: `'dying'` or `'dead'`. A module that adds an actor type adds its entry. |

**Override keys.** The system reads these only when a module sets them and never sets them itself:

| Override key | What it is |
|---|---|
| `CONFIG.COG.lootTiers` | Replaces the loot tier table when a module sets it. |
| `CONFIG.COG.floorArrivals` | Replaces what happens when the party arrives on a Floor, when a module sets it. |
| `CONFIG.COG.floorStartRuns` | Replaces what runs when a Floor starts, when a module sets it. |

## 5. Macros

A macro calls `window.cog` and `game.cog`. A macro that opens a window checks that the launcher exists and warns when it does not:

```js
if (typeof window.cog?.openCrawlerCreator === 'function') window.cog.openCrawlerCreator();
else ui.notifications?.warn('Crawler Induction Terminal is not available.');
```

**Launchers** on `window.cog`:

| Launcher | What it is |
|---|---|
| `window.cog.openAchievementManager` | Opens the Achievement Library. |
| `window.cog.openActionHUD` | Opens the Action HUD. |
| `window.cog.openBuffManager` | Opens the Buff and Debuff Library. |
| `window.cog.openHubs` | Opens the Neighborhoods & Quests window. |
| `window.cog.openMercenaryGuild` | Opens the Mercenary Guild. |
| `window.cog.openMobWorkbench` | Opens the Mob Workbench. |
| `window.cog.openPetCreator` | Opens the Pet Creator. |
| `window.cog.openClassCreator` | Opens the Class Studio. |
| `window.cog.openCombatArchive` | Opens the Combat Archive. |
| `window.cog.openCombatMetrics` | Opens Combat Metrics. |
| `window.cog.openContestTracker` | Opens the Racing & Chasing Tracker. |
| `window.cog.openCrawlerCreator` | Opens the Crawler Induction Terminal. |
| `window.cog.openGrindApp` | Opens the Grind Manager. |
| `window.cog.openHotbarHUD` | Opens the Hotbar HUD. |
| `window.cog.openItemManager` | Opens the Item Library. |
| `window.cog.openRaceCreator` | Opens the Race Studio. |
| `window.cog.openRapidBatchImport` | Opens Rapid Batch Import. |
| `window.cog.openSessionManager` | Opens the Session Manager. |
| `window.cog.openSkillManager` | Opens the Skill Library. |
| `window.cog.openSpellManager` | Opens the Spell Library. |
| `window.cog.openTagGuide` | Opens the Tag System and Content Creation guide journal. |
| `window.cog.openTagManager` | Opens the Tag Manager. |
| `window.cog.rapidBatchImport` | Runs the rapid batch import without the window. |

**The Floor clock and the crawler count** on `window.cog`:

| Function | What it is |
|---|---|
| `window.cog.decrementCrawlerCount` | Takes crawlers off the count. |
| `window.cog.decrementFloorTimer` | Counts the Floor timer down. |
| `window.cog.getCrawlerCount` | The number of crawlers left. |
| `window.cog.getCurrentFloor` | The current Floor number. |
| `window.cog.getFloorTimer` | The Floor timer. |
| `window.cog.incrementCrawlerCount` | Adds crawlers to the count. |
| `window.cog.setCrawlerCount` | Sets the number of crawlers left. |
| `window.cog.setCurrentFloor` | Sets the current Floor. |
| `window.cog.setFloorTimer` | Sets the Floor timer. |

**The viewer gauge** on `window.cog` (experimental: the shape may change before promotion):

| Function | What it is |
|---|---|
| `window.cog.getViewerGauge` | *(experimental)* `getViewerGauge()` returns `{ level, live, top }`: the needle's level (0 to 100, more viewers = further right), whether players can see it, and the GM's chosen top of the count scale. |
| `window.cog.setViewerGauge` | *(experimental)* `setViewerGauge(level, { live })` sets the level (rounded and clamped to 0-100) and, when `live` is given, whether players see the gauge. GM only: a player gets one warning and nothing is written. Returns the stored state. |

**Console helpers** on `window.cog`:

| Entry | What it is |
|---|---|
| `window.cog.migrations` | The namespace of the world migration helpers. |
| `window.cog.migrations.run` | Runs world migrations from the console: `window.cog.migrations.run({ dryRun: true })` previews them and writes nothing. |

**Helpers on `game.cog`** for macros (entries marked *(experimental)* may change signature before promotion):

| Entry | What it is |
|---|---|
| `game.cog.activation` | The namespace of buff activation. |
| `game.cog.activation.end` | Ends a buff's activation. |
| `game.cog.activation.use` | Activates a buff on an actor. |
| `game.cog.actors` | *(experimental)* The namespace for reading party roster snapshots and applying structured sheet updates. |
| `game.cog.actors.applyUpdates` | *(experimental)* `applyUpdates(actorRef, ops, { ruleBreak, interactive })` applies ordered updates (`embedCatalogItem`, `createEmbeddedItem`, `updateItem`, `adjustResources`, `awardAchievement`) to an actor (GM only). Each `applied` entry carries the `index` of its op in the list sent, so a caller can resend only the ops not applied after a Rule Break; an op that threw after a first write is listed with `partial: true` and the fields that landed. In `adjustResources`, an `hp` loss goes through the damage engine (`applyDamage` with `final: true`) and an `hp` gain through the healing engine; 0 Health is not an error. The spoken figure is final: no DR (not even Anti-Piercing armor's), no "+N damage taken" row, no Health Bar factor and no resistance, immunity or vulnerability changes it. Temp HP and general temporary bars absorb first (an element-limited or `passTag` pool takes typed damage only, so it passes a spoken, Physical loss by), and only whole Health Bars are removed (rounded down: 6 damage at 4 HP a bar costs 4, the excess is ignored; a `topSlotAdd` row's enlarged top slot still counts). The target's `hit` windows still open and are spent (a one-use auto ward is used up) while a window's DR is skipped (Question 5182). The kill side (the killer's Popularity and kill event triggers) is non-interactive: a Rule Break it would ask is skipped, as `interactive: false` does elsewhere. A spoken loss has the engine's side effects: chat cards (Health cues, Dying and death), hit windows, the Dying countdown, the undo record, combat metrics (or a `damage_taken` ledger entry out of combat), and a mob at 0 dies with no kill credit. The entry carries `hp: { before, after, requested, lost, tempLost, healed }`. `gold`, `mana` and `xp` that would go below 0 return `needsRuleBreak`; with `ruleBreak: true` 0 is stored and the entry carries `ruleBreak: true` and `stored` (path to stored value). |
| `game.cog.actors.snapshotRoster` | *(experimental)* `snapshotRoster({ sessionId, trackedOnly, includeCatalog })` returns a JSON-serializable party, combat, Floor and catalog snapshot. |
| `game.cog.awardAchievement` | *(experimental)* `awardAchievement(actorRef, data, opts)` creates an achievement trophy, applies favor/XP, and grants reward boxes on a crawler (GM only). |
| `game.cog.builder` | *(experimental)* The namespace for describing item vocabulary, validating drafts, building payloads and creating items from specs. |
| `game.cog.builder.buildPayload` | *(experimental)* `buildPayload(type, spec, opts)` normalizes an authoring spec into a Foundry document creation payload. |
| `game.cog.builder.createItem` | *(experimental)* `createItem(type, spec, { actor, actorId, actorUuid, openSheet, interactive, authorship, options })` builds and creates an item (world or embedded on an actor), stamping authorship and optionally suppressing the sheet window. |
| `game.cog.builder.describeVocabulary` | *(experimental)* `describeVocabulary(opts)` returns the live item types (including `skill`, `spell`, `achievement`), fields, row kinds, tags and catalogs. |
| `game.cog.builder.validateDraft` | *(experimental)* `validateDraft(draft, opts)` or `validateDraft(type, draft, opts)` validates an untrusted item draft against the live DataModels and catalogs. |
| `game.cog.combat` | *(experimental)* The namespace for reading active combat summaries/metrics and recording combat damage. |
| `game.cog.combat.getActiveSummary` | *(experimental)* Returns a JSON-serializable summary of the active combat encounter, or `null`. |
| `game.cog.combat.getMetrics` | *(experimental)* `getMetrics(combatId)` returns a plain copy of the combat's recorded damage and kill metrics. |
| `game.cog.combat.recordDamage` | *(experimental)* `recordDamage(params)` records one hit (GM only). With a resolvable target it also takes `actualDamage` as the final figure (as `adjustResources` does) and loses that HP through the damage engine with the attacker passed, so the engine writes the combat metrics (or, out of combat, the ledger entries) once; the answer carries `hp` (the receipt `adjustResources` gives). `applyHp: false` only logs the hit, for one whose HP is already on the sheet. With no resolvable target nothing is lost and the hit is logged for the attacker in a combat only (out of combat the answer is `logged: false`). `lethal` decides the kill only on the log-only paths; when HP is applied the engine decides and the answer carries `lethalSaid` and `killed` (Question 5181). If the HP landed and a later stage threw, the answer is `{ logged: true, partial: true, error, actualDamage, hp }` (what landed, not the figure requested), so a caller does not resend it. A call whose idempotency key is already running waits for that call instead of running again. |
| `game.cog.combatSim` | The Combat Simulator's namespace: `open`, `simulate`, `snapshot` and `pickChallenge`. Each is GM only; a player's call rejects (`snapshot` throws) with a localized sentence. See [the Combat Simulator guide](combat-simulator.md). |
| `game.cog.combatSim.open` | `open({ combat })` opens the Combat Simulator window on `combat`, else on the active Combat (`game.combat`); with no Combat the window starts from the controlled tokens. |
| `game.cog.combatSim.pickChallenge` | `pickChallenge({ partySize, band, query, kinds, actors, runs, seed, preset })` resolves to `{ counts, report }`: Table 49's mob group for `band` (`weak`, `moderate`, `strong` or `overwhelming`) drawn from the mob pool, `counts` being `{ [mob uuid]: number }`. `query` filters the pool (`creatureTypes`, `tagsAll`, `tagsAny`, `folders`, `bosses`; `floor` defaults to the current Floor) and `kinds` names mob uuids to use. Without `actors` the group is Table 49's plain count and `report` is `null`. With `actors` (the party: crawler actors or their uuids) the group is Tuned against that party until its measured band is `band` (or the closest found), `report` is that group's report as `simulate` returns it, and `partySize` defaults to the crawlers among `actors`. |
| `game.cog.combatSim.simulate` | `simulate({ combat, actors, runs, seed, preset, fresh })` resolves to a report of `runs` fights: the odds, the rounds, Table 49 beside the measured band, the Not simulated list and a sample fight. The roster is the Combat's combatants (when `combat` is given) then `actors`; it needs a crawler and a mob. Unset `runs`, `seed` and `preset` take the defaults, and the same seed replays the same fights. |
| `game.cog.combatSim.snapshot` | `snapshot(actor, { fresh, floor, id, side, alliesCount })` returns the plain data the simulator reads for one actor; `fresh` starts it at full Health and Mana. Nothing is written. |
| `game.cog.containers` | The namespace of containers: gear or loot with a `container.<kind>` tag (chest, backpack, sack, box) that holds other items of the same actor. A held item names its container in `system.containedIn`. |
| `game.cog.containers.contentsOf` | `contentsOf(container, { deep })` returns the items a container holds directly, or at any depth with `deep: true`. |
| `game.cog.containers.isContainer` | `isContainer(item)` is true for a gear or loot item carrying a `container.<kind>` tag. |
| `game.cog.containers.moveInto` | `moveInto(item, container)` puts an item inside a container of the same actor (gear is unequipped first) and resolves true; it warns and resolves false for a non-container, another actor's container, a cycle, or a GM-only item for a non-GM. |
| `game.cog.containers.takeOut` | `takeOut(item)` takes a held item out into the loose inventory and resolves true; false when it was not held. |
| `game.cog.obstacles` | The namespace for adding traps, locks and searches: the registries behind the obstacles a GM puts on the map. |
| `game.cog.obstacles.bash` | `bash(actor, wallUuid)` rolls the actor's Strength Stat Check to bash a locked door open. Asks the reach Rule Break confirm when the actor's token is far. |
| `game.cog.obstacles.pickLock` | `pickLock(actor, wallUuid)` rolls the actor's Lockpicking against a locked door. Asks the reach Rule Break confirm when the actor's token is far. |
| `game.cog.obstacles.registerConcealment` | `registerConcealment({ id, label, needed, obviousBonus, default })` adds a concealment; `needed` is the lowest roll outcome that finds it. Refuses a bad id or a missing label. |
| `game.cog.obstacles.registerLockTier` | `registerLockTier({ id, label, mode, dcShift, bashShift, toolsWaived })` adds a lock tier. |
| `game.cog.obstacles.registerObstacleCheck` | `registerObstacleCheck({ id, label, query, finds, minutes })` adds a check the Search window offers; `query` is a tag query that finds the skill. |
| `game.cog.obstacles.registerObstacleCheckKind` | `registerObstacleCheckKind({ id, settle, queueKey, buttons })` adds a kind of obstacle check. `settle(message, { record, ref, prior, outcome })` runs on the active GM's client for a card that carries the reference. |
| `game.cog.obstacles.registerSearchRow` | `registerSearchRow({ id, label, appliesTo, run })` adds a row the Search window offers beside a found obstacle. |
| `game.cog.obstacles.registerTrapKind` | `registerTrapKind({ id, label, starter })` adds a kind of trap. |
| `game.cog.obstacles.search` | `search(actor, { checkId, scope, moving, tokenUuid })` rolls a search for the actor's token: `checkId` is `detect-trap`, `perception` or `investigation`, `scope` `spot` or `area`. The card names nothing hidden; the GM's client works out what it finds. |
| `game.cog.obstacles.springTrap` | `springTrap(behaviorUuid, tokenUuids)` springs a placed trap on those tokens (GM only): the GM gets the Sprung card with Ask, Land and Ignore. |
| `game.cog.situations` | The namespace of the attack situations the GM sets (cover, high ground, Unseen, a light band, weather). A mark is stored on a token or a scene and pre-ticks the matching line on every attack that reads it. Only the GM may write; a player's call warns and changes nothing. |
| `game.cog.situations.set` | `set(tokenOrScene, { kind, tag, band, until })` adds or replaces a mark. `kind` is `'tag'` (a `situation.*` tag; default), `'unseen'` or `'light'` (`band` is `'bright'`, `'dim'` or `'dark'`). `until` is `'moved'` (token marks, the default), `'round'`, `'combat'` or `'cleared'` (scene marks and Unseen default to it). Takes a TokenDocument, Token, Scene or UUID; resolves to whether it was written. |
| `game.cog.situations.clear` | `clear(tokenOrScene, { kind, tag })` removes one mark. |
| `game.cog.situations.clearAll` | `clearAll(tokenOrScene)` removes every mark. |
| `game.cog.situations.inForce` | `inForce(tokenOrScene)` lists the marks still in force. |
| `game.cog.situations.open` | `open({ scene, tokens })` opens the GM's Attack Situations window for a scene (default: the viewed one) and TokenDocuments (default: the controlled tokens); GM only, a player's call warns and opens nothing. |
| `game.cog.createAndEditItem` | Creates an item and opens its sheet. |
| `game.cog.damagePartOf` | Builds the damage part a row adds, for a row kind that adds damage. |
| `game.cog.exportCrawlerToPdf` | Fills the character sheet PDF for a crawler and returns the bytes. |
| `game.cog.generators` | *(experimental)* The namespace of mob generators (a mob tagged `mob.generator`). |
| `game.cog.generators.aliveOf` | *(experimental)* `aliveOf(scene, { key })` returns the tokens on the scene carrying that spawn key whose actor is not Dead (the count a generator's `maxAlive` cap reads). |
| `game.cog.generators.emit` | *(experimental)* `emit(event)` runs an event against every armed generator on `event.scene`: `{ kind, scene, round?, combatId?, victim?: { uuid, tags, spawnOf?, at? }, regionKey?, worldTime?, by? }`. Each generator's trigger rows (a core kind: `round`, `kill`, `manual`; or one a module registered) answer with a count; it then spawns what its caps allow or, in `ask` mode, posts a GM card with Spawn / Skip. GM only. Resolves `[{ generator, count, mode: 'spawned'\|'asked'\|'shutdown', tokenIds, over }]`. |
| `game.cog.generators.fire` | *(experimental)* `fire(tokenOrUuid, { count })` is the mob sheet's "Spawn now": spawns `count` mobs at once (without it, the sum of the generator's `manual` rows, else 1), never asks, and does not check that the generator is armed. A count past its caps asks the Rule Break first. GM only. Resolves like `spawn`, or null when the token is not a generator. |
| `game.cog.generators.list` | *(experimental)* `list(scene)` returns `[{ token, key, armed, dead, alive, spawned, caps }]` for every generator token on the scene; `dead` is true when its actor carries a Dead debuff. |
| `game.cog.generators.spawn` | *(experimental)* `spawn(source, { count = 1, scene, at, reason = '', ruleBreak = false, tags = [], quiet = false })` spawns mobs from a generator token (a TokenDocument or its uuid; its produce, zone and caps) or from an inline source `{ produce: { mode: 'actor'\|'table', uuid?, tableUuid?, zone? }, side?, caps?: { maxAlive?, budget? }, key? }` (then `scene` and `at` or `produce.zone` place it; `caps.budget` limits that call alone). GM only: a player's call is refused. Mobs a cap refuses are not spawned and come back as `over` (the GM card carries a Rule Break button); `reason: 'manual'` asks the Rule Break first and spawns past the cap when confirmed; `ruleBreak: true` skips the question. `tags` are added to each token's own tags in the same create call; `quiet` posts no card (the card is otherwise whispered to the GMs). Resolves `{ tokenIds, over, ruleBreak, missing }` (`missing`: mobs whose actor could not be found, so not spawned), or null when the source is not a generator or the call was refused. |
| `game.cog.getCurrentFloor` | The current Floor number. |
| `game.cog.openItemBuilder` | Opens the advanced item builder on `kind`; with no `kind` it opens Create New Item, whose kinds each reach the builder by their Advanced switch. |
| `game.cog.openItemSetup` | `openItemSetup({ kind, actor, seed, createOptions, onCreated })` opens the Workbench for a kind that has one (a new weapon, with no setup window), else that kind's setup page, and returns the window it opened. Any other option is dropped. `openItemBuilder` and `openWeaponBuilder` take the same five options; given a `kind` they open the advanced builder, whose Workbench / Advanced switch reaches the Workbench. |
| `game.cog.openMobCreator` | Opens the Mob Creator. |
| `game.cog.openWeaponBuilder` | Opens the advanced item builder on the weapon kind. |
| `game.cog.saveCrawlerPdf` | Fills the character sheet PDF for a crawler and downloads it. |
| `game.cog.session` | *(experimental)* The namespace for reading and recording session ledger state. |
| `game.cog.session.create` | *(experimental)* `create(opts)` starts a new active session and sets it active (GM only). |
| `game.cog.session.getActive` | *(experimental)* `getActive({ createIfMissing })` returns a summary of the active session, or `null`. |
| `game.cog.session.getRoster` | *(experimental)* `getRoster(sessionId)` returns summaries of the tracked crawlers in the session. |
| `game.cog.session.getSummary` | *(experimental)* `getSummary(sessionId)` returns the session summary, crawler accumulators and recent ledger entries. |
| `game.cog.session.list` | *(experimental)* Returns summaries of all recorded sessions. |
| `game.cog.session.recordEvents` | *(experimental)* `recordEvents(events, sessionId)` records a batch of session ledger events (GM only). |
| `game.cog.setCurrentFloor` | Sets the current Floor. |
| `game.cog.unpauseGame` | Unpauses the game. |

### Being tested

A change that is merged but waiting for a live check sits behind a world setting named "Being tested (…)" (listed in Configure Settings only on a development tree; a packaged release exposes it from the console only). Until a GM turns it on, the calls it covers do nothing. The registries accept entries either way. A setting is deleted once its feature passes its live check. None is waiting in 8.8.0.

Two examples:

```js
// Download a crawler's character sheet as a PDF.
const actor = game.actors.find((a) => a.type === 'crawler');
await game.cog.saveCrawlerPdf(actor);

// Open the Mob Creator.
game.cog.openMobCreator();
```

## 6. Tags and rule flags

`game.cog.tags` is the tag index, and the rule-flag and tag-behaviour helpers sit beside it on `game.cog`:

| Entry | What it is |
|---|---|
| `game.cog.tags` | The tag index. `game.cog.tags.find('element.fire')` lists the items that carry a tag. |
| `game.cog.itemGoldValue` | What an item is worth in gold: the price set by hand, else the one worked out from its effects. |
| `game.cog.hasRuleFlag` | Whether an actor, an item or a list of tags carries a rule flag. |
| `game.cog.registerRuleFlag` | Registers a rule flag (the registry's call of the same name does the same). |
| `game.cog.registerSituationDetector` | Teaches the Attack Options window to pre-tick a situation tag: `(tag, detect, { priority })`. |
| `game.cog.registerSexOption` | Adds an option to the sex field. |
| `game.cog.registerStepHandler` | Registers a handler for a Floor simulator step. |
| `game.cog.registerWorkbenchPart` | Registers a part for a Workbench's bin: what it writes into the draft (`add`) and how the bench recognises it again (`find`). See the Workbench below. |
| `game.cog.registerWorkbenchShape` | Registers how the Workbench draws a kind of weapon: the weapon type tags it covers and a pure `draw(options)`. See the Workbench below. |
| `game.cog.registerRuleSkill` | Registers a Skill the rules read by key. |
| `game.cog.ruleSkillRank` | An actor's Rank in a rule Skill. |
| `game.cog.getTagBehaviour` | The behaviour (rows and flags) a tag carries. |
| `game.cog.listBehaviourTags` | Every tag that carries a behaviour. |
| `game.cog.tagBehaviourErrors` | The problems in a tag behaviour definition, as a list of lines. |
| `game.cog.RULE_FLAGS` | The core rule flag ids. |

Engine code asks `game.cog.hasRuleFlag(subject, flag)`; it never matches a `rule.*` tag id, so renaming or replacing the tag keeps the rule.

### The Workbench: parts and shapes

The Workbench is a window that draws a new item or mob and reads it back in sentences. These create types have one: `weapon`, `gear`, `spell`, `skill`, `attack`, `buff`, `debuff`, the twelve loot create types (under `createTypes` below), `achievement`, `deity`, `patron`, `space_upgrade`, and `Actor:mob` (the mob Workbench, an Actor draft). Parts and shapes take any of them. The two registrations are declared, and **everything on this page is a promise**: a key, a blank, a mark or an offer listed here stays, and a change to one is deprecated first.

A **part** is one thing the bin offers. It writes ordinary item data and recognises it again; the Workbench stores nothing of its own.

```js
game.cog.registerWorkbenchPart({
  id: 'my-module.frost-rune',        // stable id; give it your module's own prefix
  group: 'elements',                 // elements | shape | sockets | onHit | conditions | fields
  createTypes: ['weapon'],           // the drafts that offer it
  labelKey: 'MYMODULE.Part.FrostRune', // lang key
  slot: 'strike',                    // where it lands: strike | grip | socket | tip | tag | ring
  mark: { kind: 'shard', colour: 'ice' },
  blanks: ['dice'],                  // a box beside its sentence, from the blank vocabulary below
  add(system, ctx) { return { 'system.damageModifiers': [/* the rows, with the new one */] }; },  // an update for the draft
  find(system) { return [{ path: 'system.damageModifiers.0' }]; }                                   // the places it recognises
});
```

A key outside the list below is refused with an error that names the keys, so a typo is not silently ignored.

#### Part keys

| Key | Meaning |
|---|---|
| `id` | Required. Stable text id. Ids are listed once: a registered part replaces a part of the same id that a built-in family makes (so a module can override `bonus-damage.fire`), and registering an id again replaces it. Prefix your own with your module's id. |
| `group` | Required. Where the bin lists it: `elements`, `shape`, `sockets`, `onHit`, `conditions`, `fields`, `defense`, `stats`, `attacks`, `billing`, `body`, `abilities`, `rolls`, `perRound`, `timing`, `stacking`, `uses`, `rewards`, `springs`, `struck`, `ranks`, `support`, `gifts`, `offering`, `access`, `facilities` or `comforts`. Any other value is refused. |
| `createTypes` | Required. The drafts that offer it, a list such as `['weapon']`. The twelve loot create types are also values, `loot` (the consumable) and `loot-potion`, `loot-scroll`, `loot-wand`, `loot-scratch-ticket`, `loot-box`, `loot-trap`, `loot-blueprint`, `loot-recipe-book`, `loot-treasure`, `loot-crafting` and `loot-quest`; each builds a `loot` item with that `lootType` (as `weapon` builds gear). |
| `slot` | Required. Where on the drawing its mark lands: `strike`, `grip`, `socket`, `tip`, `tag` or `ring`. Any other value is refused. |
| `labelKey` | Required. Lang key of the button and the sentence's chip. |
| `labelData` | The values the label's text uses (`{ type }`, `{ name }`). |
| `hintKey` | Lang key of the button's tooltip; it takes the same `labelData`. |
| `mark` | How the part is drawn (see Marks). A part with no `mark` draws nothing. |
| `nameWordKey`, `nameWordText` | The adjective the suggested name takes ("Flaming"): a lang key, or text that is already a name. |
| `sentenceText(row, text)` | Pure. The words of the sentence a row the part wrote is shown by, in place of the describer's line (a guard reads as a guard, not as a penalty): `row` is the stored row, `text(key, data)` the localiser. The badge, blanks and the x stay. |
| `takesConditions` | `true` when a condition chip may be put on the row the part wrote. |
| `add(system, ctx)` | Required, pure. Returns the update that adds the part to the draft's `system`, as `{ 'system.path': value }`. `ctx` is `{ createType, damageTypes, debuffs }`: the draft's create type, the damage types in force, and the world's debuffs as `{ value, label }` (a create type's own glue may add more lists). A part is never refused: a second one adds a second row. |
| `find(system)` | Required, pure. Returns the places in the draft the part recognises, `[{ path }]` with a `system.` path (see Found places). It must recognise what `add` wrote, and the same data written by hand or arriving with a copied weapon. |
| `remove(system, path)` | Returns the update that undoes what `add` wrote, for a part whose data is not a row of its own; `path` is the place it was found at. A part found at a row path is removed by deleting the row. |
| `addNote(system, ctx)` | Returns a lang key (or `{ key, data }` when the sentence has values to fill) the status line shows when adding makes no sense on this weapon (a second Amazing Success), or an empty string. The part is added all the same. |
| `blanks` | A list of blank keys (see Blanks) shown under the part's chip, each a field of the place the part was found at. |
| `lineBlanks` | A list of `{ line, key, field? }`: the part gives the sentence at the path `line` (a line that is not a row, such as the weapon's damage) a blank, whether or not the part is on the weapon. `field` is the field the blank edits when it is not `<line>.<key>`. |
| `blankValue(system, place, key)` | Returns the value of a blank the part stores its own way (an on-hit debuff's moment is which list it sits in), or `undefined` for a key it does not own; the blank is then the field. `place` is the path the part was found at, or the `line` of a line blank. |
| `setBlank(system, place, key, value, ctx)` | Returns the update that writes a blank the part stores its own way, or `undefined` for a key it does not own. It may return `{ update, note }` instead (the update that is written, and a note the status line shows: a lang key, or `{ key, data }` as `addNote` may give); a plain update has no note. `ctx` is the same as `add`'s. `value` is already converted as the blank's input kind says. |
| `conditionTag` | A condition chip: a stored tag id. The part writes nothing itself; the window puts this tag on a row's condition, in the list the either / and / except rule picks. |
| `offers` | What dropping the part on another part's zone gives it (see Offers). |
| `dropZone`, `drop(system, dropped, linePath)` | Together or not at all. `dropZone` is a path prefix: every sentence whose line starts with it takes a part dropped on it. `drop` is given the draft's `system`, the dropped part, the path of the sentence it was dropped on and the window's catalogs (`ctx`, as `add` takes it), and returns `{ update, key, data }` (an update for the draft, and a lang key and values for the status line) or `null`, which leaves the part to be added as anywhere else. A module part may be a zone for the parts' offers. |

#### Blanks

A blank is a small box beside a sentence or a chip. It is read and written at a place (the path the part was found at, or the line a line blank sits on) and a key. By default it is the field `<place>.<key>`, or the place itself when it already ends in the key. A key outside this list is refused when the part is registered.

| Key | Input | Label | Choices |
|---|---|---|---|
| `dice` | text | Dice | none |
| `value` | number | Bonus | none |
| `radius` | whole number | Size (ft) | none |
| `lineLength` | whole number | Length (ft) | none |
| `damageType` | select | Type | `damageTypes`: the damage types in force, the first being the Skill's own |
| `moment` | select | When | `moments`: any hit, a failed Evade, a Critical Hit |
| `targetFilter` | select | Affects | `targetFilter`: allies, enemies, both |
| `hands` | select | Hands | `wield`: the weapon's hand options |
| `amount` | whole number | Amount | none |
| `stat` | select | Stat | `stats`: the five Stats |
| `statForm` | select | Adds its | `statForms` |
| `skill` | pick | Skill | `skills`: the catalog's and the world's Skills |
| `buff` | pick | Buff | `buffs` |
| `debuff` | pick | Debuff | `debuffs` |
| `cureTarget` | pick | Cures | `cureTargets` |
| `deity` | pick | Deity | `deities` |
| `ward` | select | Ward | `wards` |
| `usedForm` | select | Becomes | `usedForms` |
| `formula` | text | Formula | none |
| `quantity` | whole number | Quantity | none |
| `weight` | whole number | Weight | none |
| `outcomeTarget` | select | On | `outcomeTargets` |
| `lightGate` | select | Light | `lightGates` |
| `escapeDifficulty` | select | Escape | `escapeDifficulties` |
| `failDegree` | select | Degree | `failDegrees` |
| `boxTier` | select | Tier | `lootBoxTiers` |
| `boxKind` | select | Box | `lootBoxKinds` |
| `whenEmpty` | select | When empty | `boxWhenEmpty` |
| `giftZone` | select | Zone | `giftZones`: Signature, then the worship tiers |
| `words` | text | Words | none |
| `tableType` | select | Table | `tableTypes`: the crafting tables' types |
| `rank` | whole number | Rank | none |
| `rangeFeet` | whole number | Range (ft) | none |
| `rounds` | whole number | Rounds | none |
| `unit` | select | Unit | `cooldownUnits` |
| `buffTarget` | select | Gives it to | `buffTargets` |
| `bossTier` | select | Boss tier | `bossTiers` |

The input kind `pick` is a choice of one Skill, buff, debuff or deity from a searchable list. Its blanks are `skill`, `buff`, `debuff`, `cureTarget` and `deity`.

A text blank stores the text trimmed. A number blank stores a number (an empty box stores zero); a whole-number blank also drops a typed decimal.

#### Marks

`mark` is `{ kind, colour }` with the optional keys below. A mark drawn with a kind or colour outside these lists is refused.

| Key | Meaning |
|---|---|
| `kind` | The drawing, from the list under Mark drawings. |
| `colour` | The theme colour token, from the list under Mark colours. |
| `offset` | `[dx, dy]`: moves every copy of the mark (two marks at the tip sit one above the other). |
| `along` | `'drip'`: a `strike` part runs along the lower edge instead of the edge. |
| `spacing` | The distance between copies along an edge. |
| `each` | `true` on a `strike` mark: one copy per instance instead of a whole line; the n-th instance on a line stands at the n-th point of it, and one past the line's end stands on the last point, moved so it shares none. |
| `lane` | A whole number on an `each` mark with `along: 'drip'`: the shape's drip lane the mark stands in (a shape that lists `lanes`, such as the shrine's steps or the room's floor rows, gives ready-made points; each lane counts its instances on its own; the first lane when none is named). |

#### Mark drawings

`flame`, `shard`, `drip`, `bolt`, `bubble`, `impact`, `ring`, `rays`, `wisp`, `spike`, `eye`, `slash`, `wave`, `ember`, `motes`, `gem`, `fan`, `blast`, `bar`, `burst`, `tag`, `tagNone`, `medal`, `medalCracked`, `arrowUp`, `arrowDown`, `heart`, `sparkle`, `bulb`, `moon`, `key`, `tally`, `ward`, `wardFull`, `bullseye`, `feather`, `rivets`, `gift`, `coin`, `bell`, `hourglass`, `pips`, `balloon`, `sign`, `stitch`, `lens`, `mirror`, `swirl`, `button`, `sticker`, `crate`, `bed`, `bunk`, `dumbbell`, `anvil`, `easel`, `till`, `door`, `poster`, `star`, `dots`, `shield`, `crown`. `motes` is the shared drawing for a type the system does not ship, `tagNone` is a tag struck through, and `crown` marks a boss.

#### Mark colours

`acid`, `bludgeoning`, `electric`, `fire`, `force`, `holy`, `ice`, `jewel`, `necrotic`, `piercing`, `poison`, `psychic`, `slashing`, `sonic`, `brimstone`, `gold`, `neutral`, `heal`, `mana`, `signal`. Each is a theme colour.

#### Found places

`find` returns places `{ path }`. A place may also carry the keys below: `markKind` and `colour` draw that instance's mark another way than the part's own (a condition tag struck through, in the colour of its row), and `blanks` and `nameWordKey` change what that place's sentence and the suggested name say. One stored array element (a path ending in a whole number, inside an array) is found by one part: the part earlier in the create type's group order keeps it.

| Key | Meaning |
|---|---|
| `path` | A `system.` path: where the part was found. The part is listed under the sentence whose line is at this path or encloses it. |
| `markKind` | A drawing from Mark drawings, for this place only. |
| `colour` | A colour from Mark colours, for this place only. |
| `blanks` | A list of blank keys that replaces the part's `blanks` for this place. |
| `nameWordKey` | A lang key for the suggested name's word that this place gives, read before the create type's word for the part and the part's own. |

#### Offers

`offers` is what a part gives to a zone another part declares (`dropZone` and `drop`). The core aura reads all three.

| Key | Meaning |
|---|---|
| `damageType` | A damage type name: the zone gets damage of that type (an element on the aura). |
| `debuff` | `{ id, name }`: a debuff the zone inflicts (an on-hit debuff on the aura). |
| `attackBonus` | A number: an attack bonus the zone gives (the accuracy gem on the aura, which gives it to allies inside). |
| `resistance` | A ward the zone gets (a ward dropped on an aura). |

A **shape** is how one kind of weapon is drawn.

```js
game.cog.registerWorkbenchShape({
  id: 'spear',
  tags: ['weapon.my_spear'],          // the type tags it draws; the first registered shape that meets the draft's tags wins. May be [] when `matches` is given
  createTypes: ['weapon'],            // optional, the drafts it draws (the weapon by default)
  matches: (system) => false,         // optional, picks this shape by a field of the draft when no shape's tags met; must be false for some draft of its type
  labelKey: 'MYMODULE.Shape.Spear',   // optional, its name in a list of drawings (the id when none)
  draw(options) {                    // options: { twoHanded, reach, heavy }
    return { body: [/* primitives */], strike: 'M0,0 L10,0Z', over: [], edge: [[0, 0]], drip: [[0, 0]], socket: [0, 0], grip: { x: 0, y: 0, w: 0, h: 0 }, tip: [0, 0] };
  }
});
```

`draw` is pure geometry in a fixed 640 by 388 box (the y axis starts at -34; the weapon's axis is at y 160). `body` and `over` are lists of primitives `{ el: 'rect' | 'circle' | 'line' | 'path', cls, ...attributes }`, never HTML. `strikeCls` (optional) names the class the striking part is drawn with. A weapon no shape draws is drawn as a plain staff. Order: among the shapes for the draft's type, the first whose `tags` meet the draft's, then the first whose `matches(system)` is true, then the shape a custom tag of the draft names (below), then the type's own fallback drawing.

A shape's `id` is permanent. A GM can define a weapon type on the Workbench and pick which drawing it is drawn like: that is saved on the custom tag's definition (the `customTags` world setting) as the optional key `workbenchShape`, the id of a registered shape. A definition that names a shape no module registers, or one registered for other drafts, is drawn by the kind's own drawing (a plain staff for a weapon), so removing a shape never breaks a world; renaming one leaves the types that named it drawn plain, so a shape id is not renamed without a migration.

## 7. Hooks

| Hook | Fired | Arguments |
|---|---|---|
| `'sprinter-rpg.registerContent'` | Once, during the system's `init`. | The content registry. |
| `'sprinter-rpg.combatCleanUp'` | At the end of a combat round's Clean Up step, after every registered clean-up step. | `(combat, { round })` |
| `'sprinter-rpg.sourceryImporterSources'` | Each time the Sourcery importer window opens, before it plans an import. A module lends text to the import by calling `register({ id, label, books, blockFor(entryId, kind), prepare? })`: `id` up to 32 characters, `books` the book ids it stands for when no PDF was chosen, `blockFor` returns the entry's text block (`{ name, quote, body, fields, items }`) or null, and `prepare` may be async (a source whose `prepare` throws is left out of that read). A source's text wins one key at a time over the PDF's. With a source registered the window offers "Read without PDFs". A re-import keeps a document's picture where the import itself gives only a default picture, and keeps every flag outside the `sprinter-rpg` scope. | `(register)` |

## 8. Deprecated

Nothing is deprecated.
