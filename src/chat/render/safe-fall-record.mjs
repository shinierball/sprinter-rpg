/**
 * Draws a fall card's Safe Fall record (`src/chat/actions/safe-fall.mjs` writes it): the Safe Fall button goes away and a line says
 * the fall was resolved by it and that nothing is applied. Apply stays (the GM can still press it, Directive 2). Built with
 * createElement/textContent: the row's label is typed text.
 */
import { getSafeFall } from '../safe-fall-record.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { SAFE_FALL_ACTION } from '../../documents/actor/fall-damage.mjs';

const text = langText({ 'COG.HarshConditions.SafeFallDone': 'Safe Fall ({label}) resolved this fall: nothing is applied. The GM can still press Apply.' });

/**
 * @param {HTMLElement} root the rendered message element
 * @param {ChatMessage} message
 */
export function renderSafeFall(root, message) {
  const record = getSafeFall(message);
  if (!record) return;
  root.querySelectorAll(`[data-action="${SAFE_FALL_ACTION}"]`).forEach((button) => button.remove());
  if (root.querySelector('.cog-safe-fall-record')) return;
  const actions = root.querySelector('.cog-damage-actions');
  if (!actions) return;
  const line = root.ownerDocument.createElement('div');
  line.className = 'cog-damage-effects cog-safe-fall-record';
  const em = root.ownerDocument.createElement('em');
  em.textContent = text('COG.HarshConditions.SafeFallDone', { label: record.label });
  line.append(em);
  actions.before(line);
}
