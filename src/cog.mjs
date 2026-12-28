/**
 * Sprinter RPG system entry point (system.json `esmodules`).
 * The only module with import-time side effects: it registers hooks and nothing else.
 */
import { onInit } from './hooks/init.mjs';
import { onReady } from './hooks/ready.mjs';
import { registerDirectoryHooks } from './hooks/directory.mjs';
import { registerCompendiumBadgeHooks } from './hooks/compendium-badges.mjs';
import { registerDialogWindowClassHook } from './hooks/dialog-window-class.mjs';
import { registerThemeOffSidebarHooks } from './hooks/theme-off-sidebar.mjs';
import { registerStampNewDocumentHooks } from './hooks/stamp-new-documents.mjs';
import { registerCombatHooks } from './hooks/combat.mjs';
import { registerTokenHooks } from './hooks/tokens.mjs';
import { registerAuraMovementHooks } from './hooks/aura-movement.mjs';
import { registerReactionDispositionHooks } from './hooks/reaction-disposition.mjs';
import { registerReactionLapseHooks } from './hooks/reaction-lapse.mjs';
import { registerMovementOffersHooks } from './hooks/movement-offers.mjs';
import { registerMovementBandHooks } from './hooks/token-ruler.mjs';
import { registerAreaZoneHooks } from './hooks/area-zones.mjs';
import { registerGeneratorHooks } from './hooks/generators.mjs';
import { registerMobStreamHooks } from './hooks/mob-stream.mjs';
import { registerLightFollowHooks } from './hooks/light-follow.mjs';
import { registerLightGateHooks } from './hooks/light-gate-hooks.mjs';
import { registerCatcherGateHooks } from './hooks/catcher-gate-hooks.mjs';
import { registerApplyButtonHooks } from './hooks/apply-button-hooks.mjs';
import { registerVehicleCrewHooks } from './hooks/vehicle-crew.mjs';
import { registerObstacleCanvasDropHooks } from './hooks/obstacle-canvas-drop.mjs';
import { registerVehicleDriveExplosionHooks } from './hooks/vehicle-drive.mjs';
import { registerLootedGoldHooks } from './hooks/looted-gold.mjs';
import { registerPageZeroHooks } from './hooks/page-zero.mjs';
import { registerSmallScreenHooks } from './hooks/small-screen.mjs';
import { registerPauseHooks } from './hooks/pause.mjs';
import { registerSceneConfigHooks } from './hooks/scene-config.mjs';
import { registerToolsTab } from './hooks/tools-tab.mjs';
import { installEnvironmentGlobals, afterSourceryCatalogs } from './hooks/system-api.mjs';
import { registerChatMessageHook } from './chat/register-chat-hook.mjs';
import { registerChatCommands } from './commands/chat-commands.mjs';
import { chatCommandApps } from './hooks/chat-command-apps.mjs';
import { installBundledContentHook } from './content/default-content-provider.mjs';
import { installSourceryContentHook } from './content/sourcery-content-provider.mjs';
import { installShinyContentHook } from './content/shiny-content-provider.mjs';
import { initGMRelay } from './utils/gm-relay.mjs';

installBundledContentHook(); // must be listening before onInit fires sprinter-rpg.registerContent
installShinyContentHook(); // the shiny theme: the example documents, the sample species, backgrounds and story tables
installSourceryContentHook({ onCatalogsRefreshed: afterSourceryCatalogs }); // after the bundled provider: imported packs register at a higher priority; their text joins the catalogs at ready
Hooks.once('init', onInit);
Hooks.once('setup', () => registerToolsTab()); // before core builds `ui`: the tab is a class in CONFIG.ui and an entry in Sidebar.TABS
initGMRelay(); // socketlib fires `socketlib.ready` during its own init, before ours
registerDirectoryHooks();
registerCompendiumBadgeHooks();
registerThemeOffSidebarHooks();
registerDialogWindowClassHook();
registerStampNewDocumentHooks();
registerCombatHooks();
installEnvironmentGlobals();
registerChatMessageHook();
registerChatCommands(chatCommandApps);
registerTokenHooks();
registerAuraMovementHooks();
registerReactionDispositionHooks();
registerReactionLapseHooks();
registerMovementOffersHooks();
registerMovementBandHooks();
registerAreaZoneHooks();
registerGeneratorHooks();
registerMobStreamHooks();
registerLightFollowHooks();
registerLightGateHooks();
registerCatcherGateHooks();
registerApplyButtonHooks();
registerVehicleCrewHooks();
registerObstacleCanvasDropHooks();
registerVehicleDriveExplosionHooks();
registerLootedGoldHooks();
registerPageZeroHooks();
registerSmallScreenHooks();
registerPauseHooks();
registerSceneConfigHooks();
Hooks.once('ready', onReady);
