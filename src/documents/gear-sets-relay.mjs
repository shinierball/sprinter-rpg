/**
 * The write path of the world's gear sets (the `gearSets` setting). Anyone who may create items edits the shared definitions
 * (Question G14 (a)), but a world setting is GM-only to write, so a player's change goes through the GM relay: socketlib
 * runs `apply` on the active GM's client with the caller's id taken from the socket envelope, and `authorize` asks whether
 * that user may create items and whether the request is well formed. Each stored entry is the definition plus `editedBy`,
 * the id of the user who saved it last.
 */
import { SYSTEM_ID } from '../constants.mjs';
import { GEAR_SETS_SETTING, gearSetDefProblem, normalizeGearSetDef, worldGearSets } from '../data/rules/gear-sets.mjs';
import { registerRelayAction, requestRelay } from '../utils/gm-relay.mjs';
import { userCanCreateItems } from './item/item-create-permission.mjs';

const GEAR_SETS_RELAY = 'gearSets.write';

/** The operations a request names: save a definition (create or replace), or take a world entry out (delete; revert is the same for a shipped set's replacement). */
const OPS = Object.freeze(['upsert', 'delete', 'revert']);

registerRelayAction(GEAR_SETS_RELAY, {
  authorize(payload, user) {
    if (!userCanCreateItems(user) || !OPS.includes(payload?.op)) return false;
    if (payload.op === 'upsert') return !gearSetDefProblem(payload.set);
    return typeof payload.set?.id === 'string' && payload.set.id.length > 0;
  },
  async apply(payload, user) {
    // A GM writes directly (no `authorize`), so the shape is checked here too.
    const problem = payload?.op === 'upsert' ? gearSetDefProblem(payload.set) : '';
    if (problem) throw new Error(`Sprinter RPG | gear set not saved: ${problem}.`);
    const others = worldGearSets().filter((entry) => entry.id !== payload.set.id);
    const next = payload.op === 'upsert'
      ? [...others, { ...normalizeGearSetDef(payload.set), editedBy: String(user?.id ?? '') }]
      : others;
    await globalThis.game.settings.set(SYSTEM_ID, GEAR_SETS_SETTING, next);
  }
});

/**
 * Save or remove one world gear set: written directly by a GM, through the relay for a player.
 * @param {'upsert'|'delete'|'revert'} op
 * @param {object} set the definition (`upsert`), or `{ id }`
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
export function writeGearSet(op, set) {
  return requestRelay(GEAR_SETS_RELAY, { op, set });
}
