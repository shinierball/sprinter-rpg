/**
 * Small-screen mode: a phone-sized browser shows the HUD-free play page. This module is the pure decision plus the one
 * piece of per-page-load state the HUD rule reads.
 */
export const SMALL_SCREEN_SETTING = 'smallScreen';
export const SMALL_SCREEN_MODES = Object.freeze({ AUTO: 'auto', ON: 'on', OFF: 'off' });
/** CSS px: a viewport whose shorter side is under this is a phone. */
const SMALL_SCREEN_SHORT_SIDE = 600;

/**
 * Pure. Whether the mode is wanted. A choice that is not one of the three modes reads as Auto; Auto never turns the mode
 * on for a GM and turns it on when the viewport's shorter side is under SMALL_SCREEN_SHORT_SIDE.
 * @param {{ choice: string, viewport: { width: number, height: number }, isGM: boolean }} input
 */
export function smallScreenWanted({ choice, viewport, isGM }) {
  if (choice === SMALL_SCREEN_MODES.ON) return true;
  if (choice === SMALL_SCREEN_MODES.OFF) return false;
  if (isGM) return false;
  const shortSide = Math.min(Number(viewport?.width), Number(viewport?.height));
  return Number.isFinite(shortSide) && shortSide < SMALL_SCREEN_SHORT_SIDE;
}

let active = false;

/** Decided once at ready; false until then. */
export function isSmallScreenActive() {
  return active;
}

export function setSmallScreenActive(on) {
  active = Boolean(on);
}

/**
 * Pure. The rectangle a docked sheet requests: the viewport left of the collapsed sidebar's tab strip. When the strip's
 * left edge is missing, not positive or beyond the viewport, the sheet takes the viewport's full width.
 * @param {{ viewport: { width: number, height: number }, sidebarLeft?: number }} input
 */
export function dockedRect({ viewport, sidebarLeft }) {
  const { width, height } = viewport;
  const usable = Number.isFinite(sidebarLeft) && sidebarLeft > 0 && sidebarLeft <= width;
  return { left: 0, top: 0, width: usable ? sidebarLeft : width, height };
}
