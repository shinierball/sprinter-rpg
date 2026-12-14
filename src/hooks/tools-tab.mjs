/**
 * Registers the Tools sidebar tab. Foundry v14 has no registration API: a tab is a class in `CONFIG.ui` plus a
 * descriptor in `Sidebar.TABS`, both set before `initializeUI` (the `setup` hook runs just before it).
 */
import { COGToolsTab } from '../apps/tools-tab.mjs';

const TAB_ID = 'cogTools';
const TAB_DESCRIPTOR = Object.freeze({ tooltip: 'COG.Tools.Tab', icon: 'fa-solid fa-toolbox' });

/**
 * Add the Tools tab right after Items. If Foundry's `TABS` is not the plain object holding `items` this expects, warn
 * once and register nothing (the windows stay reachable from Configure Settings, macros and the public openers).
 * @param {object} [config] `CONFIG`
 */
export function registerToolsTab(config = globalThis.CONFIG) {
  const sidebar = config?.ui?.sidebar;
  const tabs = sidebar?.TABS;
  if (tabs?.[TAB_ID]) return;
  if (!tabs || typeof tabs !== 'object' || !('items' in tabs)) {
    console.warn("Sprinter RPG | Foundry's Sidebar.TABS has an unexpected shape; the Tools tab is not registered.");
    return;
  }
  config.ui[TAB_ID] = COGToolsTab;
  const next = {};
  for (const [key, value] of Object.entries(tabs)) {
    next[key] = value;
    if (key === 'items') next[TAB_ID] = { ...TAB_DESCRIPTOR };
  }
  sidebar.TABS = next;
}
