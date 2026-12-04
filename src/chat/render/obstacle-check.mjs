/**
 * Render-time block on obstacle check cards. The card's flag `obstacleResult` is the truth (written by the active GM once it
 * settled the card); this only decorates it, with createElement and textContent so a trap's name or found text never goes
 * through innerHTML. The player's card gets the lines the GM's client wrote ("You notice a pressure plate", "You sense
 * nothing") and nothing else: no target, no Difficulty. The GM's copy lists each obstacle in range with its Difficulty chip,
 * the degree it needed and the margin, then the notes and the buttons. A button is the GM's unless the kind marked it for
 * players, and players' buttons stay out when the table keeps every check with the GM.
 */
import { langText } from '../../utils/lang-text.mjs';
import { readObstacleResult } from '../../utils/obstacle/obstacle-result.mjs';
import { difficultyLineText } from '../../utils/roll/check-difficulty.mjs';
import { COG_OUTCOME_CONFIG } from '../../documents/session/roll-outcomes.mjs';
import { obstaclesForPlayers } from '../../data/rules/obstacle-rules.mjs';
import { el } from './element.mjs';

const text = langText({
  'COG.Obstacle.Card.Found': 'Found',
  'COG.Obstacle.Card.Missed': 'Not found',
  'COG.Obstacle.Card.Needed': 'Needs {degree}',
  'COG.Obstacle.Card.Margin': 'Margin {margin}',
  'COG.Obstacle.Card.Light': 'Light: {light}'
});

const BLOCK_CLASS = 'cog-obstacle-check';

/** The signed margin: "+3", "-2", "0". */
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

function targetRow(doc, target) {
  const row = el(doc, 'div', `${BLOCK_CLASS}__target`);
  row.dataset.found = String(target.found);
  row.append(el(doc, 'span', `${BLOCK_CLASS}__name`, target.name || target.uuid));
  row.append(el(doc, 'span', `${BLOCK_CLASS}__badge`, `[${(target.found ? text('COG.Obstacle.Card.Found') : text('COG.Obstacle.Card.Missed')).toUpperCase()}]`));
  if (target.difficulty) {
    const chip = el(doc, 'span', `${BLOCK_CLASS}__chip`, String(target.difficulty.value));
    chip.dataset.tooltipText = difficultyLineText(target.difficulty);
    row.append(chip);
  }
  const needed = COG_OUTCOME_CONFIG[target.needed]?.label;
  const detail = [
    needed ? text('COG.Obstacle.Card.Needed', { degree: needed }) : '',
    target.margin !== null ? text('COG.Obstacle.Card.Margin', { margin: signed(target.margin) }) : '',
    ...target.penalties,
    target.light ? text('COG.Obstacle.Card.Light', { light: target.light }) : ''
  ].filter(Boolean);
  if (detail.length) {
    const info = el(doc, 'span', `${BLOCK_CLASS}__detail`, detail.join(' · '));
    info.dataset.tooltipText = detail.join('\n');
    row.append(info);
  }
  return row;
}

/** The buttons this viewer may press: a GM sees all, anyone else only those marked for players while the table allows it. */
function visibleButtons(result, isGM) {
  return result.buttons
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => isGM || (entry.forPlayers && obstaclesForPlayers()));
}

/**
 * Add the obstacle block to a rendered card (nothing for a card with no result).
 * @param {HTMLElement} root the rendered message element
 * @param {ChatMessage} message
 */
export function renderObstacleCheck(root, message) {
  const result = readObstacleResult(message);
  if (!result) return;
  const host = root?.querySelector?.('.message-content') ?? root;
  if (!host?.ownerDocument) return;
  host.querySelector?.(`.${BLOCK_CLASS}`)?.remove?.();
  const doc = host.ownerDocument;
  const isGM = globalThis.game?.user?.isGM === true;
  const block = el(doc, 'div', BLOCK_CLASS);
  for (const line of result.lines) {
    const p = el(doc, 'p', `${BLOCK_CLASS}__line`, line.text);
    p.dataset.tone = line.tone;
    block.append(p);
  }
  if (isGM) {
    for (const target of result.targets) block.append(targetRow(doc, target));
    for (const note of result.notes) block.append(el(doc, 'p', `${BLOCK_CLASS}__note`, note));
  }
  const buttons = visibleButtons(result, isGM);
  if (buttons.length) {
    const bar = el(doc, 'div', `${BLOCK_CLASS}__buttons`);
    for (const { entry, index } of buttons) {
      const b = el(doc, 'button', 'cog-apply-damage-btn', entry.label || entry.button);
      b.type = 'button';
      b.dataset.action = 'crawlerObstacleButton';
      b.dataset.kind = entry.kind;
      b.dataset.button = entry.button;
      b.dataset.index = String(index);
      bar.append(b);
    }
    block.append(bar);
  }
  if (block.childNodes.length) host.append(block);
}
