/**
 * Draws "Moved N ft" (and a Rule Break badge) after each forced-move line of a damage card that has a record. Built with
 * createElement/textContent, the badge from `ruleBreakBadgeHtml` (so the GM-only check finds it): the reasons are text a player
 * can send, and they go in `data-tooltip-text`, never innerHTML.
 */
import { getForcedMoves } from '../forced-move-records.mjs';
import { RULE_BREAK_BADGE_ATTR, ruleBreakBadgeHtml } from '../../utils/rule-break-visibility.mjs';
import { langText } from '../../utils/lang-text.mjs';

const RECORD_TEXT = Object.freeze({
  'COG.ForcedMove.Moved': 'Moved {feet} ft',
  'COG.ForcedMove.WallsNotTested': 'Walls not tested.',
  'COG.ForcedMove.WallsByPlayer': 'Walls tested by the player.'
});
const WALL_NOTE = Object.freeze({ no: 'COG.ForcedMove.WallsNotTested', player: 'COG.ForcedMove.WallsByPlayer' });
const recordText = langText(RECORD_TEXT);

/**
 * @param {HTMLElement} root the rendered message element
 * @param {ChatMessage} message
 */
export function renderForcedMoves(root, message) {
  const records = Object.values(getForcedMoves(message));
  if (!records.length) return;
  root.querySelectorAll('.cog-forced-move-record').forEach((el) => el.remove());
  const doc = root.ownerDocument;
  const buttons = [...root.querySelectorAll('.cog-forced-move-btn[data-action="crawlerForcedMove"]')];
  for (const rec of records) {
    const button = buttons.find((b) => b.dataset.targetUuid === rec.tokenUuid && b.dataset.kind === rec.kind);
    const line = button?.closest('li');
    if (!line) continue;
    const wrap = doc.createElement('span');
    wrap.className = 'cog-forced-move-record';
    wrap.textContent = recordText('COG.ForcedMove.Moved', { feet: rec.feet });
    // What the move was not checked against belongs in the same tooltip as why it stopped.
    const notes = [...rec.reasons, ...(WALL_NOTE[rec.wallsTested] ? [recordText(WALL_NOTE[rec.wallsTested])] : [])].join(' ');
    if (rec.ruleBreak) {
      const holder = doc.createElement('template');
      holder.innerHTML = ruleBreakBadgeHtml();
      const badge = holder.content.querySelector(`[${RULE_BREAK_BADGE_ATTR}]`);
      if (notes) badge.dataset.tooltipText = notes;
      wrap.append(' ', badge);
    } else if (notes) wrap.dataset.tooltipText = notes;
    line.append(wrap);
  }
}
