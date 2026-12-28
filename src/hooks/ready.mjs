/**
 * The ready hook orchestration.
 */
import { COGFloorClockHUD } from '../apps/floor-clock-hud.mjs';
import { COGViewerGaugeHUD } from '../apps/viewer-gauge-hud.mjs';
import { VIEWER_GAUGE_CHANGED_HOOK } from '../utils/viewer-gauge/gauge-state.mjs';
import { COGCrawlerClockHUD } from '../apps/crawler-clock-hud.mjs';
import { COGEffectsPanel } from '../apps/effects-panel.mjs';
import { initCrawlerTokenHUD, getCrawlerTokenHUD } from '../apps/crawler-token-hud.mjs';
import { COGCombatMetricsApp } from '../apps/combat-metrics.mjs';
import { tagIndex } from '../utils/tag/tag-index.mjs';
import { injectActorDirectoryButtons } from './directory.mjs';
import { setupInitialHotbar } from './hotbar.mjs';
import { runGMWorldSetup } from './world-setup.mjs';
import { checkDefaultUnpause } from './pause.mjs';
import { registerSceneEpochHooks } from '../documents/actor/dungeon-time.mjs';
import { migrateWorldAtReady } from '../documents/migrations/migrate-at-ready.mjs';
import { isMigrationWrite } from '../documents/migrations/world-migration.mjs';
import { registerDurationHooks } from '../documents/actor/duration-expiry.mjs';
import { registerBuffHealHooks } from '../documents/actor/buff-heal-sweep.mjs';
import { registerDebuffTimers } from '../documents/actor/debuff-timer-sweep.mjs';
import { registerAreaExpiry } from '../documents/actor/area-expiry.mjs';
import { registerImbalanceDriftHook } from '../utils/imbalance/imbalance-drift.mjs';
import { registerRechargeHooks } from '../documents/actor/charge-recharge.mjs';
import { registerDevotionHooks } from '../documents/actor/devotion-sweep.mjs';
import { registerPopularityChecklistHooks } from '../documents/actor/popularity-checklist.mjs';
import { registerHungerThirstHooks } from '../documents/actor/hunger-thirst-sweep.mjs';
import { registerFanBoxAlertHooks } from '../documents/actor/fan-box-alert.mjs';
import { setPopularityChecklistOpener } from '../documents/actor/popularity-checklist-due.mjs';
import { COGPopularityChecklistApp } from '../apps/popularity-checklist-app.mjs';
import { COGMerchantApp } from '../apps/merchant-app.mjs';
import { setMerchantOpener } from '../documents/actor/merchant-trade.mjs';
import { COGPetCreatorApp } from '../apps/pet-creator.mjs';
import { COGGearSetsApp } from '../apps/gear-sets-app.mjs';
import { setCompanionCreatorOpener } from '../documents/actor/class-companions.mjs';
import { COGItemDefinitionApp } from '../apps/item-definition-app.mjs';
import { setGearSetsOpener } from '../utils/ui/gear-sets-opener.mjs';
import { setItemLibraryOpener } from '../utils/ui/item-library-opener.mjs';
import { COGItemManager } from '../apps/item-manager.mjs';
import { setItemDefinitionOpener } from '../utils/ui/item-definition-opener.mjs';
import { COGRecipeApp } from '../apps/recipe-app/recipe-app.mjs';
import { COGRecipeCreatorApp } from '../apps/recipe-app/recipe-creator-app.mjs';
import { setRecipeCreatorOpener, setRecipeWindowOpener } from '../utils/ui/recipe-window-opener.mjs';
import { registerLightExpiry } from '../documents/actor/light-source.mjs';
import { registerEnchantmentExpiry } from '../documents/item/enchantments.mjs';
import { registerActivationHooks } from '../documents/actor/buff-activation.mjs';
import { registerCameraHooks } from '../chat/actions/cameras.mjs';
import { registerContestHooks } from '../chat/contest-ingest.mjs';
import { registerPartyCheckHooks } from '../chat/party-check-ingest.mjs';
import { registerVehicleDriveHooks } from '../documents/actor/vehicle-drive.mjs';
import { moveWaitingSecrets } from '../documents/pending-secrets.mjs';
import { registerPetCheckHooks } from '../documents/actor/pet-checks.mjs';
import { registerObstacleCheckHooks } from '../documents/obstacle/obstacle-ingest.mjs';
import { registerObstacleDetectHooks } from '../documents/obstacle/obstacle-detect.mjs';
import { getActiveGM, isActiveGM } from '../utils/gm-relay.mjs';
import { COGThemeCleanupApp } from '../apps/theme-cleanup.mjs';
import { maybePromptCleanup } from '../content/theme-cleanup.mjs';
import { noteAiContentAtReady } from './ai-content.mjs';
import { clearPopularityUsage } from '../documents/actor/actor-popularity.mjs';
import { postEvadeInjuryCard } from '../chat/evade-injury-card.mjs';
import { dropPendingRoundDamage } from '../documents/actor/pending-round-damage.mjs';
import { relinkAtReady } from './tokens.mjs';
import { reconcilePersonalSpaceOwnership } from '../documents/actor/personal-space-links.mjs';
import { reconcileVehicleOwnership } from '../documents/actor/vehicle-crew.mjs';
import { sourceryCatalogsReady } from '../content/sourcery-content-provider.mjs';
import { refreshHudVisibility } from '../utils/effects/hud-visibility.mjs';
import { applySmallScreenAtReady } from './small-screen.mjs';
import { syncAllTokenSizes } from '../documents/actor/token-size.mjs';
import { reconcileAllOnReady, refreshOnCanvasReady } from '../utils/effects/gear-offline-refresh.mjs';
import { contentRegistry } from '../content/registry.mjs';
import { registerDeityTagHooks } from './deity-tags.mjs';
import { registerWorshipMarkerHooks } from './worship-markers.mjs';
import { registerWorshipNoticeHooks } from './worship-notices.mjs';
import { registerSituationBadgeHooks } from './situation-badges.mjs';
import { registerPatronOfferHooks } from './patron-offer.mjs';
import { sweepLightGatesAtReady } from './light-gate-hooks.mjs';

/**
 * The primary theme is always on. When the off list names it, the GM is told once at ready that it was ignored.
 * @returns {boolean} true when a notice was shown
 */
export function noticePrimaryListedOff(registry = contentRegistry) {
  const primary = registry.getPrimaryThemeId();
  if (!registry.getDisabledThemeIds().includes(primary)) return false;
  const label = registry.getThemes()[primary]?.label || primary;
  ui.notifications?.warn(game.i18n.format('COG.ThemesOff.PrimaryStaysOn', { theme: label }));
  return true;
}

/** The `ready` sweep: the active GM's client files the secrets that waited on their carriers while no GM was connected. */
async function sweepWaitingSecretsAtReady() {
  await moveWaitingSecrets().catch(err => console.warn('Sprinter RPG | Could not move the waiting secrets:', err));
}

/** A carrier was updated: a player's client may have written its waiting list after a failed relay (the GM's client files it). */
function sweepWaitingSecretsOfActor(actor, _changes, options) {
  if (isMigrationWrite(options)) return;
  moveWaitingSecrets([actor]).catch(err => console.warn('Sprinter RPG | Could not move the waiting secrets:', err));
}

export async function onReady() {
  // The crawler token HUD listens for token control before the awaits below: a token controlled while ready is still
  // running must get its HUD, so the listener cannot wait for the end of this hook.
  const crawlerHud = initCrawlerTokenHUD();
  // A combat deleted while ready is still running still resets Popularity, posts the Injury card and drops the pending
  // round-end damage: the handler cannot wait for the end of this hook either (12.35).
  Hooks.on('deleteCombat', onDeleteCombat);
  // On a page load the canvas is drawn (and a player's character token controlled) before `ready`, so the first
  // `canvasReady` and `controlToken` have already fired: pick up the token that is controlled now.
  if (globalThis.canvas?.ready) crawlerHud.syncControlledToken();
  // Stored data from an older release is converted before any hook below is registered and before any world write this
  // hook makes. A GM who is not the active GM leaves world setup to the active GM's run while the world is behind.
  const migration = await migrateWorldAtReady();
  // A scene here is bounded by a combat starting or ending (or the GM's New Scene button), not by a Foundry scene.
  registerSceneEpochHooks();
  // A buff's heal on the world clock reads the buffs before the duration sweep below ends a copy that expires in the same step (the active GM only).
  registerBuffHealHooks();
  // Debuffs a buff in force ends after a set time are collected by the duration sweep below (the active GM only).
  registerDebuffTimers();
  // A placed area that lasts (smoke) is deleted by the same sweep when its time comes.
  registerAreaExpiry();
  // Timed effects end on the world clock and at the end of a combat (the active GM only).
  registerDurationHooks();
  // Charges that come back on the clock, at a rest, or when a scene or floor ends (the active GM only).
  registerRechargeHooks();
  // The AI Imbalance dial drifts up a stage when the party descends, if the GM opted in (the active GM only).
  registerImbalanceDriftHook();
  // Missed offerings are counted when the world clock crosses into a new day (active GM only).
  registerDevotionHooks();
  // Each crawler's Popularity at the start of the dungeon day is recorded when the clock crosses a day (active GM only).
  registerPopularityChecklistHooks();
  // The GM gets a Hunger and thirst card for the tracked party when the clock crosses a day (active GM only).
  registerHungerThirstHooks();
  // A crawler reaching a Fan Box milestone alerts the GM; crossings stamped while no GM was connected are posted now.
  registerFanBoxAlertHooks();
  // The due card's button reaches the checklist window (apps/ code) through this opener.
  setPopularityChecklistOpener((moment) => COGPopularityChecklistApp.open({ moment }));
  // The shop card's Trade button reaches the merchant window (apps/ code) through this opener.
  setMerchantOpener(({ merchant }) => COGMerchantApp.open({ merchant }));
  // A class-companion card's Create button reaches the Create Pet modal (apps/ code) through this opener.
  setCompanionCreatorOpener((args) => COGPetCreatorApp.open({ companion: args }));
  // An open merchant window follows a change to a merchant, a crawler or their items.
  for (const hook of ['updateActor', 'createItem', 'updateItem', 'deleteItem']) Hooks.on(hook, (doc) => COGMerchantApp.refreshFor(doc));
  // A gear sheet's Manage sets button reaches the Gear Sets window (apps/ code) through this opener.
  setGearSetsOpener(() => COGGearSetsApp.open());
  // A blueprint's Pick button reaches the item library (apps/ code) in pick mode through this opener (13.2).
  setItemLibraryOpener((options) => COGItemManager.open(options));
  // A chat card's spell or skill name reaches the definition window (apps/ code) through this opener.
  setItemDefinitionOpener((item, access) => COGItemDefinitionApp.open(item, access));
  // The recipe book part's Edit and New recipe, and the crafting app's Open blueprint, reach the Recipe window (apps/ code) through this opener.
  setRecipeWindowOpener((book, recipeId, options) => COGRecipeApp.open({ book, recipeId, ...options }));
  // The book part's New recipe reaches the guided recipe creator (apps/ code) through this opener.
  setRecipeCreatorOpener((book, options) => COGRecipeCreatorApp.open({ book, ...options }));
  registerLightExpiry();
  // A timed enchantment on an item ends on the same clock.
  registerEnchantmentExpiry();
  // An activated buff's combat window closes when the combat ends (the active GM only).
  registerActivationHooks();
  // The per-god tags follow the world's deity items.
  registerDeityTagHooks();
  // Rival worshippers: per-viewer markers on tokens and a GM whisper (token disposition is never changed).
  registerWorshipMarkerHooks();
  registerWorshipNoticeHooks();
  // Marked tokens show small situation badges on the map (the GM's marks, drawn for everyone who sees the token).
  registerSituationBadgeHooks();
  // A class that must choose a patron tells the active GM to offer some.
  registerPatronOfferHooks();
  // The Playing to the Cameras award settles on the active GM's client as camera cards are created and updated.
  registerCameraHooks();
  // A leg roll reaches its contest card on the active GM's client; a contest card asks before it is deleted.
  registerContestHooks();
  // A participant's roll reaches its party check card on the active GM's client.
  registerPartyCheckHooks();
  // A vehicle check card reaches its vehicle (Table 6, braking) on the active GM's client.
  registerVehicleDriveHooks();
  registerPetCheckHooks();
  registerObstacleCheckHooks();
  registerObstacleDetectHooks();
  // Imported Sourcery text joins the registry catalogs (built sync from the redacted specs; the world packs are async). The
  // refresh began at `setup`; this only waits for it.
  await sourceryCatalogsReady().catch(err => console.warn('Sprinter RPG | Sourcery catalog refresh failed:', err));
  if (isActiveGM() && !migration?.skipWorldSetup) await runGMWorldSetup();
  if (game.user.isGM) noticePrimaryListedOff();
  noteAiContentAtReady();
  // The active GM is offered the cleanup of a turned-off theme (or hidden AI content) once per change of the off list.
  await maybePromptCleanup({ isActiveGM, open: () => COGThemeCleanupApp.open() }).catch(err => console.warn('Sprinter RPG | Theme cleanup prompt failed:', err));
  // Repair space access that was written while no GM was connected (the active GM only).
  if (getActiveGM()?.id === game.user.id) {
    await reconcilePersonalSpaceOwnership();
    await reconcileVehicleOwnership();
    await relinkAtReady().catch(err => console.warn('Sprinter RPG | Token relink failed:', err));
  }
  // Secret debuffs that landed while no GM was connected wait on their carriers; the active GM's client files them.
  await sweepWaitingSecretsAtReady();
  await sweepLightGatesAtReady().catch(err => console.warn('Sprinter RPG | Light gate sweep failed:', err));
  await syncAllTokenSizes().catch(err => console.warn('Sprinter RPG | Token size sweep failed:', err));
  Hooks.on('updateActor', sweepWaitingSecretsOfActor);
  await checkDefaultUnpause();
  await setupInitialHotbar(game.user);
  if (ui.actors?.element?.length) injectActorDirectoryButtons(ui.actors, ui.actors.element);
  if (ui.combat) ui.combat.render(false);
  initHuds();
  refreshHudVisibility();
  applySmallScreenAtReady();
  // Moves made while no GM was connected: the active GM brings token vision and gear auras in line with the zone.
  await reconcileAllOnReady().catch(err => console.warn('Sprinter RPG | Zero zone reconcile failed:', err));
  await initTagIndex();
}

/**
 * A combat was deleted: the effects panel re-renders, and `popularityTriggers` rows with `oncePer: 'combat'` reset.
 * The reset writes to the combatants, so only the active GM runs it (two connected GMs would both write).
 * @param {Combat} combat
 */
export function onDeleteCombat(combat) {
  COGEffectsPanel.get().render({ force: true });
  if (game.users?.activeGM?.isSelf) {
    const actors = [...(combat?.combatants ?? [])].map(c => c.actor).filter(Boolean);
    clearPopularityUsage(actors, 'combat').catch(() => {});
    // Foundry ends a combat by deleting it: a combat deleted without End Combat still gets its Injury card, once.
    postEvadeInjuryCard(combat).catch(err => console.warn('Sprinter RPG | Could not post the Injury card:', err));
    // A pending round-end spell die is dropped with its combat, not dealt (12.19, Question 3790 b)
    dropPendingRoundDamage(combat).catch(err => console.warn('Sprinter RPG | Could not drop the pending round-end damage:', err));
  }
}

export function initHuds() {
  // Initialize Crawler Token Action HUDs (Hotbar above macros bar & Actions on left)
  initCrawlerTokenHUD();

  // Initialize Scene Floor Timer Clock HUD
  COGFloorClockHUD.get().render({ force: true });

  // Initialize Scene Crawler Countdown Clock HUD
  COGCrawlerClockHUD.get().render({ force: true });

  // Initialize PF2e-Style Active Effects & Auras Panel
  COGEffectsPanel.get().render({ force: true });

  // The viewer gauge: lower right, re-rendered whenever its settings change on any client.
  COGViewerGaugeHUD.get().render({ force: true });
  Hooks.on(VIEWER_GAUGE_CHANGED_HOOK, () => COGViewerGaugeHUD.get().render({ force: true }));
  COGViewerGaugeHUD.watchLayout();

  Hooks.on('controlToken', () => {
    refreshHudVisibility(); // a region zero zone follows the controlled token (7.17d)
    COGEffectsPanel.get().render({ force: true });
  });

  Hooks.on('updateCombat', () => {
    COGEffectsPanel.get().render({ force: true });
  });

  // Marking a combatant defeated changes the metrics XP pool and roster: re-render any open Combat Metrics window.
  Hooks.on('updateCombatant', (combatant, changes) => {
    if (changes && 'defeated' in changes) COGCombatMetricsApp.refreshOpen();
  });

  // Engines below the layering line (GEMINI 🧱 1) never import a window: they fire a hook and the windows are
  // re-rendered here. Combat metrics writes, the zero-zone switch and gear-offline refreshes.
  Hooks.on('cogCombatMetricsUpdated', () => COGCombatMetricsApp.refreshOpen());
  Hooks.on('cogZeroZoneChanged', () => COGFloorClockHUD.get().render({ force: true }));
  Hooks.on('cogGearOfflineRefreshed', (actor) => {
    const hud = getCrawlerTokenHUD();
    if (hud?.activeActor && hud.activeActor.id === actor?.id) hud.render();
  });


  Hooks.on('updateActor', (actor) => {
    const active = COGEffectsPanel.get().getControlledActor()?.actor;
    if (active && active.id === actor.id) {
      COGEffectsPanel.get().render({ force: true });
    }
  });

  // A badge must follow its item: switching an aura off, or adding/removing a buff, refreshes the panel.
  for (const hook of ['createItem', 'updateItem', 'deleteItem']) {
    Hooks.on(hook, (item) => { COGEffectsPanel.onItemChange(item); });
  }

  // A player's HUD goes dark while their own character is Dying or Dead: follow that actor's debuffs.
  for (const hook of ['createItem', 'updateItem', 'deleteItem']) {
    Hooks.on(hook, (item) => {
      if (item?.type === 'debuff' && item.parent && item.parent === globalThis.game?.user?.character) refreshHudVisibility();
    });
  }

  Hooks.on('renderSceneNavigation', () => {
    COGFloorClockHUD.get().render({ force: true });
    COGCrawlerClockHUD.get().render({ force: true });
  });

  Hooks.on('canvasReady', () => {
    refreshOnCanvasReady().catch(err => console.warn('Sprinter RPG | Zero zone refresh failed:', err));
    refreshHudVisibility();
    COGFloorClockHUD.get().render({ force: true });
    COGCrawlerClockHUD.get().render({ force: true });
  });
}

async function initTagIndex() {
  // Initialize TagIndex across compendiums and world items
  try {
    await tagIndex.buildIndex();
  } catch (err) {
    console.warn('Sprinter RPG | Failed to build initial TagIndex:', err);
  }

  // Reactive tag index updates on world item mutations
  Hooks.on('createItem', (item) => {
    if (!item?.isEmbedded) tagIndex.indexItem(item);
  });
  Hooks.on('updateItem', (item) => {
    if (!item?.isEmbedded) tagIndex.updateItem(item);
  });
  Hooks.on('deleteItem', (item) => {
    if (!item?.isEmbedded) tagIndex.removeItem(item?.uuid || item?.id);
  });
}
