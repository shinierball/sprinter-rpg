/**
 * Page 0's window: the tab strip collapses while it shows, it has a size of its own per user, and a sheet can open on it.
 * For an actor not offered page 0 (`pageZeroOffered`) every function does nothing.
 *
 * Foundry does not remember a sheet's size between sessions, and `ApplicationV2#_updatePosition` already clamps any
 * requested size and position to the viewport, so the page 0 size is kept in a client setting and requested through
 * `setPosition`; `_onPosition` is the one hook that sees a resize (a drag also reaches it, with the size unchanged).
 */
import { PAGE_ZERO_PART_ID } from './context.mjs';
import { pageZeroOffered } from './blocks.mjs';
import { openApplications } from '../../compat.mjs';
import { isSmallScreenActive, dockedRect } from '../../utils/ui/small-screen.mjs';
import { opensOnPageZero, readPageZeroSize, savePageZeroSize } from '../../utils/ui/page-zero-window.mjs';

/** Set on the sheet window while page 0 is the active tab; the stylesheet hides the tab strip under it. */
const PAGE_ZERO_WINDOW_CLASS = 'cog-p0-window';

const GROUP = 'primary';

/** The tab a sheet shows first: page 0 for a user whose setting says so, otherwise the TABS default. */
export function pageZeroInitialTab(sheet, fallback) {
  return pageZeroOffered(sheet.actor) && opensOnPageZero() ? PAGE_ZERO_PART_ID : fallback;
}

const isPageZeroActive = (sheet) => pageZeroOffered(sheet.actor) && (sheet.tabGroups?.[GROUP] ?? pageZeroInitialTab(sheet)) === PAGE_ZERO_PART_ID;

/** In small-screen mode the user's assigned character's sheet is docked: it fills the screen left of the sidebar's tab strip. */
const isDockedSheet = (sheet) => isSmallScreenActive() && pageZeroOffered(sheet.actor)
  && sheet.actor?.id != null && sheet.actor.id === globalThis.game?.user?.character?.id;

/** The docked rectangle for the viewport as it is now, measured against the sidebar's tab strip. */
function currentDockedRect() {
  const viewport = { width: globalThis.innerWidth, height: globalThis.innerHeight };
  const sidebarLeft = globalThis.ui?.sidebar?.element?.getBoundingClientRect?.().left;
  return dockedRect({ viewport, sidebarLeft });
}

/** Request a rectangle without the request being taken for the user's resize. */
function requestRect(sheet, rect) {
  const s = state(sheet);
  s.applying = true;
  try {
    sheet.setPosition(rect);
  } finally {
    s.applying = false;
  }
}

const optionSize = (sheet) => ({ width: sheet.options.position.width, height: sheet.options.position.height });

function state(sheet) {
  sheet._pageZeroWindow ??= { fullSize: null, applying: false, firstPosition: false };
  return sheet._pageZeroWindow;
}

/** Request a size; `applying` keeps `onPageZeroPosition` from taking our own request for the user's resize. */
function requestSize(sheet, size) {
  const s = state(sheet);
  s.applying = true;
  try {
    sheet.setPosition({ width: size.width, height: size.height });
  } finally {
    s.applying = false;
  }
}

/** Before the first render: a sheet opening on page 0 opens at the page 0 size (Foundry applies `options.position` after the render). */
export function configurePageZeroOpening(sheet, options) {
  if (!options?.isFirstRender || !pageZeroOffered(sheet.actor)) return;
  const s = state(sheet);
  s.fullSize = optionSize(sheet);
  // Foundry seeds the active tab from the static TABS before any render, so the opening tab is set here, not by `initial`.
  const docked = isDockedSheet(sheet);
  if (docked || opensOnPageZero()) sheet.tabGroups[GROUP] = PAGE_ZERO_PART_ID;
  if (docked) {
    if (options.position) Object.assign(options.position, currentDockedRect());
    return;
  }
  if (!isPageZeroActive(sheet) || !options.position) return;
  Object.assign(options.position, readPageZeroSize());
  s.firstPosition = true;
}

/** After a render: the window class follows the active tab. */
export function syncPageZeroWindowClass(sheet) {
  sheet.element?.classList?.toggle(PAGE_ZERO_WINDOW_CLASS, isPageZeroActive(sheet));
}

/** After the primary tab changed from `before`: update the class and swap between the page 0 size and the full sheet size. */
export function onPageZeroTabChange(sheet, before) {
  if (!pageZeroOffered(sheet.actor)) return;
  syncPageZeroWindowClass(sheet);
  if (isDockedSheet(sheet)) return requestRect(sheet, currentDockedRect());
  const wasZero = before === PAGE_ZERO_PART_ID;
  const nowZero = isPageZeroActive(sheet);
  if (wasZero === nowZero) return;
  requestSize(sheet, nowZero ? readPageZeroSize() : state(sheet).fullSize ?? optionSize(sheet));
}

/** A position change: on page 0 the size is remembered for the user, on any other tab it is the full sheet's size. */
export function onPageZeroPosition(sheet, position) {
  if (!pageZeroOffered(sheet.actor) || isDockedSheet(sheet)) return;
  const s = state(sheet);
  if (s.applying) return;
  if (s.firstPosition) {
    // The size Foundry applied at the end of the first render is ours, clamped to the viewport; not a resize.
    s.firstPosition = false;
    return;
  }
  const size = { width: position?.width, height: position?.height };
  if (!(size.width > 0) || !(size.height > 0)) return;
  if (isPageZeroActive(sheet)) savePageZeroSize(size);
  else s.fullSize = size;
}

const dockedSheets = () => openApplications().filter(isDockedSheet);

/** Request the docked rectangle on every open docked sheet (the window was resized or rotated, or the sidebar collapsed). */
export function refitDockedSheets() {
  const rect = currentDockedRect();
  for (const sheet of dockedSheets()) requestRect(sheet, rect);
}

/** Longest the sidebar's slide is waited for before the sheet is refitted anyway. */
const SIDEBAR_SETTLE_MS = 600;

/** Resolves when the sidebar's collapse transition ends (or after `SIDEBAR_SETTLE_MS`): its edge is only readable then. */
function sidebarSettled() {
  const element = globalThis.ui?.sidebar?.element;
  if (typeof element?.addEventListener !== 'function') return Promise.resolve();
  return new Promise((resolve) => {
    let timer;
    const done = () => {
      clearTimeout(timer);
      element.removeEventListener?.('transitionend', done);
      resolve();
    };
    element.addEventListener('transitionend', done);
    timer = setTimeout(done, SIDEBAR_SETTLE_MS);
    timer.unref?.();
  });
}

/** Minimise every open docked sheet, or restore it and refit it once the sidebar has finished collapsing. */
export async function setDockedSheetsMinimised(minimised) {
  for (const sheet of dockedSheets()) {
    if (minimised) await sheet.minimize?.();
    else await sheet.maximize?.();
  }
  if (minimised) return;
  // The strip's left edge is still moving while the sidebar slides: refit after it stops.
  await sidebarSettled();
  refitDockedSheets();
}
