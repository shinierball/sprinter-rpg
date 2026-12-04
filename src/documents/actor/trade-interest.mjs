/**
 * The interest card (10.52e): when the floor goes up, the GM gets one whispered card with a line for each party crawler that
 * carries an `interest` trade row ("10% of 12,400 gold: 1,240") and a Pay button. Nothing is written here: the GM confirms
 * that crawler made the descent by pressing Pay, which adds the amount to the crawler's gold once.
 * Imports nothing from `actor-environment.mjs` (which imports it); the chat action imports both.
 */
import { COGSessionEngine } from '../session/session-engine.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { flagPath, readFlag, withFlags } from '../../utils/flags.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { interestOwed } from './trade-rows.mjs';
import { isDead } from './dying.mjs';

/** The flag on the card: `{ floor, lines: [{ uuid, name, percent, gold, amount, paid }] }`. */
const INTEREST_FLAG = 'tradeInterest';
/** The chat action of a line's Pay button. */
const INTEREST_ACTION = 'crawlerTradeInterestPay';

export const interestText = langText({
  'COG.TradeInterest.Title': 'Floor change: interest',
  'COG.TradeInterest.Line': '{name}: {percent}% of {gold} gold: {amount}',
  'COG.TradeInterest.Pay': 'Pay',
  'COG.TradeInterest.Paid': '[PAID]',
  'COG.TradeInterest.GmOnly': 'Only the GM can pay interest.'
});

/** The card's lines from untrusted flag data: only well-formed ones. */
function cleanLines(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter((l) => l && typeof l.uuid === 'string' && Number.isFinite(Number(l.amount)) && Number(l.amount) > 0)
    .map((l) => ({
      uuid: l.uuid, name: String(l.name ?? ''), percent: Number(l.percent) || 0, gold: Number(l.gold) || 0,
      amount: Math.trunc(Number(l.amount)), paid: l.paid === true
    }));
}

/**
 * The card's state `{ floor, lines }`, or null when the message carries no usable interest card.
 * @param {object} message
 */
function readInterestCard(message) {
  const card = readFlag(message, INTEREST_FLAG);
  const lines = cleanLines(card?.lines);
  return card && lines.length ? { floor: card.floor, lines } : null;
}

function renderCard(card) {
  const rows = card.lines.map((line, index) => {
    const text = escapeAttr(interestText('COG.TradeInterest.Line', { name: line.name, percent: line.percent, gold: line.gold, amount: line.amount }));
    const action = line.paid
      ? `<span class="cog-state-badge">${escapeAttr(interestText('COG.TradeInterest.Paid'))}</span>`
      : `<button type="button" class="cog-btn cog-btn-primary" data-action="${INTEREST_ACTION}" data-line="${escapeAttr(String(index))}" data-gm-only="true"><i class="fa-solid fa-coins"></i> ${escapeAttr(interestText('COG.TradeInterest.Pay'))}</button>`;
    return `<p>${text} ${action}</p>`;
  }).join('');
  return `<div class="cog-chat-card cog-bg-window cog-text-strong" style="padding: 12px; font-family: 'Oswald', sans-serif;">
    <div style="text-transform: uppercase; font-size: 12px; letter-spacing: 1.5px; font-weight: bold; margin-bottom: 8px;"><i class="fa-solid fa-coins"></i> ${escapeAttr(interestText('COG.TradeInterest.Title'))}</div>
    ${rows}
  </div>`;
}

/**
 * Whisper the GM what the party's interest rows pay for the floor just entered.
 * @param {number} floor the floor just entered
 * @returns {Promise<ChatMessage|null>} null for a non-GM client, no crawler with interest, or no chat
 */
export async function postInterestCard(floor) {
  if (globalThis.game?.user?.isGM === false || typeof globalThis.ChatMessage?.create !== 'function') return null;
  const lines = COGSessionEngine.getPartyCrawlers({ trackedOnly: true }).filter((crawler) => !isDead(crawler))
    .map((crawler) => ({ uuid: crawler.uuid, name: crawler.name, ...interestOwed(crawler), paid: false }))
    .filter((line) => line.amount > 0);
  if (!lines.length) return null;
  const card = { floor, lines };
  return globalThis.ChatMessage.create(withFlags({ content: renderCard(card), whisper: gmWhisper() }, { [INTEREST_FLAG]: card }));
}

/**
 * Pay one line of a card: mark it paid on the card first (so a second press finds nothing owed), then add the amount to the
 * crawler's gold. The amount is the card's own, never the button's.
 * @param {object} message the card
 * @param {number} index the line
 * @returns {Promise<{ paid: boolean, name?: string, amount?: number }>}
 */
export async function payInterestLine(message, index) {
  const card = readInterestCard(message);
  const line = card?.lines[index];
  if (!line || line.paid) return { paid: false };
  const crawler = resolveActorByUuid(line.uuid);
  if (!crawler) return { paid: false };
  card.lines[index] = { ...line, paid: true };
  await message.update({ content: renderCard(card), [flagPath(`${INTEREST_FLAG}.lines`)]: card.lines });
  const held = Math.max(0, Math.trunc(Number(crawler.system?.currency?.gold) || 0));
  await crawler.update({ 'system.currency.gold': held + line.amount });
  return { paid: true, name: line.name, amount: line.amount };
}
