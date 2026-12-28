/**
 * The init hook orchestration.
 */
import { COGActor } from '../documents/actor.mjs';
import { COGItem } from '../documents/item.mjs';
import { COGCombat } from '../documents/combat.mjs';
import { SECONDS_PER_ROUND } from '../utils/time/timing.mjs';
import { loadQuenchSuite } from '../utils/quench-loader.mjs';
import { COGCrawlerSheet } from '../sheets/crawler-sheet.mjs';
import { COGMobSheet } from '../sheets/mob-sheet.mjs';
import { COGPetSheet } from '../sheets/pet-sheet.mjs';
import { COGMercenarySheet } from '../sheets/mercenary-sheet.mjs';
import { COGVehicleSheet } from '../sheets/vehicle-sheet.mjs';
import { COGPersonalSpaceSheet } from '../sheets/personal-space-sheet.mjs';
import { COGMarkerSheet } from '../sheets/marker-sheet.mjs';
import '../documents/actor/light-marker.mjs'; // registers the marker payload delegate and the createLightMarker relay
import '../documents/actor/merchant-trade.mjs'; // registers the merchantTrade relay
import { COGItemSheet } from '../sheets/item-sheet.mjs';
import { BaseActorSheet, BaseItemSheet } from '../compat.mjs';
import { COGCombatTracker } from '../apps/combat-tracker.mjs';
import { registerLootBoxShowSettings } from '../apps/loot-box-show.mjs';
import { onAiContentChange } from './ai-content.mjs';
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
  PatronDataModel,
  SponsorDataModel,
  SpaceUpgradeDataModel,
  CrawlerDataModel,
  PetDataModel,
  MercenaryDataModel,
  MountVehicleDataModel,
  PersonalSpaceDataModel,
  MarkerDataModel,
  NPCDataModel,
  MobDataModel
} from '../models/index.mjs';
import { registerCompendiumSyncHooks } from '../data/compendium-sync.mjs';
import { SYSTEM_ID } from '../constants.mjs';
import { SOURCE_INDEX_FIELD } from '../utils/content-source.mjs';
import { registerChatMessageHook } from '../chat/register-chat-hook.mjs';
import { MENU_TYPES } from '../apps/launcher-apps.mjs';
import { registerSettings } from '../settings/register-settings.mjs';
import { captureStoredSourcesAtInit } from '../documents/migrations/stored-sources.mjs';
import { registerHandlebarsHelpers, preloadTemplates } from './handlebars.mjs';
import { buildGameNamespace, buildConfigCOG, installEnvironmentAccessors, syncRegistryConfig } from './system-api.mjs';
import { registerKeybindings } from './keybindings.mjs';
import { onGetSceneControlButtons } from './scene-controls.mjs';
import { buildDevApi } from './dev-tools.mjs';
import { onUpdateActorRefreshRelated, onItemChangeRefreshRelated } from '../utils/ui/related-sheets.mjs';
import { onItemChangeSyncVision, onItemUpdateSyncVision } from '../documents/actor/actor-vision.mjs';
import { onActorSizeChange } from '../documents/actor/token-size.mjs';
import { onDeadDebuffCreated } from '../documents/actor/minion-bereft.mjs';
import { onLightItemCreate, onLightItemUpdate, onLightItemDelete } from '../documents/actor/light-source.mjs';
import { REGION_BEHAVIOR_MODELS } from '../models/region-behaviors/index.mjs';
import { JOURNAL_PAGE_MODELS } from '../models/journal/index.mjs';
import { registerZeroZoneRegionHooks } from './zero-zone-regions.mjs';
import { registerHubLabelHooks } from './hub-labels.mjs';
import { COGHubPageSheet } from '../sheets/journal/hub-page-sheet.mjs';
import { onWorldSkillUpdate, onWorldSkillDelete } from './granted-skill-refresh.mjs';
import { registerContingencyHooks } from './contingency.mjs';
import { onGearAuraItemCreate, onGearAuraItemUpdate, onGearAuraItemDelete, onAuraItemDelete } from '../documents/actor/gear-aura.mjs';
import { onRaceClassItemDelete } from '../data/race-class-applier.mjs';
import { onTransformItemDelete } from '../documents/actor/transformations.mjs';
import { onRenderTokenHUD } from './light-hud.mjs';
import { onRenderGeneratorHud } from './generator-hud.mjs';
import { onRenderSituationHud } from './situation-hud.mjs';
import { onRenderObstacleHud } from './obstacle-hud.mjs';
import { onRenderPickUpHud } from './pick-up-hud.mjs';
import { onRenderMerchantHud } from './merchant-hud.mjs';
import { registerWallConfigHooks } from './wall-config.mjs';
import { registerDiagnoseCheckKind } from '../documents/actor/diagnose.mjs';
import { registerSearchCheckKinds } from '../documents/obstacle/obstacle-detect.mjs';
import { registerDisarm } from '../documents/obstacle/trap-disarm.mjs';
import { registerGeneratorDisarm } from '../documents/generator/generator-disarm.mjs';
import { registerGeneratorLink } from '../documents/generator/generator-link.mjs';
import { registerHaggle } from '../documents/actor/merchant-haggle.mjs';
import { registerLockCheckKinds } from '../documents/obstacle/door-locks.mjs';
import { registerDoorLockHooks } from './door-control.mjs';
import { registerCacheOpenRow } from './cache-open-row.mjs';
import { registerRegionBehaviorConfigHooks } from './region-behavior-config.mjs';
import { installMovementBandRuler } from './token-ruler.mjs';
import { registerForcedMoveAction } from '../utils/combat/forced-move-action.mjs';
import { installMovementCosts } from './movement-costs.mjs';
import { contentRegistry } from '../content/registry.mjs';
import { seedLevelAwardPresets } from '../data/level-awards.mjs';
import { setIdentityNameResolver } from '../data/tag-definitions.mjs';
import { resolveIdentityName } from '../content/identity-names.mjs';

export async function onInit() {
  console.log('Sprinter RPG | Initializing Sprinter RPG System');

  // Dev-only integration suite; a no-op unless the Quench module is active.
  loadQuenchSuite();

  // Register compendium synchronization and token link guard hooks
  registerCompendiumSyncHooks();

  // Ensure chat message hook is registered with canonical version detection
  registerChatMessageHook();

  game.cog = buildGameNamespace();
  game.sprinterRpg = game.cog;

  CONFIG.COG = buildConfigCOG();
  CONFIG.COG.content = contentRegistry;
  // Level award presets are rows modules can extend (push onto this array in the registerContent hook)
  CONFIG.COG.levelAwardPresets = seedLevelAwardPresets();
  if (globalThis.game?.cog) globalThis.game.cog.content = contentRegistry;

  // Register document classes
  registerDocumentClasses();

  // The token ruler shows the movement bands, unless another module already replaced Foundry's ruler
  installMovementBandRuler();

  // Forced movement (push, pull, slide) moves tokens with its own action; Foundry freezes the actions right after init
  registerForcedMoveAction();

  // Climbing, swimming, crawling, burrowing and jumping cost what the book says
  installMovementCosts();

  // Register sheet & UI classes
  registerSheets();

  // Call content registration hook (before settings: the primaryTheme choices come from registered themes)
  globalThis.Hooks?.callAll?.('sprinter-rpg.registerContent', contentRegistry);

  // Register System Settings
  registerSettings({
    launchers: MENU_TYPES,
    onAiContentChange
  });
  // The Loot Box Showcase (7.3e): client settings `lootBoxShow` (full / reduced / summary) and `lootBoxShowSound`.
  registerLootBoxShowSettings(game.settings);
  // The world migrations need the sources as the database holds them. Right after this hook Foundry builds every world
  // document from game.data and cleans it in place, and Foundry does not wait for an async init hook: so the copy is
  // taken here, synchronously, after the watermark setting is registered and before this hook's first await.
  captureStoredSourcesAtInit();
  registerKeybindings();
  syncRegistryConfig();
  setIdentityNameResolver(resolveIdentityName);

  // Expose environment helpers on COGActor and CONFIG.COG
  installEnvironmentAccessors();

  // Register Handlebars Helpers
  registerHandlebarsHelpers();

  // Preload Handlebars templates
  await preloadTemplates();

  // A companion's update (pilot, rider, owner, employers) refreshes the related crawlers' open sheets
  Hooks.on('updateActor', onUpdateActorRefreshRelated);
  for (const hook of ['createItem', 'updateItem', 'deleteItem']) Hooks.on(hook, onItemChangeRefreshRelated);

  // Senses on race, class, gear and buffs drive the actor's token vision
  for (const hook of ['createItem', 'deleteItem']) Hooks.on(hook, onItemChangeSyncVision);
  Hooks.on('updateItem', onItemUpdateSyncVision);
  // A crawler's token follows the body's size when the stored size changes
  Hooks.on('updateActor', onActorSizeChange);

  // Light sources (3.16c): buffs and equipped gear light a marker token; the HUD puts it out
  Hooks.on('createItem', onLightItemCreate);
  // A Dead debuff (from `die()` or the GM's hand) leaves its controller's minions Bereft
  Hooks.on('createItem', onDeadDebuffCreated);
  Hooks.on('updateItem', onLightItemUpdate);
  Hooks.on('deleteItem', onLightItemDelete);
  Hooks.on('renderTokenHUD', onRenderTokenHUD);
  // The GM's Attack Situations button on the same HUD
  Hooks.on('renderTokenHUD', onRenderSituationHud);
  // The Search button on the same HUD, and the check kinds a search card settles through
  Hooks.on('renderTokenHUD', onRenderObstacleHud);
  // The Trade button on the same HUD
  Hooks.on('renderTokenHUD', onRenderMerchantHud);
  // The Pick Up button on the same HUD
  Hooks.on('renderTokenHUD', onRenderPickUpHud);
  // The [DISARMED] badge of a shut-off generator, on the same HUD
  Hooks.on('renderTokenHUD', onRenderGeneratorHud);
  registerSearchCheckKinds();
  registerDiagnoseCheckKind();
  registerDisarm();
  registerGeneratorDisarm();
  registerGeneratorLink();
  registerHaggle();
  registerLockCheckKinds();
  registerDoorLockHooks();
  registerWallConfigHooks();
  registerCacheOpenRow();
  registerRegionBehaviorConfigHooks();
  Hooks.on('getSceneControlButtons', onGetSceneControlButtons);

  // Gear auras (3.17-6): equipped or switched-on gear emits an aura from its wielder
  Hooks.on('createItem', onGearAuraItemCreate);
  Hooks.on('updateItem', onGearAuraItemUpdate);
  Hooks.on('deleteItem', onGearAuraItemDelete);
  Hooks.on('deleteItem', onAuraItemDelete);

  // Zero zone Region behavior (7.17d): behavior and region changes re-prepare the affected actors
  registerZeroZoneRegionHooks();

  // Neighborhood and quest names as tag labels (10.78a2)
  registerHubLabelHooks();

  // A world Skill item's change re-prepares the actors that hold it through a grant
  Hooks.on('updateItem', onWorldSkillUpdate);
  Hooks.on('deleteItem', onWorldSkillDelete);

  // Contingency: the held and spent badges follow the day and the combat; a changed carrier drops payments no row matches
  registerContingencyHooks();

  // Deleting a race or class item reverts it (3.78 j)
  // One dispatcher, so the order of registration is not a contract: a transformation's items revert the transformation,
  // anything else is a race or class delete
  Hooks.on('deleteItem', async (item, options, userId) => {
    if ((await onTransformItemDelete(item, options, userId)) !== null) return;
    await onRaceClassItemDelete(item, options, userId);
  });

  // window.cog: launchers and console helpers; the supported entries are listed in src/hooks/public-api.mjs
  window.cog = buildDevApi();

  // Register or re-verify chat message hook on Foundry init
  registerChatMessageHook();
}

/** Index fields the compendium badge (7.7e) reads from, appended to whatever Foundry or a module already lists. */
export function registerCompendiumIndexFields() {
  for (const cls of ['Item', 'Actor', 'RollTable']) {
    const config = CONFIG[cls];
    if (!config) continue;
    const fields = Array.isArray(config.compendiumIndexFields) ? config.compendiumIndexFields : [];
    if (!fields.includes(SOURCE_INDEX_FIELD)) config.compendiumIndexFields = [...fields, SOURCE_INDEX_FIELD];
  }
}

export function registerDocumentClasses() {
  registerCompendiumIndexFields();
  // Register document classes
  CONFIG.Actor.documentClass = COGActor;
  CONFIG.Item.documentClass = COGItem;

  // Register Actor Type Data Models (Foundry System Data Models)
  CONFIG.Actor.dataModels = {
    crawler: CrawlerDataModel,
    pet: PetDataModel,
    mercenary: MercenaryDataModel,
    mount_vehicle: MountVehicleDataModel,
    personal_space: PersonalSpaceDataModel,
    marker: MarkerDataModel,
    npc: NPCDataModel,
    mob: MobDataModel
  };

  // Register trackable attributes for tokens
  CONFIG.Actor.trackableAttributes = {
    crawler: {
      bar: ['attributes.hp', 'attributes.mana'],
      value: ['attributes.evade.total', 'attributes.dr.total', 'details.level']
    },
    pet: {
      bar: ['attributes.hp', 'attributes.mana'],
      value: ['attributes.evade.total', 'attributes.dr.total', 'details.level']
    },
    mercenary: {
      bar: ['attributes.hp', 'attributes.mana'],
      value: ['attributes.evade.total', 'attributes.dr.total', 'details.level']
    },
    mount_vehicle: {
      bar: ['attributes.hp'],
      value: ['attributes.dr.total', 'attributes.move', 'drive.currentMove']
    },
    personal_space: {
      bar: ['defenseRating', 'stashCapacity'],
      value: ['rank']
    },
    npc: {
      bar: ['attributes.hp', 'attributes.mana'],
      value: ['attributes.evade.total', 'attributes.dr.total', 'details.level']
    },
    mob: {
      bar: ['attributes.hp'],
      value: ['attributes.effectiveEvadeDC', 'attributes.effectiveSurpriseDC', 'details.level', 'attributes.xp']
    }
  };

  // Region behavior subtypes (7.17d)
  CONFIG.RegionBehavior ??= {};
  CONFIG.RegionBehavior.dataModels = { ...(CONFIG.RegionBehavior.dataModels ?? {}), ...REGION_BEHAVIOR_MODELS };

  // Journal page subtypes (10.78a1)
  CONFIG.JournalEntryPage ??= {};
  CONFIG.JournalEntryPage.dataModels = { ...(CONFIG.JournalEntryPage.dataModels ?? {}), ...JOURNAL_PAGE_MODELS };

  // Register Item Type Data Models (Foundry System Data Models)
  CONFIG.Item.dataModels = {
    skill: SkillDataModel,
    attack: AttackDataModel,
    spell: SpellDataModel,
    gear: GearDataModel,
    buff: BuffDataModel,
    debuff: DebuffDataModel,
    loot: LootDataModel,
    achievement: AchievementDataModel,
    race: RaceDataModel,
    class: ClassDataModel,
    deity: DeityDataModel,
    patron: PatronDataModel,
    sponsor: SponsorDataModel,
    space_upgrade: SpaceUpgradeDataModel
  };

  CONFIG.Combat.documentClass = COGCombat;
  CONFIG.Combat.initiative = {
    formula: null,
    decimals: 0
  };
  // A round is 10 seconds: core's Combat#nextRound adds rounds x roundTime to world time (the dungeon clock, 3.12).
  CONFIG.time.roundTime = SECONDS_PER_ROUND;
}

function registerSheets() {
  // Register sheet & UI classes
  CONFIG.ui.combat = COGCombatTracker;

  const ActorsClass = globalThis.foundry?.documents?.collections?.Actors ?? globalThis.Actors;
  const ItemsClass = globalThis.foundry?.documents?.collections?.Items ?? globalThis.Items;

  if (ActorsClass) {
    ActorsClass.unregisterSheet('core', BaseActorSheet);
    ActorsClass.registerSheet(SYSTEM_ID, COGCrawlerSheet, {
      types: ['crawler', 'npc'],
      makeDefault: true,
      label: 'COG.SheetNames.Crawler'
    });
    ActorsClass.registerSheet(SYSTEM_ID, COGMobSheet, {
      types: ['mob'],
      makeDefault: true,
      label: 'COG.SheetNames.Mob'
    });
    ActorsClass.registerSheet(SYSTEM_ID, COGPetSheet, {
      types: ['pet'],
      makeDefault: true,
      label: 'COG.SheetNames.Pet'
    });
    ActorsClass.registerSheet(SYSTEM_ID, COGMercenarySheet, {
      types: ['mercenary'],
      makeDefault: true,
      label: 'COG.SheetNames.Mercenary'
    });
    ActorsClass.registerSheet(SYSTEM_ID, COGVehicleSheet, {
      types: ['mount_vehicle'],
      makeDefault: true,
      label: 'COG.SheetNames.Vehicle'
    });
    ActorsClass.registerSheet(SYSTEM_ID, COGPersonalSpaceSheet, {
      types: ['personal_space'],
      makeDefault: true,
      label: 'COG.SheetNames.PersonalSpace'
    });
    ActorsClass.registerSheet(SYSTEM_ID, COGMarkerSheet, {
      types: ['marker'],
      makeDefault: true,
      label: 'COG.SheetNames.Marker'
    });
  }

  if (ItemsClass) {
    ItemsClass.unregisterSheet('core', BaseItemSheet);
    ItemsClass.registerSheet(SYSTEM_ID, COGItemSheet, {
      types: ['skill', 'attack', 'spell', 'gear', 'race', 'class', 'deity', 'patron', 'sponsor', 'loot', 'buff', 'debuff', 'achievement', 'space_upgrade'],
      makeDefault: true,
      label: 'COG.SheetNames.Item'
    });
  }

  // The page sheet of a neighborhood or a quest (10.78a2)
  const SheetConfig = globalThis.foundry?.applications?.apps?.DocumentSheetConfig;
  const PageClass = globalThis.foundry?.documents?.JournalEntryPage ?? globalThis.JournalEntryPage;
  if (SheetConfig?.registerSheet && PageClass) {
    SheetConfig.registerSheet(PageClass, SYSTEM_ID, COGHubPageSheet, {
      types: ['hub'],
      makeDefault: true,
      label: 'COG.SheetNames.HubPage'
    });
  }
}
