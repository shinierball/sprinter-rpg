/**
 * Combat and combatant lookups shared by the combat modules: find a combat or combatant by id, which side a
 * combatant is on, and who may write the Combat (GM only) or a combatant (its actor's owners too).
 */

import { isMobSide } from '../../utils/combat/combat-sides.mjs';

/** Combat documents are GM-writable only; true when this client may write them directly. */
export function isCombatWriter() {
  const user = globalThis.game?.user;
  return !user || Boolean(user.isGM);
}

/**
 * True when this client may update the combatant document itself (the user owns its actor, or is the GM).
 * Foundry lets an owner write their own combatant's flags; only the parent Combat is GM-only.
 */
export function canWriteCombatant(c) {
  const user = globalThis.game?.user;
  if (!user || !c) return false;
  if (user.isGM) return true;
  if (typeof c.canUserModify === 'function') return Boolean(c.canUserModify(user, 'update'));
  if (typeof c.actor?.testUserPermission === 'function') return Boolean(c.actor.testUserPermission(user, 'OWNER'));
  return Boolean(c.isOwner ?? c.actor?.isOwner);
}

/**
 * May this user change a combatant's action tracking (pips, counter, picker)? A GM may; a player needs
 * ownership of the combatant's actor.
 * @param {object|null} combatant
 * @param {object|null} [user]
 * @returns {boolean}
 */
export function canEditCombatantActions(combatant, user = globalThis.game?.user) {
  if (!user || user.isGM) return true;
  if (!combatant) return false;
  if (typeof combatant.isOwner === 'boolean') return combatant.isOwner;
  const actor = combatant.actor ?? globalThis.game?.actors?.get?.(combatant.actorId);
  return Boolean(actor?.testUserPermission?.(user, 'OWNER'));
}

export function findCombatById(id) {
  const combats = globalThis.game?.combats;
  if (!combats || !id) return null;
  if (typeof combats.get === 'function') return combats.get(id) || null;
  return (Array.isArray(combats) ? combats : Array.from(combats)).find(c => c?.id === id) || null;
}

/** A relayed request names a combatant (`combatId`, `combatantId`): true when `user` is a GM or owns that combatant's actor. */
export function ownsRelayedCombatant(payload, user) {
  const combat = findCombatById(payload?.combatId);
  const c = (combat?.combatants || []).find(con => con.id === payload?.combatantId);
  const actor = c?.actor;
  if (!actor) return false;
  return Boolean(user?.isGM || actor.testUserPermission?.(user, 'OWNER'));
}

export function findCombatant(combat, combatantOrId) {
  const id = typeof combatantOrId === 'string' ? combatantOrId : combatantOrId?.id;
  return (combat?.combatants || []).find(con => con?.id === id) || null;
}

/**
 * Whether `combatant` is `actor`'s own. The same actor, or the same uuid, always is. An unlinked token actor (`isToken`)
 * shares its world actor's id with every sibling token, so it matches by its token id only; any other actor (a crawler, pet
 * or mercenary, or a world actor) matches by actor id.
 */
export function isCombatantOfActor(combatant, actor) {
  if (!combatant || !actor) return false;
  if (combatant.actor === actor) return true;
  if (combatant.actor?.uuid && combatant.actor.uuid === actor.uuid) return true;
  if (actor.isToken) return Boolean(actor.token?.id) && combatant.tokenId === actor.token.id;
  return Boolean(actor.id) && (combatant.actorId === actor.id || combatant.actor?.id === actor.id);
}

/** The combatant of `actor` in `combat` (see `isCombatantOfActor`: an unlinked token actor never gets a sibling's). */
export function combatantOfActor(combat, actor) {
  if (!combat || !actor) return null;
  const list = Array.from(combat.combatants?.values?.() ?? combat.combatants ?? []);
  return list.find(c => isCombatantOfActor(c, actor)) ?? null;
}

/**
 * The actor a combatant stands for. `Combatant#actor` is the token's own actor (an unlinked token's synthetic actor);
 * when it is missing the world actor of `actorId` stands in (Foundry's own getter does the same once the token is
 * gone). That stand-in is right for a read and for a linked actor, but an unlinked token's world actor is not the
 * combatant: a combatant whose token is gone and whose world actor is not token-linked has no actor, so no write
 * lands on the world actor.
 * @param {object|null|undefined} combatant
 * @returns {Actor|null}
 */
export function combatantActor(combatant) {
  const own = combatant?.actor || null;
  const world = () => (globalThis.game?.actors?.get ? globalThis.game.actors.get(combatant?.actorId) : null);
  const actor = own || world();
  if (!actor || !combatant) return actor ?? null;
  const tokenGone = Boolean(combatant.tokenId) && !combatant.token;
  if (tokenGone && !actor.isToken && actor.prototypeToken?.actorLink !== true) return null;
  return actor;
}

/**
 * Determine if a combatant belongs to the Mob side (NPCs / Hostiles)
 * or the Crawler side (Crawlers, companion pets, allied vehicles).
 * @param {Combatant} combatant
 * @returns {boolean}
 */
export function isMobCombatant(combatant) {
  if (!combatant) return true;
  const actor = combatantActor(combatant);
  return isMobSide({ actor, token: combatant.token });
}

/**
 * The combat an actor's cooldowns count rounds in: `game.combat` once it has started (`round >= 1`) and `actor` is
 * one of its combatants (any actor when none is given). Round 0 (created, not started) is not running.
 * @returns {{ id: string, round: number }|null}
 */
export function activeCombatFor(actor) {
  const combat = globalThis.game?.combat;
  if (!combat || !(Number(combat.round) >= 1)) return null;
  if (actor && !combatantOfActor(combat, actor)) return null;
  return { id: combat.id, round: Number(combat.round) };
}

/**
 * Whether `actor` is a combatant of any started combat in the world (`round >= 1`), not only the viewed `game.combat`.
 * The clock sweep runs on the active GM's client, whose viewed combat may be another scene's (12.30f).
 * @returns {boolean}
 */
export function inRunningCombat(actor) {
  if (activeCombatFor(actor)) return true;
  for (const combat of globalThis.game?.combats ?? []) {
    if (Number(combat?.round) >= 1 && combatantOfActor(combat, actor)) return true;
  }
  return false;
}
