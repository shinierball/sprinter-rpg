/**
 * "Create" on a class-companion card (live flag `class-companions`): opens the Create Pet modal in companion mode for the
 * entry the card's flag names at the button's `data-index`. The crawler and the entry come from the card's flag, never from
 * the button. The card counts only when a GM or an owner of the crawler wrote it, and only a GM or an owner may press it.
 */
import { readFlag } from '../../utils/flags.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { CLASS_COMPANION_FLAG } from '../../documents/actor/class-companion-offer.mjs';
import { openCompanionCreator } from '../../documents/actor/class-companions.mjs';
import { userOwnsActor } from '../../documents/actor/personal-space-links.mjs';
import { isAuthoredByGmOrOwnerOf } from '../chat-relay.mjs';

/**
 * @param {Event} event
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function handleCreateClassCompanion(event, button, message) {
  const card = readFlag(message, CLASS_COMPANION_FLAG);
  const crawler = resolveActorByUuid(card?.actorUuid);
  if (!crawler || crawler.type !== 'crawler') return;
  if (!isAuthoredByGmOrOwnerOf(message, crawler)) return;
  if (!userOwnsActor(crawler, globalThis.game?.user)) return;
  const index = Number(button?.dataset?.index);
  const entry = (Array.isArray(card.entries) ? card.entries : []).find((e) => Number(e?.index) === index);
  if (!entry || typeof card.sourceKey !== 'string' || !card.sourceKey) return;
  await openCompanionCreator({ crawler, sourceKey: card.sourceKey, index });
}
