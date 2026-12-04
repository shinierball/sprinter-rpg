/**
 * The Lock prompt: what a crawler may do about a locked door (core book p. 195): pick it, bash it, use a key, or open it
 * anyway as a Rule Break. A small dialog; the Difficulties are chips, their working in tooltips (`data-tooltip-text`). Each
 * button hands its choice to `runLockAction`, which asks the reach Rule Break confirm and rolls or asks the GM. Nothing here
 * blocks a player (Directive 2).
 */
import { langText } from '../utils/lang-text.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { difficultyLineText } from '../utils/roll/check-difficulty.mjs';
import { wallLockHost } from '../utils/obstacle/lock-host.mjs';
import { lockOptions, runLockAction } from '../documents/obstacle/door-locks.mjs';
import { SECONDS_PER_MINUTE } from '../utils/time/day-clock.mjs';

const text = langText({
  'COG.Obstacle.LockPrompt.Title': 'Locked door',
  'COG.Obstacle.LockPrompt.TitleCache': 'Locked',
  'COG.Obstacle.LockPrompt.Pick': 'Pick lock',
  'COG.Obstacle.LockPrompt.Bash': 'Bash',
  'COG.Obstacle.LockPrompt.Key': 'Use key',
  'COG.Obstacle.LockPrompt.Anyway': 'Open anyway',
  'COG.Obstacle.LockPrompt.Close': 'Leave it',
  'COG.Obstacle.LockPrompt.PickDifficulty': 'Pick {dc}',
  'COG.Obstacle.LockPrompt.BashDifficulty': 'Bash {dc}',
  'COG.Obstacle.LockPrompt.Time': '{minutes} min',
  'COG.Obstacle.LockPrompt.NoLockpicks': 'No lockpicks: Disadvantage',
  'COG.Obstacle.LockPrompt.Far': '{feet} ft away: out of reach',
  'COG.Obstacle.LockPrompt.Alter': 'Alter the lock so its key no longer works'
});

const chip = (label, tip) => `<span class="cog-lock-chip" data-tooltip-text="${escapeAttr(tip)}">${escapeAttr(label)}</span>`;
const hint = (note) => (note ? `<p class="hint">${escapeAttr(note)}</p>` : '');
const alterBox = (canAlter) => (canAlter ? `<label class="cog-lock-alter"><input type="checkbox" data-cog-alter> ${escapeAttr(text('COG.Obstacle.LockPrompt.Alter'))}</label>` : '');

/** The prompt's body: Difficulty chips, the tools and reach notes, and the Rank 10 alter box. Every value is escaped. */
function promptBody(options) {
  const minutes = Math.max(1, Math.round(options.pickSeconds / SECONDS_PER_MINUTE));
  const pick = text('COG.Obstacle.LockPrompt.PickDifficulty', { dc: options.pick?.value ?? '?' });
  const bash = text('COG.Obstacle.LockPrompt.BashDifficulty', { dc: options.bash?.value ?? '?' });
  const tools = options.noLockpicks ? text('COG.Obstacle.LockPrompt.NoLockpicks') : '';
  const far = options.outOfReach && Number.isFinite(options.feet) ? text('COG.Obstacle.LockPrompt.Far', { feet: Math.round(options.feet) }) : '';
  return `<div class="cog-lock-chips">${chip(pick, options.pick ? difficultyLineText(options.pick) : '')}${chip(text('COG.Obstacle.LockPrompt.Time', { minutes }), '')}${chip(bash, options.bash ? difficultyLineText(options.bash) : '')}</div>${hint(tools)}${hint(far)}${alterBox(options.canAlter)}`;
}

/**
 * Open the prompt for a token at a locked door or cache and carry out what it chooses.
 * @param {{ token: object, wall?: object, host?: object }} target the crawler's TokenDocument and the door's WallDocument, or the lock host of a cache
 * @returns {Promise<unknown>} what the chosen action returned, or null when the prompt was left
 */
export async function openLockPrompt({ token, wall = null, host: given = null }) {
  const actor = token?.actor;
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  const host = given ?? (wall ? wallLockHost(wall) : null);
  if (!actor || !host || typeof DialogV2?.wait !== 'function') return null;
  const options = lockOptions(actor, token, host);
  const choose = (action) => ({ action, label: text(`COG.Obstacle.LockPrompt.${action[0].toUpperCase()}${action.slice(1)}`), callback: (_event, button) => ({ action, alter: button?.form?.querySelector?.('[data-cog-alter]')?.checked === true }) });
  const answer = await DialogV2.wait({
    window: { title: text(host.kind === 'cache' ? 'COG.Obstacle.LockPrompt.TitleCache' : 'COG.Obstacle.LockPrompt.Title'), icon: 'fa-solid fa-lock' },
    content: promptBody(options),
    buttons: [
      choose('pick'),
      choose('bash'),
      ...(options.hasKey ? [choose('key')] : []),
      choose('anyway'),
      { action: 'close', label: text('COG.Obstacle.LockPrompt.Close'), callback: () => null }
    ],
    rejectClose: false
  });
  if (!answer || typeof answer !== 'object' || !answer.action) return null;
  return runLockAction(answer.action, { actor, token, host, alter: answer.alter === true });
}
