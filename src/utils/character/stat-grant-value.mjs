/** The number a fixed `stat` grant row adds: its own `value`, or the Floor Number when it reads `valueFrom: 'floor'`. */
import { getCurrentFloor } from '../floor/current-floor.mjs';

/**
 * The Floor a derivation reads once per pass for its stat rows: the current Floor.
 * @returns {number}
 */
export function statGrantFloor() {
  return getCurrentFloor();
}

/**
 * @param {{ value?: number, valueFrom?: string }} grant a fixed stat row
 * @param {{ floor?: number|null }} [ctx] `floor` from {@link statGrantFloor}; null/absent reads the row's `value`
 * @returns {number}
 */
export function statGrantValue(grant, { floor = null } = {}) {
  if (grant && grant.valueFrom === 'floor' && floor !== null && floor !== undefined) return Number(floor) || 0;
  return Number(grant && grant.value) || 0;
}
