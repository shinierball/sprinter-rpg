/**
 * What a player may do to a debuff the GM hid (Directive 2: nothing is blocked). Pausing or removing one asks a Rule
 * Break first. A pause then marks the item itself; a removal deletes the item, so the mark goes on a card whispered to
 * the GMs instead. The GM is never asked: the debuff is theirs.
 */
import { gmWhisper } from '../../utils/owner-recipients.mjs';
import { RULE_BREAK_REFUSALS, confirmRuleBreak, withRuleBreak } from '../../utils/rule-break.mjs';
import { isMaskedDebuff } from '../../utils/effects/debuff-mask.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.Debuff.Masked.RuleBreak.Title': 'Unknown debuff',
  'COG.Debuff.Masked.RuleBreak.Pause': 'This is an unknown debuff your GM placed. Pause it anyway as a Rule Break?',
  'COG.Debuff.Masked.RuleBreak.Remove': 'This is an unknown debuff your GM placed. Remove it anyway as a Rule Break?',
  'COG.Debuff.Masked.RuleBreak.Reason': 'A player changed a debuff the GM hid.',
  'COG.Debuff.Masked.RuleBreak.Removed': '{user} removed a debuff you hid from {actor}: {debuff} (Rule Break).'
});

/** Whether `user` (a player) is acting on a debuff the GM hid from them. */
const hiddenFromUser = (item, user) => user?.isGM !== true && isMaskedDebuff(item);

/** Ask the Rule Break; a refusal by policy says why. */
async function ask(message) {
  const reason = text('COG.Debuff.Masked.RuleBreak.Reason');
  const verdict = await confirmRuleBreak({ title: text('COG.Debuff.Masked.RuleBreak.Title'), message, reason });
  if (!verdict.confirmed && verdict.refusal === RULE_BREAK_REFUSALS.POLICY) globalThis.ui?.notifications?.warn?.(reason);
  return { confirmed: verdict.confirmed, reason };
}

/**
 * The Rule Break a player's Pause of a hidden debuff asks. Switching it back on needs none.
 * @param {object} item the debuff
 * @param {{ isGM?: boolean }} user
 * @returns {Promise<{ proceed: boolean, reason?: string }>} `reason`: the Rule Break to stamp on the item with the pause
 */
export async function confirmMaskedPause(item, user) {
  if (!hiddenFromUser(item, user)) return { proceed: true };
  const { confirmed, reason } = await ask(text('COG.Debuff.Masked.RuleBreak.Pause'));
  return confirmed ? { proceed: true, reason } : { proceed: false };
}

/**
 * The Rule Break a player's Remove of a hidden debuff asks. On confirm a card naming the debuff is whispered to the
 * GMs, stamped as a Rule Break, before the caller deletes the item.
 * @param {Actor} actor the bearer
 * @param {object} item the debuff
 * @param {{ isGM?: boolean, name?: string }} [user]
 * @returns {Promise<boolean>} whether to go ahead and delete
 */
export async function confirmMaskedRemoval(actor, item, user = globalThis.game?.user) {
  if (!hiddenFromUser(item, user)) return true;
  const { confirmed, reason } = await ask(text('COG.Debuff.Masked.RuleBreak.Remove'));
  if (!confirmed) return false;
  const ChatMessage = globalThis.ChatMessage;
  const whisper = gmWhisper();
  if (typeof ChatMessage?.create === 'function' && whisper.length) {
    const line = text('COG.Debuff.Masked.RuleBreak.Removed', { user: user?.name ?? '', actor: actor?.name ?? '', debuff: item?.name ?? '' });
    await ChatMessage.create(withRuleBreak({ speaker: ChatMessage.getSpeaker?.({ actor }), content: `<p>${escapeAttr(line)}</p>`, whisper }, reason));
  }
  return true;
}
