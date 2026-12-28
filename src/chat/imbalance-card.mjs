/**
 * The AI Imbalance change card: a whisper to every GM naming who moved the dial and from which stage to which. Players
 * never get it (the dial is the GM's alone). A drift card (the dial moved by itself on a floor change) carries an Undo
 * button; its data rides in its flag so the card redraws from the flag alone. Typed names are escaped.
 */
import { escapeAttr } from '../utils/escape-attr.mjs';
import { withFlags } from '../utils/flags.mjs';
import { gmWhisper } from '../utils/owner-recipients.mjs';
import { makeCardText } from './popularity-checklist-card.mjs';

/** The flag on a drift card: `{ fromId, toId, from, to, floor, undone }`. */
export const IMBALANCE_DRIFT_FLAG = 'imbalanceDrift';
/** The chat action behind the drift card's Undo button. */
const IMBALANCE_DRIFT_UNDO_ACTION = 'imbalanceDriftUndo';

const KEY = 'COG.Imbalance.Card';
const imbalanceCardText = makeCardText({
  [`${KEY}.Title`]: 'AI Imbalance',
  [`${KEY}.Changed`]: '{who} moved the AI Imbalance from {from} to {to}.',
  [`${KEY}.Drifted`]: 'The party reached Floor {floor}: the AI Imbalance drifted from {from} to {to}.',
  [`${KEY}.Undo`]: 'Undo',
  [`${KEY}.Undone`]: '[UNDONE]'
});

const shell = (body) => `<div class="cog-chat-card cog-imbalance-card"><header class="cog-card-header"><h3><i class="fa-solid fa-scale-unbalanced"></i> ${escapeAttr(imbalanceCardText(`${KEY}.Title`))}</h3></header><div class="cog-card-body">${body}</div></div>`;

/** The drift card's markup from its flag data: the line, then the Undo button or the undone badge. */
export function imbalanceDriftContent(data) {
  const line = imbalanceCardText(`${KEY}.Drifted`, { floor: data.floor, from: data.from, to: data.to });
  const control = data.undone
    ? `<span class="cog-state-badge">${escapeAttr(imbalanceCardText(`${KEY}.Undone`))}</span>`
    : `<button type="button" data-action="${IMBALANCE_DRIFT_UNDO_ACTION}"><i class="fa-solid fa-rotate-left"></i> ${escapeAttr(imbalanceCardText(`${KEY}.Undo`))}</button>`;
  return shell(`<p>${escapeAttr(line)}</p>${control}`);
}

/**
 * @param {{ who: string, from: string, to: string, drift?: { floor: number, fromId: string, toId: string } }} change names as
 *   shown (a stage's label); `drift` makes it the drift card, with the stage ids Undo needs
 * @returns {Promise<ChatMessage|null>}
 */
export async function postImbalanceCard({ who, from, to, drift }) {
  if (typeof globalThis.ChatMessage?.create !== 'function') return null;
  const whisper = gmWhisper();
  // With no GM to whisper to, nothing is posted: an empty whisper list would make the card public.
  if (!whisper.length) return null;
  const speaker = { alias: imbalanceCardText(`${KEY}.Title`) };
  if (drift) {
    const data = { fromId: drift.fromId, toId: drift.toId, from, to, floor: drift.floor, undone: false };
    return globalThis.ChatMessage.create(withFlags({ speaker, content: imbalanceDriftContent(data), whisper }, { [IMBALANCE_DRIFT_FLAG]: data }));
  }
  const line = imbalanceCardText(`${KEY}.Changed`, { who, from, to });
  return globalThis.ChatMessage.create({ speaker, content: shell(`<p>${escapeAttr(line)}</p>`), whisper });
}
