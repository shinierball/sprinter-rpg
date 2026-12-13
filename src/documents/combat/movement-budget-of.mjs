/**
 * A combatant token's movement budget for this round (core p. 69): its rated Move, Step and Actions, with the Step and Move
 * the actor's debuffs deny taken off (core p. 97, Table 11). The token ruler and the spent-feet confirm read it.
 */
import { creatureMoveOf } from '../actor/actor-move.mjs';
import { getCombatantActions } from './action-ledger.mjs';
import { movementLimits } from '../actor/action-block.mjs';
import { movementBands } from '../../utils/combat/movement-budget.mjs';

/** The token's combatant in the active combat, or null (outside combat the core ruler is untouched). */
export function combatantOfToken(tokenDoc) {
  const combat = globalThis.game?.combat;
  if (!combat || !tokenDoc?.id) return null;
  const combatants = Array.from(combat.combatants?.values?.() ?? combat.combatants ?? []);
  return combatants.find((c) => c?.tokenId === tokenDoc.id) ?? null;
}

/**
 * The feet of Move a token's own walking has cost this turn: the sum of the costs Foundry recorded in its movement history
 * (cleared at each turn start). An unreachable (infinite) waypoint and a forced move (cost 0) add nothing.
 * @param {TokenDocument|null} tokenDoc
 * @returns {number}
 */
export function movedCostOf(tokenDoc) {
  const history = Array.isArray(tokenDoc?.movementHistory) ? tokenDoc.movementHistory : [];
  return history.reduce((sum, waypoint) => (Number.isFinite(waypoint?.cost) && waypoint.cost > 0 ? sum + waypoint.cost : sum), 0);
}

const text = (key, data) => globalThis.game.i18n.format(key, data);

/** How many of `actions` a denial leaves: none denied keeps all, the next Action's only takes one, all takes every one. */
const leftAfter = (level, actions) => (level === 'all' ? 0 : level === 'one' ? Math.max(0, actions - 1) : actions);

/** The cause line a budget shrunk by debuffs carries ("Stiff Legs: cannot take the Step"), or '' when nothing is denied. */
function denialCause(limits) {
  const lines = [];
  if (limits.step !== 'none' && limits.stepSources.length) lines.push(text('COG.Movement.NoStep', { debuffs: limits.stepSources.join(', ') }));
  if (limits.move !== 'none' && limits.moveSources.length) lines.push(text('COG.Movement.NoMove', { debuffs: limits.moveSources.join(', ') }));
  return lines.join('; ');
}

/**
 * @param {TokenDocument} tokenDoc
 * @returns {{ actor: Actor, combatant: Combatant, actions: number, bands: ReturnType<typeof movementBands>, budget: number, cause?: string }|null}
 *   the token's movement budget for this round with the Step and Move the actor's debuffs deny taken off (core p. 97, Table 11),
 *   or null when it is not a combatant
 */
export function movementBudgetOf(tokenDoc) {
  const combatant = combatantOfToken(tokenDoc);
  const actor = tokenDoc?.actor ?? combatant?.actor ?? null;
  if (!combatant || !actor?.system) return null;
  const actions = getCombatantActions(combatant).max;
  const limits = movementLimits(actor);
  const bands = movementBands({
    move: creatureMoveOf(actor).rated,
    step: actor.system.attributes?.speed?.step,
    actions,
    moveActions: leftAfter(limits.move, actions),
    steps: leftAfter(limits.step, actions)
  });
  return { actor, combatant, actions, bands, budget: bands.at(-1).upTo, cause: denialCause(limits) };
}
