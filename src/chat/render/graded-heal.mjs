/**
 * Render-time work for a check-gated Skill heal's Apply button. The card is frozen HTML written at roll time, but the GM
 * may set the Difficulty afterwards: the label then follows the degree, using the same grading Apply heals by.
 */
import { gradeHealing, parseApplyHealing } from '../actions/restore.mjs';
import { applyHealingLabel } from '../../documents/actor/skill-roll-card.mjs';

const BUTTON = '[data-action="crawlerApplyHealing"][data-check-gated="true"]';

/**
 * Relabel each check-gated Apply Healing button once the card's Difficulty is set. Before that the roll-time label stays.
 * @param {HTMLElement} root the rendered message element
 * @param {ChatMessage} message
 * @returns {number} how many buttons were relabelled
 */
export function renderGradedHealLabel(root, message) {
  if (!root?.querySelectorAll) return 0;
  let changed = 0;
  for (const button of root.querySelectorAll(BUTTON)) {
    if (button.dataset.full === 'true') continue;
    const grade = gradeHealing(message, parseApplyHealing(button));
    if (grade.state === 'pending') continue;
    const icon = button.querySelector('i');
    const label = applyHealingLabel(grade.state === 'success' ? grade.bars : 0, { failed: grade.state === 'fail' });
    button.replaceChildren(...(icon ? [icon] : []), button.ownerDocument.createTextNode(` ${label}`));
    changed += 1;
  }
  return changed;
}
