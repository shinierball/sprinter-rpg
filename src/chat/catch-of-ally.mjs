import { findCatchOf } from '../utils/combat/catcher.mjs';
import { resolveActorByUuid } from '../utils/actor-uuid.mjs';
import { isAuthoredByGmOrOwnerOf } from './chat-relay.mjs';

/**
 * The catch a Catcher made of `allyUuid`'s hit on an attack, read from the trusted
 * interrupt cards in the chat log (authored by the GM or by an owner of the catcher). The ally takes nothing of a caught hit,
 * so its Evade Injury is not counted and a hand-applied hit is skipped.
 * @param {string} attackMessageId
 * @param {string} allyUuid the ally whose hit was caught
 * @param {{ declaration?: object|null, messages?: Array<object>|{ contents: object[] } }} [options] `declaration`: the attack's declaration, when it has one
 * @returns {ReturnType<typeof findCatchOf>}
 */
export function catchOfAllyHit(attackMessageId, allyUuid, { declaration = null, messages = globalThis.game?.messages } = {}) {
  return findCatchOf(messages, {
    attackMessageId, fromUuid: allyUuid, declaration,
    isTrusted: (message, record) => isAuthoredByGmOrOwnerOf(message, resolveActorByUuid(record.toUuid))
  });
}
