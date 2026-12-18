import { findTokenByActorUuid, resolveActorByUuid } from '../../utils/actor-uuid.mjs';

/**
 * The card's targets with the recipient first: the user's targets if any; else, when the card names an actor, its token
 * if on the scene, else the actor itself (the controlled tokens are never consulted); the controlled tokens only when the
 * card names no recipient. Each actor appears once, by `actor.uuid` (unlinked token actors are distinct).
 * @param {string} [targetUuid] actor UUID from the card's data-target-uuid
 * @returns {Actor[]}
 */
export function resolveTargetActors(targetUuid) {
  let tokens = Array.from(game.user?.targets || []).filter(t => t.actor);
  let actors = tokens.map(t => t.actor);
  if (!actors.length && targetUuid) {
    const found = canvas?.tokens?.placeables ? findTokenByActorUuid(canvas.tokens.placeables, targetUuid) : null;
    const recipient = found?.actor ?? resolveActorByUuid(targetUuid);
    actors = recipient ? [recipient] : [];
  } else if (!actors.length) {
    actors = (canvas?.tokens?.controlled ?? []).map(t => t.actor).filter(Boolean);
  }
  const seen = new Set();
  return actors.filter((actor) => {
    const key = actor.uuid ?? actor.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The one actor a card, or one button, is bound to (`data-bound-target-uuid`: a fall card's faller, a foe an Opposed Spell Check beat), read before any target search so
 * every button of the card lands on that actor whatever the user has targeted or selected. Null for any other card.
 * @param {{ dataset?: object }|null} card
 * @returns {Actor[]|null}
 */
export function boundTargetActors(card) {
  const uuid = card?.dataset?.boundTargetUuid;
  if (!uuid) return null;
  const token = canvas?.tokens?.placeables ? findTokenByActorUuid(canvas.tokens.placeables, uuid) : null;
  const actor = token?.actor ?? resolveActorByUuid(uuid);
  return actor ? [actor] : null;
}
