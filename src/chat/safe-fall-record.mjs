/**
 * The record a fall card keeps of a Safe Fall (`{ label, by }`, a message flag). The one module that spells its key: the action
 * that writes it (`actions/safe-fall.mjs`) and the render hook that draws it (`render/safe-fall-record.mjs`) go through these.
 * Display only: nothing reads authority from it.
 */
import { flagPath, readFlag } from '../utils/flags.mjs';

const SAFE_FALL_FLAG = 'safeFall';
const MAX_LABEL = 120;

/** The card's record, or null when the fall was not resolved by Safe Fall. */
export function getSafeFall(message) {
  const raw = readFlag(message, SAFE_FALL_FLAG);
  if (!raw || typeof raw !== 'object') return null;
  return { label: String(raw.label ?? '').slice(0, MAX_LABEL), by: String(raw.by ?? '') };
}

/** The message update that records the choice. */
export function safeFallUpdate({ label, by }) {
  return { [flagPath(SAFE_FALL_FLAG)]: { label: String(label ?? '').slice(0, MAX_LABEL), by: String(by ?? '') } };
}
