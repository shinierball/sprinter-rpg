/**
 * Sprinter RPG: the Tools sidebar tab. Every window with a launcher, by group, one click from anywhere; the tab and
 * its pop-out read `toolGroups()` of the launcher registry, so a window is added in one place.
 */
import { SYSTEM_PATH } from '../constants.mjs';
import { HandlebarsApplicationMixin } from '../compat.mjs';
import { toolGroups } from '../data/launchers.mjs';
import { openLauncher } from './launcher-apps.mjs';

const AbstractSidebarTab = globalThis.foundry?.applications?.sidebar?.AbstractSidebarTab ?? class {};

export class COGToolsTab extends HandlebarsApplicationMixin(AbstractSidebarTab) {
  /** The element id and `ui` key of the tab. */
  static tabName = 'cogTools';

  static DEFAULT_OPTIONS = {
    classes: ['cog-tools-tab'],
    actions: { openLauncher: COGToolsTab.#onOpenLauncher }
  };

  static PARTS = {
    tools: { template: `${SYSTEM_PATH}/templates/sidebar/tools-tab.hbs`, scrollable: [''] }
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.groups = toolGroups({ isGM: Boolean(globalThis.game?.user?.isGM) });
    return context;
  }

  /** A cell: the window of its registry entry; the Combat Simulator opens on the viewed combat. */
  static #onOpenLauncher(event, target) {
    const id = target.dataset.launcher;
    return openLauncher(id, id === 'combat-simulator' ? { combat: globalThis.ui?.combat?.viewed ?? null } : {});
  }
}
