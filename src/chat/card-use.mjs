/**
 * The record a card keeps of a button that must not grant or pay twice (flag `cardUsed`, `{ <key>: { ruleBreak } }`): Grant
 * Skill Rank, Grant Stat Boost, the after-kill check, the extra free Attack. A press on a recorded button asks a Rule Break
 * (Directive 2); a declined one changes nothing. A player cannot write a card the GM authored, so the record goes through
 * the GM relay then, as the scatter die's does; the GM checks the clicker owns the actor the button is for.
 */
import { readFlag, writeFlag } from '../utils/flags.mjs';
import { registerRelayAction, requestRelay } from '../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../utils/actor-uuid.mjs';
import { messageById } from '../utils/card/recent-cards.mjs';
import { canModifyMessage } from './damage-applications.mjs';
import { confirmRuleBreak } from '../utils/rule-break.mjs';
import { langText } from '../utils/lang-text.mjs';
import { runKeyed } from '../utils/keyed-queue.mjs';

/** The flag a card's recorded button uses live on: `{ <key>: { ruleBreak } }`. */
export const CARD_USED_FLAG = 'cardUsed';
const CARD_USE_RELAY = 'cardUseRecord';
const KEY_PATTERN = /^[a-z0-9-]{1,40}$/;

const CARD_USE_TEXT = Object.freeze({
  'COG.CardUse.GrantTitle': 'Already Granted',
  'COG.CardUse.GrantMessage': 'This card already granted this. Grant it again as a Rule Break?',
  'COG.CardUse.RollTitle': 'Already Rolled',
  'COG.CardUse.RollMessage': 'This was already used from this card. Do it again as a Rule Break?'
});
const cardUseText = langText(CARD_USE_TEXT);

/**
 * Ask the Rule Break a second press needs. `kind` is `'grant'` or `'roll'`.
 * @returns {Promise<boolean>} whether the clicker confirmed
 */
export async function confirmCardReuse(kind) {
  const res = await confirmRuleBreak({
    title: cardUseText(kind === 'grant' ? 'COG.CardUse.GrantTitle' : 'COG.CardUse.RollTitle'),
    message: cardUseText(kind === 'grant' ? 'COG.CardUse.GrantMessage' : 'COG.CardUse.RollMessage')
  });
  return res.confirmed;
}

/** The record under `key` on a card: `{ ruleBreak }`, or null when that button was never used. */
export function cardUseOf(message, key) {
  const record = readFlag(message, CARD_USED_FLAG)?.[key];
  return record && typeof record === 'object' ? { ruleBreak: record.ruleBreak === true } : null;
}

/** The record key of a card's button of one kind, `<kind>-<index among that kind's buttons>`. */
export const cardUseKey = (kind, buttonIndex) => `${kind}-${Math.max(0, Number(buttonIndex) || 0)}`;

/** The `data-applied` attribute for a button whose effect the card applied when it was posted (a multi-outcome item). */
export function appliedOnUseAttr(applied) {
  return applied ? ' data-applied="true"' : '';
}

/** Whether the card already carries a use for this button: recorded, or printed as applied when the card was posted. */
function cardUseSeen(message, key, button) {
  return button?.dataset?.applied === 'true' || cardUseOf(message, key) !== null;
}

registerRelayAction(CARD_USE_RELAY, {
  authorize(payload, user) {
    if (!user || typeof payload?.key !== 'string' || !KEY_PATTERN.test(payload.key) || !messageById(payload.messageId)) return false;
    if (user.isGM) return true;
    return Boolean(resolveActorByUuid(payload.actorUuid)?.testUserPermission?.(user, 'OWNER'));
  },
  async apply(payload) {
    const message = messageById(payload?.messageId);
    if (!message || typeof payload?.key !== 'string' || !KEY_PATTERN.test(payload.key)) return { ok: false, reason: 'forbidden' };
    await writeFlag(message, `${CARD_USED_FLAG}.${payload.key}`, { ruleBreak: payload.ruleBreak === true });
    return { ok: true };
  }
});

/**
 * Record that a button on `message` was used. Written directly when this client may update the card, through the GM
 * otherwise.
 * @param {ChatMessage} message
 * @param {string} key a `cardUseKey`
 * @param {{ actorUuid: string, ruleBreak?: boolean }} use the actor the button is for (the GM relay checks ownership)
 * @returns {Promise<boolean>} whether the record landed
 */
export async function recordCardUse(message, key, { actorUuid, ruleBreak = false }) {
  if (!message?.id || !KEY_PATTERN.test(key)) return false;
  try {
    if (canModifyMessage(message)) {
      await writeFlag(message, `${CARD_USED_FLAG}.${key}`, { ruleBreak });
      return true;
    }
    const res = await requestRelay(CARD_USE_RELAY, { messageId: message.id, key, actorUuid, ruleBreak }, { direct: false });
    return Boolean(res.ok && res.result?.ok);
  } catch {
    return false;
  }
}

/**
 * One card button, once: presses queue per button, and a button the card already used (recorded, or printed as applied when
 * the card was posted) asks a Rule Break; declined, nothing is run. The use is recorded only when `run` did something.
 * @param {ChatMessage} message
 * @param {string} key a `cardUseKey`
 * @param {HTMLElement} button
 * @param {string} actorUuid the actor the button is for (the GM relay checks ownership)
 * @param {() => Promise<{ results: object[] }>} run the effect
 * @param {'grant'|'roll'} [kind] which question a second press asks
 * @returns {Promise<{ results: object[] }>}
 */
export function pressCardButtonOnce(message, key, button, actorUuid, run, kind = 'grant') {
  return runKeyed(`card-use:${message?.id ?? ''}:${key}`, async () => {
    const again = cardUseSeen(message, key, button);
    if (again && !(await confirmCardReuse(kind))) return { results: [] };
    const res = await run();
    // a second use is told apart on the card by its Rule Break stamp; a button printed applied has no record until now
    if (res.results.length) await recordCardUse(message, key, { actorUuid, ruleBreak: again });
    return res;
  });
}
