/**
 * Pending round-end damage (12.19, core p. 212): a spell's Rank die that lands at the end of the round is stamped on each
 * damaged target as an entry of the actor flag `pendingRoundDamage`; a stage of `triggerRoundEndEffects` applies the due
 * entries and clears them, and a combat deleted before its round ends drops its entries (they are not dealt).
 * This file owns the flag: every read and write goes through these accessors.
 *
 * Entry: `{ id, amount, damageType, ignoreDR, combatId, round, source, attackerUuid }`.
 */
import { readFlag, writeFlag, clearFlag } from '../../utils/flags.mjs';
import { combatantActor } from '../combat/combatants.mjs';

const PENDING_ROUND_DAMAGE_FLAG = 'pendingRoundDamage';

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * One stored entry as it is trusted: a string `id`, a whole `amount` of 0 or more, a string `damageType` and `combatId`
 * and a finite `round`; anything else is dropped (Principle 4).
 * @returns {object|null}
 */
function sanitisedEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const amount = typeof raw.amount === 'number' ? Math.floor(raw.amount) : NaN;
  const round = typeof raw.round === 'number' ? raw.round : NaN;
  const id = text(raw.id);
  const damageType = text(raw.damageType);
  const combatId = text(raw.combatId);
  if (!id || !damageType || !combatId || !Number.isFinite(amount) || amount < 0 || !Number.isFinite(round)) return null;
  return {
    id, amount, damageType, combatId, round,
    ignoreDR: raw.ignoreDR === true,
    source: text(raw.source),
    attackerUuid: text(raw.attackerUuid)
  };
}

/**
 * The actor's pending round-end entries, sanitised.
 * @param {object} actor
 * @returns {object[]} [] when the flag is absent or not a list
 */
function readPendingRoundDamage(actor) {
  const raw = readFlag(actor, PENDING_ROUND_DAMAGE_FLAG);
  return Array.isArray(raw) ? raw.map(sanitisedEntry).filter(Boolean) : [];
}

/** Store a list, removing the flag when it is empty. */
function storePending(actor, list) {
  return list.length ? writeFlag(actor, PENDING_ROUND_DAMAGE_FLAG, list) : clearFlag(actor, PENDING_ROUND_DAMAGE_FLAG);
}

/** Whether a combat of this id still exists (a world with no combat list reads every id as live). */
function combatExists(id) {
  const combats = globalThis.game?.combats;
  return typeof combats?.get !== 'function' || Boolean(combats.get(id));
}

/**
 * Stamp one entry on a target. An entry whose combat no longer exists is dropped as the list is written.
 * @param {object} actor
 * @param {{ amount: number, damageType: string, ignoreDR?: boolean, combatId: string, round: number, source?: string, attackerUuid?: string }} entry
 * @returns {Promise<object|null>} the stored entry, null when it was not valid
 */
export async function addPendingRoundDamage(actor, entry) {
  const stored = sanitisedEntry({ ...entry, id: entry?.id || foundry.utils.randomID() });
  if (!stored) return null;
  const list = readPendingRoundDamage(actor).filter((e) => combatExists(e.combatId));
  await storePending(actor, [...list, stored]);
  return stored;
}

/**
 * Take the entries of a combat that are due at the end of `round` (stamped in that round or an earlier one): they are
 * written back out of the list and returned. Entries of other combats and of later rounds stay.
 * @param {object} actor
 * @param {{ combatId: string, round: number }} due
 * @returns {Promise<object[]>}
 */
export async function takePendingRoundDamage(actor, { combatId, round }) {
  const all = readPendingRoundDamage(actor);
  const taken = all.filter((e) => e.combatId === combatId && e.round <= round);
  if (!taken.length) return [];
  await storePending(actor, all.filter((e) => !taken.includes(e)));
  return taken;
}

/**
 * A combat ended before its round did (Question 3790 b): its pending entries are dropped from every combatant's actor,
 * not dealt, and no card is posted. Entries of other combats stay.
 * @param {object} combat the deleted combat
 * @returns {Promise<void>}
 */
export async function dropPendingRoundDamage(combat) {
  for (const c of Array.from(combat?.combatants ?? [])) {
    const actor = combatantActor(c);
    if (!actor) continue;
    const all = readPendingRoundDamage(actor);
    const kept = all.filter((e) => e.combatId !== combat.id);
    if (kept.length !== all.length) await storePending(actor, kept);
  }
}
