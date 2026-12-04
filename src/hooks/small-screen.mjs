/**
 * Small-screen mode at start-up: decides the mode once per page load and hides the crawler HUD while it is on.
 */
import { localiseKey } from '../utils/lang-text.mjs';
import { readSetting } from '../utils/ui/read-setting.mjs';
import { SMALL_SCREEN_SETTING, smallScreenWanted, setSmallScreenActive, isSmallScreenActive } from '../utils/ui/small-screen.mjs';
import { refreshHudVisibility } from '../utils/effects/hud-visibility.mjs';
import { refitDockedSheets, setDockedSheetsMinimised } from '../sheets/page-zero/window.mjs';

/** Milliseconds a window resize settles before the docked sheet is refitted. */
const RESIZE_DEBOUNCE_MS = 150;

/** Decide the mode from the setting, the window size and the role, then apply the HUD classes. */
export function applySmallScreenAtReady() {
  const on = smallScreenWanted({
    choice: readSetting(SMALL_SCREEN_SETTING),
    viewport: { width: globalThis.innerWidth, height: globalThis.innerHeight },
    isGM: Boolean(globalThis.game?.user?.isGM)
  });
  setSmallScreenActive(on);
  refreshHudVisibility();
  if (on) dockCharacter();
  return on;
}

/** Collapse the sidebar, open the user's character docked, and refit the sheet when the window is resized. */
function dockCharacter() {
  globalThis.ui?.sidebar?.collapse?.();
  const character = globalThis.game?.user?.character;
  if (character) character.sheet?.render?.({ force: true });
  else if (!globalThis.game?.user?.isGM) globalThis.ui?.notifications?.info?.(localiseKey('COG.SmallScreen.NoCharacter'));
  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('resize', foundry.utils.debounce(() => refitDockedSheets(), RESIZE_DEBOUNCE_MS));
  }
}

/** Is this click on the sidebar tab that is already the active one, with the sidebar open? Pure on what the click and the sidebar say. */
function isActiveTabTap(target, sidebar) {
  const button = target?.closest?.('[data-action="tab"][data-tab]');
  if (!button || sidebar?.expanded !== true) return false;
  return button.dataset?.tab === sidebar.tabGroups?.primary;
}

/**
 * Small-screen mode: tapping the active tab again collapses the sidebar, which brings the docked sheet back.
 * The click stops here: core's own tab handler for the same click would otherwise re-expand the sidebar.
 */
function collapseOnActiveTabTap(event) {
  if (!isSmallScreenActive() || !isActiveTabTap(event.target, globalThis.ui?.sidebar)) return;
  event.stopImmediatePropagation?.();
  event.preventDefault?.();
  globalThis.ui.sidebar.collapse?.();
}

export function registerSmallScreenHooks() {
  // Capture phase: the tab is judged before core Foundry's own handler changes it.
  globalThis.document?.addEventListener?.('click', collapseOnActiveTabTap, true);
  // Opening the sidebar (a tap on a tab) minimises the docked sheet; collapsing it brings the sheet back.
  Hooks.on('collapseSidebar', (sidebar, collapsed) => {
    return isSmallScreenActive() ? setDockedSheetsMinimised(!collapsed) : undefined;
  });
}
