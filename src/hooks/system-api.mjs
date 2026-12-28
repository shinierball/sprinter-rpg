/**
 * Builders for game.cog and CONFIG.COG, and environment accessors.
 */
import { syncDeityTags } from './deity-tags.mjs';
import { COGActor } from '../documents/actor.mjs';
import {
  getCurrentFloor,
  setCurrentFloor,
  getFloorTimer,
  setFloorTimer,
  decrementFloorTimer,
  advanceDungeonTime,
  getCrawlerCount,
  setCrawlerCount,
  decrementCrawlerCount,
  incrementCrawlerCount
} from '../documents/actor/actor-environment.mjs';
import { COGItem } from '../documents/item.mjs';
import { COGCombat } from '../documents/combat.mjs';
import { COGCrawlerSheet } from '../sheets/crawler-sheet.mjs';
import { COGPetSheet } from '../sheets/pet-sheet.mjs';
import { COGMercenarySheet } from '../sheets/mercenary-sheet.mjs';
import { COGVehicleSheet } from '../sheets/vehicle-sheet.mjs';
import { COGPersonalSpaceSheet } from '../sheets/personal-space-sheet.mjs';
import { COGItemSheet } from '../sheets/item-sheet.mjs';
import { COGStashApp } from '../apps/stash-app.mjs';
import { DEFAULT_CAMERA_AUDIENCES } from '../utils/roll/cameras.mjs';
import { promptAttackOptions } from '../apps/attack-options-dialog.mjs';
import { COGMercenaryGuildApp } from '../apps/mercenary-guild.mjs';
import { COGSkillManager } from '../apps/skill-manager.mjs';
import { COGSpellManager } from '../apps/spell-manager.mjs';
import { COGItemManager } from '../apps/item-manager.mjs';
import { COGBuffDebuffManager } from '../apps/buff-manager.mjs';
import { COGCombatTracker } from '../apps/combat-tracker.mjs';
import { combatSimApi } from './combat-sim-api.mjs';
import { generatorsApi } from './generators-api.mjs';
import { COGCombatMetrics } from '../documents/combat-metrics.mjs';
import { COGDamage } from '../documents/actor/damage-pipeline.mjs';
import { COGCombatArchiveApp } from '../apps/combat-archive.mjs';
import { COGSessionEngine } from '../documents/session/session-engine.mjs';
import { COGSessionManagerApp } from '../apps/session-manager/manager-app.mjs';
import { COG_ROLL_OUTCOMES, COG_OUTCOME_CONFIG } from '../documents/session/roll-outcomes.mjs';
import { COGRapidBatchImportApp } from '../apps/rapid-batch-import.mjs';
import { COGRapidTextParser } from '../apps/rapid-text-parser.mjs';
import { openApplications } from '../compat.mjs';
import { onCatalogChange } from './granted-skill-refresh.mjs';
import { refreshOpenActorSheets } from '../utils/ui/related-sheets.mjs';
import { COGCrawlerCreatorApp } from '../apps/crawler-creator.mjs';
import { COGClassCreatorApp } from '../apps/class-creator.mjs';
import { COGRaceCreatorApp } from '../apps/race-creator.mjs';
import { COGMobCreatorV2App } from '../apps/mob-creator-v2/app.mjs';
import { COGItemBuilderApp } from '../apps/item-builder/item-builder-app.mjs';
import { COGBasePointBuilderApp } from '../apps/base-point-builder.mjs';
import { COGAchievementManagerApp } from '../apps/achievement-manager.mjs';
import { COGFloorClockHUD } from '../apps/floor-clock-hud.mjs';
import { COGCrawlerClockHUD } from '../apps/crawler-clock-hud.mjs';
import { COGEffectsPanel } from '../apps/effects-panel.mjs';
import { COG_ACHIEVEMENT_TIERS } from '../data/rules/achievement-tiers.mjs';
import { TagIndex, tagIndex } from '../utils/tag/tag-index.mjs';
import { COGTagManager } from '../apps/tag-manager.mjs';
import { COG_DAMAGE_TYPES, COG_DAMAGE_TYPE_RARITY } from '../data/damage-types.mjs';
import { COG_STANDARD_ARRAY } from '../data/rules/crawler-creation-rules.mjs';
import { CREATURE_SIZES, getSizeInfo } from '../data/sizes.mjs';
import { HERITAGES } from '../data/rules/heritages.mjs';
import { GEAR_SETS } from '../data/rules/gear-sets.mjs';
import { POPULARITY_CHANGES, FAN_BOX_MILESTONE_RULE } from '../data/rules/popularity-changes.mjs';
import { USED_FORMS } from '../data/rules/used-forms.mjs';
import { LOOT_GENERATORS } from '../data/rules/loot-generators.mjs';
import { MAGIC_ITEM_BASES } from '../data/rules/magic-item-bases.mjs';
import { ENCHANTMENT_CATEGORIES } from '../data/rules/crafting-rules.mjs';
import { COG_MACROS } from '../data/macros.mjs';
import { TOKEN_DEFAULTS } from '../data/token-defaults.mjs';
import { BOSS_TIERS } from '../data/mob-creation-rules.mjs';
import { LOOT_BOX_TIERS } from '../data/loot-box-tiers.mjs';
import { IMBALANCE_STAGES } from '../utils/imbalance/stages.mjs';
import { MOB_LOOT_BY_FLOOR } from '../utils/loot/fight-loot.mjs';
import { BOSS_MAPS } from '../data/rules/boss-maps.mjs';
import { LOOT_BOX_FX } from '../utils/loot/loot-box-timeline.mjs';
import { getBackgroundTable, rollBackgroundTable, ensureBackgroundTables } from '../data/rules/background-table-rules.mjs';
import { TAG_SYSTEM_JOURNAL_DATA, ensureTagSystemJournal, openTagSystemJournal } from '../data/journal-tag-system.mjs';
import {
  SkillDataModel,
  AttackDataModel,
  SpellDataModel,
  GearDataModel,
  BuffDataModel,
  DebuffDataModel,
  LootDataModel,
  AchievementDataModel,
  RaceDataModel,
  ClassDataModel,
  DeityDataModel,
  SponsorDataModel,
  BaseActorDataModel,
  CrawlerDataModel,
  PetDataModel,
  MercenaryDataModel,
  MountVehicleDataModel,
  PersonalSpaceDataModel,
  NPCDataModel,
  MobDataModel
} from '../models/index.mjs';
import { getSpaceUpgrade } from '../data/rules/personal-space-rules.mjs';
import { DEFAULT_SPACE_RULES, spaceTypeForRank } from '../data/rules/space-rank-rules.mjs';
import { contentRegistry } from '../content/registry.mjs';
import { SCALARS } from '../utils/roll/scalars.mjs';
import { TIME_UNITS } from '../utils/time/timing.mjs';
import { TRANSFORM_CUES, CURE_WINDOWS } from '../utils/character/transform-rules.mjs';
import { GEAR_SLOT_LIMBS } from '../utils/gear/gear-slot-limbs.mjs';
import { GEAR_SLOTS } from '../utils/gear/gear-slots.mjs';
import { SEX_OPTIONS } from '../utils/tag/sex.mjs';
import { VEHICLE_ROLES } from '../data/rules/vehicle-crew-rules.mjs';
import { CONTEST_KINDS, CHASE_GROUND, CHALLENGE_DEGREES } from '../data/rules/contest-rules.mjs';
import { PET_ATTITUDES, PET_CHECK_KINDS, PET_GUIDANCE, PET_ROLES } from '../data/rules/pet-rules.mjs';
import {
  TRAP_KINDS, TRAP_CONCEALMENT, LOCK_TIERS, LOCK_STATES, OBSTACLE_CHECKS, OBSTACLE_CHECK_KINDS,
  registerTrapKind, registerConcealment, registerLockTier, registerObstacleCheck, registerObstacleCheckKind
} from '../data/rules/obstacle-rules.mjs';
import { SEARCH_ROWS, registerSearchRow } from '../utils/obstacle/search-rows.mjs';
import { searchFromApi } from '../documents/obstacle/obstacle-detect.mjs';
import { pickLockFromApi, bashFromApi } from '../documents/obstacle/door-locks.mjs';
import { VEHICLE_KINDS, VEHICLE_CHECK_RESULTS, VEHICLE_CHECK_KINDS, VEHICLE_UPGRADE_KINDS, ROLL_PENALTIES } from '../data/rules/vehicle-rules.mjs';
import { CHECK_TYPES } from '../data/rules/check-types.mjs';
import { AREA_REGION_BUILDERS } from '../utils/area/region-shapes.mjs';
import { AREA_FOOTPRINTS } from '../utils/area/area-geometry.mjs';
import { ROW_KINDS, damagePartOf } from '../utils/row-kinds.mjs';
import { VALUE_FACETS } from '../utils/value/value-facets.mjs';
import { itemGoldValue } from '../documents/item/item-value.mjs';
import { MOVE_MODES } from '../utils/row-kinds/vehicle.mjs';
import { RULE_SKILL_DEFS, ruleSkillRank } from '../utils/skill/rule-skills.mjs';
import { ADVANCEMENT_ROUTE_DEFS } from '../utils/skill/advancement-routes.mjs';
import { ZERO_HEALTH_OUTCOMES } from '../documents/actor/dying.mjs';
import { SITUATION_DETECTORS, registerSituationDetector } from '../utils/attack/situation-detectors.mjs';
import { RULE_FLAGS, RULE_FLAG_DEFS, hasRuleFlag, registerRuleFlag, getTagBehaviour, listBehaviourTags, tagBehaviourErrors } from '../utils/tag/tag-behaviour.mjs';
import { registerSexOption } from '../utils/tag/sex.mjs';
import { registerStepHandler } from '../data/floor-simulator/steps/index.mjs';
import { registerWorkbenchPart, registerWorkbenchShape } from '../data/workbench/registry.mjs';
import { onRenderChatMessage } from '../chat/render-chat-message.mjs';
import { registerChatMessageHook } from '../chat/register-chat-hook.mjs';
import { describeVocabulary } from '../utils/item-from-words/vocabulary.mjs';
import { buildItemPrompt } from '../utils/item-from-words/prompt.mjs';
import { extractDraft } from '../utils/item-from-words/extract-draft.mjs';
import { checkDraft } from '../utils/item-from-words/check-draft.mjs';
import { DRAFT_PROVIDERS, registerDraftProvider } from '../utils/item-from-words/providers.mjs';
import { COGItemFromWordsApp } from '../apps/item-from-words-app.mjs';
import { COGDraftReviewApp } from '../apps/draft-review-app.mjs';
import { createAndEditItem } from '../apps/item-create.mjs';
import { COGItemSetupApp } from '../apps/item-setup-app.mjs';
import { unpauseGame } from './pause.mjs';
import { springTrapByUuid } from '../documents/obstacle/trap-spring.mjs';
import { setMark, clearMark, clearMarks, marksInForce } from '../utils/attack/situation-marks.mjs';
import { COGAttackSituationsApp } from '../apps/attack-situations-app.mjs';
import { useBuffActivation, endBuffActivation } from '../documents/actor/buff-activation.mjs';
import { addKnownDeity, startWorship, leaveWorship, setWorshipTier, writeBond, syncTierGifts } from '../documents/actor/worship.mjs';
import { addPatronProspect, becomePatron, endPatronage, writePatronage, patronCriteriaFor } from '../documents/actor/patronage.mjs';
import { findFloorTableData, loadFloorTableSnapshots } from '../data/floor-simulator/tables.mjs';
import { RACE_CLASS_UNLOCK_FLOOR } from '../utils/character/race-class-floor.mjs';
import { isContainer, contentsOf } from '../utils/gear/containers.mjs';
import { moveIntoContainer, takeOutOfContainer } from '../documents/item/container-moves.mjs';
import { DEFAULT_LIGHT } from '../documents/actor/light-source.mjs';
import { DEFAULT_GEAR_CONTRIBUTIONS } from '../utils/effects/gear-suppression.mjs';
import { buildSessionListenerApi } from './session-listener-api.mjs';

/** The options the public item windows document (`game.cog.openItemSetup` and the two builders); the windows' internal ones (a position, a placeholder, open groups) are dropped. */
const CREATOR_OPTION_KEYS = Object.freeze(['kind', 'actor', 'seed', 'createOptions', 'onCreated']);

function creatorOptions(options) {
  return Object.fromEntries(CREATOR_OPTION_KEYS.filter((key) => options?.[key] !== undefined).map((key) => [key, options[key]]));
}

export function buildGameNamespace() {
  return {
    unpauseGame,
    activation: { use: useBuffActivation, end: endBuffActivation },
    situations: { set: setMark, clear: clearMark, clearAll: clearMarks, inForce: marksInForce, open: (options) => COGAttackSituationsApp.open(options) },
    // Traps, locks, hidden doors and caches: the registries a module adds content to
    obstacles: { registerTrapKind, registerConcealment, registerLockTier, registerObstacleCheck, registerObstacleCheckKind, registerSearchRow, springTrap: springTrapByUuid, search: searchFromApi, pickLock: pickLockFromApi, bash: bashFromApi },
    containers: { isContainer, contentsOf, moveInto: moveIntoContainer, takeOut: takeOutOfContainer },
    patron: { addPatronProspect, becomePatron, endPatronage, writePatronage, patronCriteriaFor },
    worship: { addKnownDeity, startWorship, leaveWorship, setWorshipTier, writeBond, syncTierGifts },
    COGActor,
    COGDamage,
    COGItem,
    COGCombat,
    COGCrawlerSheet,
    COGPetSheet,
    COGMercenarySheet,
    COGVehicleSheet,
    COGPersonalSpaceSheet,
    COGItemSheet,
    COGStashApp,
    COGMercenaryGuildApp,
    COGSkillManager,
    COGSpellManager,
    COGItemManager,
    COGBuffDebuffManager,
    COGCombatMetrics,
    COGCombatTracker,
    COGCombatArchiveApp,
    COGSessionEngine,
    COGSessionManagerApp,
    COGRapidBatchImportApp,
    COGRapidTextParser,
    COGCrawlerCreatorApp,
    COGClassCreatorApp,
    COGRaceCreatorApp,
    COGBasePointBuilderApp,
    COGAchievementManagerApp,
    achievements: contentRegistry.getCatalog('achievements'),
    achievementTiers: COG_ACHIEVEMENT_TIERS,
    mobs: contentRegistry.getCatalog('mobs'),
    pets: contentRegistry.getCatalog('pets'),
    mercenaries: contentRegistry.getCatalog('mercenaries'),
    races: contentRegistry.getCatalog('races'),
    classes: contentRegistry.getCatalog('classes'),
    backgroundTables: contentRegistry.getBackgroundTables(),
    getBackgroundTable,
    rollBackgroundTable,
    ensureBackgroundTables,
    getCurrentFloor,
    setCurrentFloor,
    findFloorTableData,
    loadFloorTableSnapshots,
    onRenderChatMessage,
    registerChatMessageHook,
    createAndEditItem,
    itemGoldValue,
    damagePartOf,
    // The PDF exporter loads pdf-lib, so it is imported when first used, as the crawler sheet does
    exportCrawlerToPdf: async (actor, options = {}) => (await import('../apps/pdf-exporter.mjs')).exportCrawlerToPdf(actor, options),
    saveCrawlerPdf: async (actor, options = {}) => (await import('../apps/pdf-exporter.mjs')).saveCrawlerPdf(actor, options),
    openItemSetup: (options = {}) => COGItemSetupApp.open(creatorOptions(options)),
    itemFromWords: {
      describeVocabulary,
      buildItemPrompt,
      extractDraft,
      checkDraft,
      registerDraftProvider,
      openBridge: (options = {}) => COGItemFromWordsApp.open({ createItem: createAndEditItem, ...options }),
      openReview: (options = {}) => new COGDraftReviewApp({ createItem: createAndEditItem, ...options }).render({ force: true })
    },
    openMobCreator: (options = {}) => COGMobCreatorV2App.open(options),
    combatSim: combatSimApi,
    generators: generatorsApi,
    openWeaponBuilder: (options = {}) => COGItemBuilderApp.open({ ...creatorOptions(options), kind: 'weapon' }),
    openItemBuilder: (options = {}) => COGItemBuilderApp.open(creatorOptions(options)),
    TagIndex,
    tags: tagIndex,
    hasRuleFlag,
    registerRuleFlag,
    registerSituationDetector,
    registerSexOption,
    registerStepHandler,
    registerWorkbenchPart,
    registerWorkbenchShape,
    registerRuleSkill: (def, opts) => contentRegistry.registerRuleSkill(def, opts),
    ruleSkillRank,
    RULE_FLAGS,
    getTagBehaviour,
    listBehaviourTags,
    tagBehaviourErrors,
    COGTagManager,
    ensureTagSystemJournal,
    openTagSystemJournal,
    tagSystemJournalData: TAG_SYSTEM_JOURNAL_DATA,
    applications: {
      COGCrawlerSheet,
      COGItemSheet,
      COGSkillManager,
      COGSpellManager,
      COGItemManager,
      COGBuffDebuffManager,
      COGCrawlerCreatorApp,
        COGClassCreatorApp,
      COGRaceCreatorApp,
      COGMobCreatorV2App,
      COGItemBuilderApp,
      COGBasePointBuilderApp,
      COGAchievementManagerApp,
      COGCombatArchiveApp,
      COGSessionEngine,
      COGSessionManagerApp,
      COGRapidBatchImportApp,
      COGMercenaryGuildApp,
      TagIndex,
      COGTagManager
    },
    models: {
      // Items
      SkillDataModel,
      AttackDataModel,
      SpellDataModel,
      GearDataModel,
      BuffDataModel,
      DebuffDataModel,
      LootDataModel,
      AchievementDataModel,
      RaceDataModel,
      ClassDataModel,
      DeityDataModel,
      SponsorDataModel,
      // Actors
      BaseActorDataModel,
      CrawlerDataModel,
      PetDataModel,
      MercenaryDataModel,
      MountVehicleDataModel,
      PersonalSpaceDataModel,
      NPCDataModel,
      MobDataModel
    },
    spaces: {
      types: contentRegistry.getSpaceTypes(),
      upgrades: contentRegistry.getSpaceUpgrades(),
      spaceTypeForRank,
      getSpaceUpgrade
    },
    ...buildSessionListenerApi()
  };
}

export function buildConfigCOG() {
  return {
    skills: contentRegistry.getCatalog('skills'),
    spells: contentRegistry.getCatalog('spells'),
    items: contentRegistry.getCatalog('items'),
    pets: contentRegistry.getCatalog('pets'),
    mercenaries: contentRegistry.getCatalog('mercenaries'),
    mercenaryGuild: COGMercenaryGuildApp,
    buffs: contentRegistry.getCatalog('buffs'),
    macros: COG_MACROS,
    mobs: contentRegistry.getCatalog('mobs'),
    mobCreator: COGMobCreatorV2App,
    promptAttackOptions,
    cameraAudiences: { ...DEFAULT_CAMERA_AUDIENCES },
    // Personal space ranks and prices (tables per rank, coupon prices); a module may replace it
    spaceRules: structuredClone(DEFAULT_SPACE_RULES),
    bossTiers: { ...BOSS_TIERS },
    // Loot after a fight: the gold a dead mob carries by Floor (the book lists Floors 1-5) and the map a boss tier drops
    mobLootByFloor: MOB_LOOT_BY_FLOOR,
    bossMaps: BOSS_MAPS,
    // New actors' prototype token defaults by actor type; a module may edit a row
    tokenDefaults: { ...TOKEN_DEFAULTS },
    // Item from words: the providers that can write a draft for the bridge window (`registerDraftProvider`)
    draftProviders: DRAFT_PROVIDERS,
    lootBoxTiers: { ...LOOT_BOX_TIERS },
    // AI Imbalance stages (house rule): what each stage of the GM's dial does (`registerImbalanceStage`)
    imbalanceStages: { ...IMBALANCE_STAGES },
    // The Loot Box Showcase's opening effects (`cog-lootbox-fx-<id>`); a module that adds a tier `fx` lists it here and ships its CSS
    lootBoxFx: [...LOOT_BOX_FX],
    lootGenerators: LOOT_GENERATORS,
    magicItemBases: MAGIC_ITEM_BASES,
    raceClassUnlockFloor: RACE_CLASS_UNLOCK_FLOOR,
    damageTypes: COG_DAMAGE_TYPES,
    damageTypeRarity: COG_DAMAGE_TYPE_RARITY,
    scalars: SCALARS,
    timeUnits: TIME_UNITS,
    transformCues: TRANSFORM_CUES,
    cureWindows: CURE_WINDOWS,
    gearSlotLimbs: GEAR_SLOT_LIMBS,
    gearSlots: GEAR_SLOTS,
    sexOptions: SEX_OPTIONS,
    vehicleRoles: VEHICLE_ROLES,
    checkTypes: CHECK_TYPES,
    contestKinds: CONTEST_KINDS,
    chaseGround: CHASE_GROUND,
    challengeDegrees: CHALLENGE_DEGREES,
    vehicleKinds: VEHICLE_KINDS,
    // A pet's attitude toward its handler, hostile to bonded (data and a sheet select; taming moves it)
    petAttitudes: PET_ATTITUDES,
    petCheckKinds: PET_CHECK_KINDS,
    petGuidance: PET_GUIDANCE,
    // A pet's roles (Tank, Aggressive, Utility): id, label, ability picks and the role buff's identifier
    petRoles: PET_ROLES,
    // The Moves a `moveSet` row may name (move, swim, fly, burrow, climb, jump)
    moveModes: MOVE_MODES,
    vehicleCheckResults: VEHICLE_CHECK_RESULTS,
    vehicleCheckKinds: VEHICLE_CHECK_KINDS,
    vehicleUpgradeKinds: VEHICLE_UPGRADE_KINDS,
    rollPenalties: ROLL_PENALTIES,
    trapKinds: TRAP_KINDS,
    trapConcealment: TRAP_CONCEALMENT,
    lockTiers: LOCK_TIERS,
    lockStates: LOCK_STATES,
    obstacleChecks: OBSTACLE_CHECKS,
    obstacleCheckKinds: OBSTACLE_CHECK_KINDS,
    searchRows: SEARCH_ROWS,
    areaRegionBuilders: AREA_REGION_BUILDERS,
    // The spaces an area covers by region kind, which item worth prices (a module's region kind adds its own)
    areaFootprints: AREA_FOOTPRINTS,
    rowKinds: ROW_KINDS,
    valueFacets: VALUE_FACETS,
    ruleFlags: RULE_FLAG_DEFS,
    situationDetectors: SITUATION_DETECTORS,
    // What happens at 0% by actor type: 'dying', 'dead' or 'none' (dying.mjs; a module may add a type)
    zeroHealthOutcomes: ZERO_HEALTH_OUTCOMES,
    advancementRoutes: ADVANCEMENT_ROUTE_DEFS,
    lightDefaults: { ...DEFAULT_LIGHT },
    gearContributions: Object.fromEntries(Object.entries(DEFAULT_GEAR_CONTRIBUTIONS).map(([kind, def]) => [kind, { ...def }])),
    ruleSkills: RULE_SKILL_DEFS,
    debuffs: contentRegistry.getCatalog('debuffs'),
    outcomes: COG_ROLL_OUTCOMES,
    outcomeConfig: COG_OUTCOME_CONFIG,
    sizes: CREATURE_SIZES,
    heritages: HERITAGES,
    gearSets: GEAR_SETS,
    // The book's standard Popularity changes and the Fan Box milestone rule `{ list, factor }` (a module may replace either)
    popularityChanges: POPULARITY_CHANGES,
    fanBoxMilestones: { list: [...FAN_BOX_MILESTONE_RULE.list], factor: FAN_BOX_MILESTONE_RULE.factor },
    usedForms: USED_FORMS,
    enchantmentCategories: ENCHANTMENT_CATEGORIES,
    getSizeInfo,
    achievements: contentRegistry.getCatalog('achievements'),
    achievementTiers: COG_ACHIEVEMENT_TIERS,
    achievementManager: COGAchievementManagerApp,
    crawlerCreation: {
      standardArray: COG_STANDARD_ARRAY,
      species: contentRegistry.getSpeciesList()
    },
    backgroundTables: contentRegistry.getBackgroundTables(),
    rollBackgroundTable,
    findFloorTableData,
    loadFloorTableSnapshots,
    TagIndex,
    tagIndex,
    COGTagManager,
    unpauseGame
  };
}

/**
 * Re-reads the registry into CONFIG.COG / game.cog. Call after the registerContent hook has fired
 * and the primaryTheme setting is registered (a theme change requires a reload).
 */
export function syncRegistryConfig() {
  const config = globalThis.CONFIG?.COG;
  const ns = globalThis.game?.cog;
  for (const kind of ['skills', 'spells', 'items', 'pets', 'mercenaries', 'mobs', 'buffs', 'debuffs', 'achievements', 'pointBuild', 'creationLoadouts', 'grindComplications']) {
    if (config) config[kind] = contentRegistry.getCatalog(kind);
  }
  if (config) {
    config.crawlerCreation = { ...config.crawlerCreation, species: contentRegistry.getSpeciesList() };
    config.backgroundTables = contentRegistry.getBackgroundTables();
  }
  if (ns) {
    for (const kind of ['mobs', 'pets', 'mercenaries', 'races', 'classes', 'achievements']) ns[kind] = contentRegistry.getCatalog(kind);
    ns.backgroundTables = contentRegistry.getBackgroundTables();
    ns.spaces = { ...ns.spaces, types: contentRegistry.getSpaceTypes(), upgrades: contentRegistry.getSpaceUpgrades() };
  }
  syncDeityTags();
  // An open crawler creator shows the old matrices and story tables until it redraws
  for (const app of openApplications()) if (app instanceof COGCrawlerCreatorApp) app.refreshContent();
}

/**
 * The Sourcery world packs finished registering (the `onCatalogsRefreshed` callback): the registry sync, then the open apps
 * and actor sheets are redrawn, so a sheet opened before the refresh shows the complete race and class lists.
 */
export function afterSourceryCatalogs() {
  syncRegistryConfig();
  refreshOfferedContent();
  onCatalogChange();
  refreshOpenActorSheets().catch((err) => {
    console.warn('Sprinter RPG | could not redraw open sheets after the catalog refresh:', err);
  });
}

/**
 * Redraws what offers content after the AI-content level changed (7.16f): the managers, the mercenary guild, the race,
 * class and crawler creators and the open compendium directories. An app that is not open is not touched.
 */
export function refreshOfferedContent() {
  const redraw = [COGSkillManager, COGSpellManager, COGItemManager, COGBuffDebuffManager, COGAchievementManagerApp,
    COGMercenaryGuildApp, COGClassCreatorApp, COGRaceCreatorApp];
  for (const app of openApplications()) {
    try {
      if (app instanceof COGCrawlerCreatorApp) app.refreshContent();
      else if (redraw.some((cls) => app instanceof cls) || app?.collection?.documentName) app.render?.();
    } catch (err) {
      console.warn('Sprinter RPG | could not redraw an app after the AI-content change:', err);
    }
  }
}

export function installEnvironmentAccessors() {
  COGActor.getCurrentFloor = getCurrentFloor;
  COGActor.setCurrentFloor = setCurrentFloor;
  COGActor.getFloorTimer = getFloorTimer;
  COGActor.setFloorTimer = setFloorTimer;
  COGActor.decrementFloorTimer = decrementFloorTimer;
  COGActor.getCrawlerCount = getCrawlerCount;
  COGActor.setCrawlerCount = setCrawlerCount;
  COGActor.decrementCrawlerCount = decrementCrawlerCount;
  COGActor.incrementCrawlerCount = incrementCrawlerCount;

  CONFIG.COG.getCurrentFloor = getCurrentFloor;
  CONFIG.COG.setCurrentFloor = setCurrentFloor;
  CONFIG.COG.getFloorTimer = getFloorTimer;
  CONFIG.COG.setFloorTimer = setFloorTimer;
  CONFIG.COG.decrementFloorTimer = decrementFloorTimer;
  CONFIG.COG.advanceDungeonTime = advanceDungeonTime;
  CONFIG.COG.getCrawlerCount = getCrawlerCount;
  CONFIG.COG.setCrawlerCount = setCrawlerCount;
  CONFIG.COG.decrementCrawlerCount = decrementCrawlerCount;
  CONFIG.COG.incrementCrawlerCount = incrementCrawlerCount;
  CONFIG.COG.crawlerClockHUD = COGCrawlerClockHUD;
  CONFIG.COG.floorClockHUD = COGFloorClockHUD;
  CONFIG.COG.effectsPanel = COGEffectsPanel;
}

export function installEnvironmentGlobals() {
  if (typeof globalThis.window !== 'undefined') {
    globalThis.window.cog = globalThis.window.cog || {};
    globalThis.window.cog.getCurrentFloor = getCurrentFloor;
    globalThis.window.cog.setCurrentFloor = setCurrentFloor;
    globalThis.window.cog.getFloorTimer = getFloorTimer;
    globalThis.window.cog.setFloorTimer = setFloorTimer;
    globalThis.window.cog.decrementFloorTimer = decrementFloorTimer;
  }
  if (globalThis.CONFIG?.COG) {
    globalThis.CONFIG.COG.getCurrentFloor = getCurrentFloor;
    globalThis.CONFIG.COG.setCurrentFloor = setCurrentFloor;
    globalThis.CONFIG.COG.getFloorTimer = getFloorTimer;
    globalThis.CONFIG.COG.setFloorTimer = setFloorTimer;
    globalThis.CONFIG.COG.decrementFloorTimer = decrementFloorTimer;
  }
}
