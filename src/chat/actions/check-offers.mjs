/**
 * The after-roll offer button on a check card. The handler re-reads the card (nothing is trusted from the DOM) and calls
 * `useCheckOffer`, which gates cooldowns, asks for Rule Breaks and goes through the GM relay where the user cannot write.
 */
import { useCheckOffer, useOutcomeEffect, applyCheckReroll } from '../../documents/actor/check-after-roll.mjs';
import { checkOfferText } from '../../utils/roll/check-offer-text.mjs';

/** A card keeps the buttons it was drawn with: once its offer has passed, a press says so and the button stays off. */
function settleOffer(button, res) {
  if (['no-offer', 'no-card'].includes(res.reason)) globalThis.ui?.notifications?.warn?.(checkOfferText('Passed'));
  else if (!res.ok) button.disabled = false;
  return res;
}

/** A reroll or degree-shift offer of a gear row. */
export async function handleCheckOffer(event, button, message) {
  button.disabled = true;
  return settleOffer(button, await useCheckOffer(message, button.dataset?.rowKey ?? ''));
}

/** The GM's Apply on a reroll card whose entry never reached its check. */
export async function handleApplyCheckReroll(event, button, message) {
  button.disabled = true;
  const res = await applyCheckReroll(message);
  if (!res.ok) {
    button.disabled = false;
    globalThis.ui?.notifications?.warn?.(checkOfferText('Refused', { reason: res.reason }));
  }
  return res;
}

/** Apply a side effect of the check card's outcome to its roller. */
export async function handleCheckOutcomeEffect(event, button, message) {
  button.disabled = true;
  return settleOffer(button, await useOutcomeEffect(message, button.dataset?.rowKey ?? ''));
}
