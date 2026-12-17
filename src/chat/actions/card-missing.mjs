/**
 * What a chat card's button says when the actor or item it names has been deleted since: a press is never silent.
 */
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.CardMissing.Actor': 'The character this card belongs to no longer exists.',
  'COG.CardMissing.Item': '{name} no longer has the item this card belongs to.'
});

/** Warn that the card's actor is gone, or (when it is still here) that its item is. Returns null, for a handler to return. */
export function warnCardMissing(actor = null) {
  const message = actor ? text('COG.CardMissing.Item', { name: actor.name ?? '' }) : text('COG.CardMissing.Actor');
  globalThis.ui?.notifications?.warn?.(message);
  return null;
}
