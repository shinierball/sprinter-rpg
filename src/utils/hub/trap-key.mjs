/**
 * src/utils/hub/trap-key.mjs
 * The key that says "this Region is the hub's trap row" (10.95 D6, D6.1). Written on a trap Region as the `HUB_TRAP_FLAG` flag
 * (through `withFlags`, read through `readFlag`: rail 12) so a scenario run, and 10.94's map recipe, never place a second one.
 */

/** The Region flag holding a hub trap row's key. */
export const HUB_TRAP_FLAG = 'hubTrap';

/** `<hub tag>#<trap row id>`, e.g. `neighborhood.night-market#r1`; stable across renames and item edits. */
export function hubTrapKey(hubTag, rowId) {
  return `${hubTag}#${rowId}`;
}
