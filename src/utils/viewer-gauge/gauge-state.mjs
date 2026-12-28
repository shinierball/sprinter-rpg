/**
 * Where the viewer gauge's value lives. Three world settings (level, Live, top)
 * so a change reaches every client; each `onChange` fires `cogViewerGaugeChanged` and the HUD (10.98b) re-renders on it.
 * New keys with defaults only: no migration.
 */
import { SYSTEM_ID } from '../../constants.mjs';
import { clampLevel, clampTop, VIEWER_GAUGE_MIN, DEFAULT_VIEWER_GAUGE_TOP } from './gauge-scale.mjs';

export const VIEWER_GAUGE_LEVEL_SETTING = 'viewerGaugeLevel';
export const VIEWER_GAUGE_LIVE_SETTING = 'viewerGaugeLive';
export const VIEWER_GAUGE_TOP_SETTING = 'viewerGaugeTop';
export const VIEWER_GAUGE_CHANGED_HOOK = 'cogViewerGaugeChanged';

function readSetting(key) {
  try {
    return globalThis.game?.settings?.get?.(SYSTEM_ID, key);
  } catch {
    return undefined; // not registered yet
  }
}

/** @returns {{ level: number, live: boolean, top: string }} a missing or throwing store reads as the defaults. */
export function getViewerGauge() {
  return {
    level: clampLevel(readSetting(VIEWER_GAUGE_LEVEL_SETTING) ?? VIEWER_GAUGE_MIN),
    live: readSetting(VIEWER_GAUGE_LIVE_SETTING) === true,
    top: clampTop(readSetting(VIEWER_GAUGE_TOP_SETTING) ?? DEFAULT_VIEWER_GAUGE_TOP)
  };
}

let warnedGmOnly = false;
function refuseNonGM() {
  if (warnedGmOnly) return;
  warnedGmOnly = true;
  globalThis.ui?.notifications?.warn?.(globalThis.game?.i18n?.localize?.('COG.ViewerGauge.GmOnly') ?? 'COG.ViewerGauge.GmOnly');
}

/** Write one setting only when it changes, so an unchanged key fires no `onChange` on every client. */
async function writeChanged(key, value, current) {
  if (value !== current) await globalThis.game.settings.set(SYSTEM_ID, key, value);
}

/**
 * GM only: a player gets one warning and no write. Sets the level (clamped) and, when `live` is given, the Live switch.
 * @returns {Promise<{ level: number, live: boolean, top: string }>} the stored state
 */
export async function setViewerGauge(level, { live } = {}) {
  if (globalThis.game?.user?.isGM === false) {
    refuseNonGM();
    return getViewerGauge();
  }
  const before = getViewerGauge();
  await writeChanged(VIEWER_GAUGE_LEVEL_SETTING, clampLevel(level), before.level);
  if (live !== undefined) await writeChanged(VIEWER_GAUGE_LIVE_SETTING, Boolean(live), before.live);
  return getViewerGauge();
}

export async function setViewerGaugeLive(on) {
  if (globalThis.game?.user?.isGM === false) {
    refuseNonGM();
    return getViewerGauge();
  }
  await writeChanged(VIEWER_GAUGE_LIVE_SETTING, Boolean(on), getViewerGauge().live);
  return getViewerGauge();
}

/** The `onChange` of the three world settings: tell this client's HUD. */
export function onViewerGaugeSettingChange() {
  globalThis.Hooks?.callAll?.(VIEWER_GAUGE_CHANGED_HOOK, getViewerGauge());
}
