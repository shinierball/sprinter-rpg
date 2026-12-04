/**
 * Render-time work on contest cards: per-client visibility of the buttons (a Roll, Propose skill or Drop out button is shown
 * only to the owners of its participant's actor and the GM), and a skill challenge's stage Difficulty, drawn on the GM's
 * client only so a player's page never holds it.
 */
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { readContest, contestDifficultyLabel } from '../contest-card.mjs';
import { el } from './element.mjs';

/** @param {HTMLElement} root the rendered message element */
export function hideForeignContestButtons(root) {
  if (!root?.querySelectorAll || globalThis.game?.user?.isGM) return;
  for (const btn of Array.from(root.querySelectorAll('.cog-contest-roll, .cog-contest-propose, .cog-contest-drop'))) {
    if (resolveActorByUuid(btn.dataset?.actorUuid)?.isOwner) continue;
    if (btn.style) btn.style.display = 'none';
  }
}

/**
 * Draw each stage's Difficulty into a skill challenge card's leg heads, on the GM's client only, from the card's flag
 * (core p. 60: the players are told the degree, not the margin). Any Difficulty already in the HTML (a card saved before
 * the card stopped holding it) is removed first, for every viewer.
 * @param {HTMLElement} root the rendered message element
 * @param {ChatMessage} message
 */
export function renderContestDifficulty(root, message) {
  if (!root?.querySelectorAll) return;
  for (const node of Array.from(root.querySelectorAll('.cog-contest-dc'))) node.remove();
  if (globalThis.game?.user?.isGM !== true) return;
  const state = readContest(message)?.state;
  if (state?.kind !== 'challenge') return;
  const legs = new Map(state.legs.map((leg) => [leg.id, leg]));
  for (const legNode of Array.from(root.querySelectorAll('.cog-contest-leg'))) {
    const leg = legs.get(legNode.dataset?.legId);
    const status = legNode.querySelector('.cog-contest-leg-head .cog-contest-leg-status');
    if (!leg || !status) continue;
    status.after(' ', el(status.ownerDocument, 'span', 'cog-contest-dc', contestDifficultyLabel(leg)));
  }
}
