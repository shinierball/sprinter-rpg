/**
 * The Pay button on the floor-change interest card. The GM's only: a player's press warns and changes nothing. The amount
 * comes from the card's own flag, never the button.
 */
import { isGmAuthored } from '../chat-relay.mjs';
import { interestText, payInterestLine } from '../../documents/actor/trade-interest.mjs';

/** @param {Event} event @param {HTMLElement} button @param {ChatMessage} message */
export async function handleTradeInterestPay(event, button, message) {
  if (!globalThis.game?.user?.isGM) {
    globalThis.ui?.notifications?.warn?.(interestText('COG.TradeInterest.GmOnly'));
    return;
  }
  if (!isGmAuthored(message)) return;
  await payInterestLine(message, Number(button?.dataset?.line));
}
