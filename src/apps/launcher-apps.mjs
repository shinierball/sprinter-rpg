/**
 * The one table from a launcher id (`src/data/launchers.mjs`) to the window class it opens. The registry is data and
 * cannot name a class (rail 1); every launcher outside a window (sidebar, later the combat tracker) clicks through here.
 */
import { COGCombatMetricsApp } from './combat-metrics.mjs';
import { COGGrindApp } from './grind-app.mjs';
import { COGSourceryImporterApp } from './sourcery-importer.mjs';
import { COGBuffDebuffManager } from './buff-manager.mjs';
import { COGRapidBatchImportApp } from './rapid-batch-import.mjs';
import { COGThemeCleanupApp } from './theme-cleanup.mjs';
import { COGClassCreatorApp } from './class-creator.mjs';
import { COGContestTrackerApp } from './contest-tracker.mjs';
import { COGAchievementManagerApp } from './achievement-manager.mjs';
import { COGSpellManager } from './spell-manager.mjs';
import { COGMercenaryGuildApp } from './mercenary-guild.mjs';
import { COGRaceCreatorApp } from './race-creator.mjs';
import { COGCombatArchiveApp } from './combat-archive.mjs';
import { COGGearSetsApp } from './gear-sets-app.mjs';
import { COGSkillManager } from './skill-manager.mjs';
import { COGTagManager } from './tag-manager.mjs';
import { COGItemPricesApp } from './item-prices-app.mjs';
import { COGSpacePricesApp } from './space-prices-app.mjs';
import { COGItemManager } from './item-manager.mjs';
import { COGSessionManagerApp } from './session-manager/manager-app.mjs';
import { COGPetCreatorApp } from './pet-creator.mjs';
import { COGMobCreatorV2App } from './mob-creator-v2/app.mjs';
import { COGCrawlerCreatorApp } from './crawler-creator.mjs';
import { COGCombatSimulatorApp } from './combat-simulator/combat-simulator-app.mjs';
import { COGMobWorkbenchApp } from './workbench/mob-workbench-app.mjs';
import { COGHubCreatorApp } from './hub/creator-app.mjs';
import { COGHubApp } from './hub/hub-app.mjs';
import { menuLauncher } from './tool-app.mjs';
import { menuLaunchers } from '../data/launchers.mjs';

const WINDOW_CLASSES = [
  COGCombatMetricsApp, COGGrindApp, COGSourceryImporterApp, COGBuffDebuffManager, COGRapidBatchImportApp,
  COGThemeCleanupApp, COGClassCreatorApp, COGContestTrackerApp, COGAchievementManagerApp, COGSpellManager,
  COGMercenaryGuildApp, COGRaceCreatorApp, COGCombatArchiveApp, COGGearSetsApp, COGSkillManager, COGTagManager,
  COGItemPricesApp, COGSpacePricesApp, COGItemManager, COGSessionManagerApp, COGPetCreatorApp, COGMobCreatorV2App,
  COGCrawlerCreatorApp, COGCombatSimulatorApp, COGMobWorkbenchApp, COGHubCreatorApp, COGHubApp
];

/** Launcher id to window class, built from each class's own `static LAUNCHER.id`. */
const LAUNCHER_APPS = Object.freeze(new Map(WINDOW_CLASSES.map((Cls) => [Cls.LAUNCHER.id, Cls])));

/**
 * Open the window of a launcher: a plain request, so a library opens unbound and a second click focuses the open one.
 * @param {string} id a launcher id
 * @param {object} [options] passed to the window's `open()`
 */
export function openLauncher(id, options = {}) {
  const Cls = LAUNCHER_APPS.get(id);
  if (!Cls) throw new Error(`No window for launcher "${id}"`);
  return Cls.open(options);
}

/** Configure Settings menu id to its menu type: a class whose `render()` opens the window (`registerSettings` takes it). */
export const MENU_TYPES = Object.freeze(Object.fromEntries(menuLaunchers().map((l) => [l.id, menuLauncher(LAUNCHER_APPS.get(l.id))])));
