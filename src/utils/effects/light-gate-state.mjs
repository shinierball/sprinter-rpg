/**
 * What the light has done to a light-gated debuff. The sync pauses a debuff when its bearer leaves the gate's bands and
 * unpauses it when the bearer returns, writing only at the crossing. A flag on the debuff, `lightSync`, records the last verdict
 * it acted on (`open`) and whether it set the pause itself (`paused`), so it never lifts a pause somebody else made.
 * Pure: the document writes live in `documents/actor/light-gate-sync.mjs`.
 */
import { flagPath, readFlag, withoutFlags } from '../flags.mjs';
import { LIGHT_GATES, lightGateOpen } from '../attack/situation-marks.mjs';
import { pausedByOf } from '../character/overlay-state.mjs';

const KEY = 'lightSync';

/** The update option the sync's own writes carry, so its triggers can tell them from a hand change. */
export const LIGHT_SYNC_OPTION = 'cogLightSync';

/** The debuff's light mark, sanitised: `{ open, paused }`, or null when absent or not that shape. */
function lightSyncOf(item) {
  const raw = readFlag(item, KEY);
  if (!raw || typeof raw !== 'object' || typeof raw.open !== 'boolean' || typeof raw.paused !== 'boolean') return null;
  return { open: raw.open, paused: raw.paused };
}

/** Whether the light is what paused this debuff (it is paused and the sync set that pause). */
export function pausedByLight(item) {
  return item?.system?.paused === true && lightSyncOf(item)?.paused === true;
}

/** The debuff's gate when it names a known one, else ''. */
export const knownLightGate = (item) => (Object.hasOwn(LIGHT_GATES, item?.system?.lightGate) ? item.system.lightGate : '');

/**
 * The item update a crossing of the gate's edge calls for, or null. A missing mark reads as open and unset by the sync,
 * so the first sweep writes only for a bearer outside the gate. A null band, an unknown gate and a debuff an affliction
 * owns (`pausedBy`) are left alone. Closing pauses a debuff that is not paused; one already paused only gets the mark.
 * Opening unpauses it only when the mark says the sync paused it.
 * @param {object} item the debuff
 * @param {'bright'|'dim'|'dark'|null} band the bearer's band
 * @returns {object|null} `{ _id, 'system.paused'?, [flag]: { open, paused } }`
 */
export function lightSyncUpdate(item, band) {
  const gate = knownLightGate(item);
  if (!gate || !band || pausedByOf(item)) return null;
  const mark = lightSyncOf(item) ?? { open: true, paused: false };
  const open = lightGateOpen(gate, band);
  if (open === mark.open) return null;
  const id = item._id ?? item.id;
  if (!open) {
    const pause = item.system?.paused !== true;
    return { _id: id, ...(pause ? { 'system.paused': true } : {}), [flagPath(KEY)]: { open: false, paused: pause } };
  }
  return { _id: id, ...(mark.paused ? { 'system.paused': false } : {}), [flagPath(KEY)]: { open: true, paused: false } };
}

/**
 * The update that takes a pause back from the light after a hand change (the sync no longer claims it), or null when the
 * light holds no claim. The kept `open` verdict stays, so the next crossing, not this write, decides what happens next.
 */
export function lightClaimRelease(item) {
  const mark = lightSyncOf(item);
  if (!mark?.paused) return null;
  return { _id: item._id ?? item.id, [flagPath(KEY)]: { open: mark.open, paused: false } };
}

/**
 * Creation data for a copy of a debuff: without the light mark, and unpaused when the mark said the light paused it, so a
 * copy never arrives paused by a light it is not standing in. A copy of `data`.
 */
export function withoutLightSync(data) {
  const claimed = readFlag(data, KEY)?.paused === true;
  const next = withoutFlags(data, [KEY]);
  return claimed ? { ...next, system: { ...(next.system ?? {}), paused: false } } : next;
}

/** The update fields that drop the light's claim on a trait an affliction takes over: the mark reads open and unset, as when absent. */
export const lightClaimCleared = () => ({ [flagPath(KEY)]: { open: true, paused: false } });
