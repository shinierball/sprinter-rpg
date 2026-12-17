/**
 * "Trade" on a merchant's "Open for business" card. Any user may press it, and only a card a GM wrote counts (a storefront's
 * card also counts when its owner's player wrote it): the merchant to open is the one the card's flag names, never anything
 * in the button.
 */
import { readFlag } from '../../utils/flags.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { warnCardMissing } from './card-missing.mjs';
import { MERCHANT_SHOP_FLAG, openMerchant, storefrontProfile } from '../../documents/actor/merchant-trade.mjs';
import { isGmAuthored, isAuthoredByGmOrOwnerOf } from '../chat-relay.mjs';

/**
 * @param {Event} event
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function handleMerchantTradeOpen(event, button, message) {
  const merchantUuid = readFlag(message, MERCHANT_SHOP_FLAG)?.merchantUuid;
  if (typeof merchantUuid !== 'string' || !merchantUuid) return;
  const merchant = resolveActorByUuid(merchantUuid);
  if (!merchant) {
    warnCardMissing();
    return;
  }
  const storefront = storefrontProfile(merchant);
  if (!(storefront ? isAuthoredByGmOrOwnerOf(message, storefront.purseActor) : isGmAuthored(message))) return;
  await openMerchant({ merchantUuid });
}
