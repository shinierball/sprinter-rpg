/**
 * The Mob Stream's cards (house rule): a start card, a wave card and a stop card, each whispered to every GM and to no one else
 * (the imbalance is the GM's alone). The start and wave cards carry Stop and Next wave. Typed names go through `escapeAttr`.
 */
import { escapeAttr } from '../utils/escape-attr.mjs';
import { langText } from '../utils/lang-text.mjs';
import { gmWhisper } from '../utils/owner-recipients.mjs';
import { ruleBreakBadgeHtml } from '../utils/rule-break-visibility.mjs';
import { damageCardButtonHtml } from '../utils/damage/plain-damage-card.mjs';
import { withStreamCard } from '../utils/imbalance/stream-flags.mjs';

/** The chat actions of the card's two buttons (handlers in chat/actions/mob-stream.mjs). */
const STREAM_STOP_ACTION = 'crawlerMobStreamStop';
const STREAM_NEXT_ACTION = 'crawlerMobStreamNext';

const KEY = 'COG.Imbalance.Stream';
const cardText = langText({
  [`${KEY}.Title`]: 'Mob Stream',
  [`${KEY}.Started`]: 'A Mob Stream of {name} began: up to {maxAlive} on the field, {perWave} more each round.',
  [`${KEY}.Wave`]: '{count} {name} arrive. {alive} of {maxAlive} on the field.',
  [`${KEY}.Stopped`]: 'The Mob Stream of {name} stopped: {reason}.',
  [`${KEY}.Stop`]: 'Stop',
  [`${KEY}.Next`]: 'Next wave',
  [`${KEY}.Reason.manual`]: 'a GM stopped it',
  [`${KEY}.Reason.combat`]: 'the combat ended',
  [`${KEY}.Reason.generator`]: 'its generator was disarmed or destroyed',
  [`${KEY}.Reason.total`]: 'it reached its total'
});

/**
 * @typedef {object} StreamCardModel
 * @property {'start'|'wave'|'stop'} kind
 * @property {string} stream the stream's id
 * @property {string} scene scene id
 * @property {string} name the mob's name
 * @property {number} [count] on a wave: how many arrived
 * @property {number} [alive] on a wave: how many of the stream are on the field now
 * @property {number} [maxAlive] the most the stream holds on the field now
 * @property {number} [perWave] the most one wave adds
 * @property {boolean} [ruleBreak] the stream, or this wave, went past a rule as a Rule Break
 * @property {string} [reason] on a stop: `manual`, `combat`, `generator` or `total`
 */

/** The card's markup. @param {StreamCardModel} model @returns {string} chat HTML */
function mobStreamCardHtml(model) {
  const title = cardText(`${KEY}.Title`);
  const line = {
    start: () => cardText(`${KEY}.Started`, model),
    wave: () => cardText(`${KEY}.Wave`, model),
    stop: () => cardText(`${KEY}.Stopped`, { name: model.name, reason: cardText(`${KEY}.Reason.${model.reason}`) })
  }[model.kind]();
  const badge = model.ruleBreak ? ` ${ruleBreakBadgeHtml()}` : '';
  const data = { 'scene-id': model.scene, 'stream-id': model.stream };
  const buttons = model.kind === 'stop' ? '' : `<div class="cog-generator-buttons">${[
    damageCardButtonHtml(cardText(`${KEY}.Stop`), STREAM_STOP_ACTION, data),
    damageCardButtonHtml(cardText(`${KEY}.Next`), STREAM_NEXT_ACTION, data)
  ].join(' ')}</div>`;
  return `<div class="cog-chat-card cog-mob-stream-card"><header class="cog-card-header"><h3><i class="fa-solid fa-faucet-drip"></i> ${escapeAttr(title)}</h3></header><div class="cog-card-body"><p>${escapeAttr(line)}${badge}</p>${buttons}</div></div>`;
}

/**
 * Whisper a stream card to the GMs.
 * @param {StreamCardModel} model
 * @returns {Promise<ChatMessage|null>} null when there is no one to whisper to (an empty whisper list would make the card public)
 */
export async function postMobStreamCard(model) {
  if (typeof globalThis.ChatMessage?.create !== 'function') return null;
  const whisper = gmWhisper();
  if (!whisper.length) return null;
  return globalThis.ChatMessage.create(withStreamCard({
    speaker: { alias: cardText(`${KEY}.Title`) }, content: mobStreamCardHtml(model), whisper
  }, { stream: model.stream, scene: model.scene, ruleBreak: model.ruleBreak }));
}
