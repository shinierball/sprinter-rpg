/**
 * The Undo button on an AI Imbalance drift card: puts the dial back on the stage it left. GM only, and only a card a GM
 * wrote; the stages come from the card's flag, never from the button. When the GM has moved the dial since, nothing is
 * undone (the later move stands).
 */
import { readFlag, withFlags } from '../../utils/flags.mjs';
import { currentImbalance, setImbalance } from '../../utils/imbalance/imbalance-setting.mjs';
import { isGmAuthored } from '../chat-relay.mjs';
import { IMBALANCE_DRIFT_FLAG, imbalanceDriftContent } from '../imbalance-card.mjs';
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.Imbalance.GmOnly': 'Only the GM can change the AI Imbalance.',
  'COG.Imbalance.Card.Moved': 'The AI Imbalance has moved since; nothing was undone.'
});

/** @param {Event} event @param {HTMLElement} button @param {ChatMessage} message */
export async function handleImbalanceDriftUndo(event, button, message) {
  if (!globalThis.game?.user?.isGM) {
    globalThis.ui?.notifications?.warn?.(text('COG.Imbalance.GmOnly'));
    return;
  }
  if (!isGmAuthored(message)) return;
  const data = readFlag(message, IMBALANCE_DRIFT_FLAG);
  if (!data || data.undone || !data.fromId || !data.toId) return;
  if (currentImbalance().stage.id !== data.toId) {
    globalThis.ui?.notifications?.warn?.(text('COG.Imbalance.Card.Moved'));
    return;
  }
  const done = await setImbalance({ stage: data.fromId });
  if (!done) return;
  const next = { ...data, undone: true };
  await message.update(withFlags({ content: imbalanceDriftContent(next) }, { [IMBALANCE_DRIFT_FLAG]: next }));
}
