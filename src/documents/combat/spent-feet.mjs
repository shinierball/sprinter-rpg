/**
 * Feet of Move spent by actions that cover no distance: standing up from Take Down and picking an item up each cost 10 ft of
 * Move, which may be the Step (core p. 69). Foundry measures only paths, so the feet are kept on the combatant for the turn
 * (`flags.<system>.spentFeet = { round, turn, feet, reasons }`) and the token ruler adds them to what a drag costs. A stamp
 * from another round or turn reads as 0, as Foundry clears the movement history at each turn start. Shown, never blocked:
 * when less than the cost is left a Rule Break is asked (Directive 2).
 */
import { readFlag, writeFlag } from '../../utils/flags.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { isActionHudActor } from '../../utils/document-types.mjs';
import { confirmRuleBreak, withRuleBreak } from '../../utils/rule-break.mjs';
import { registerRelayAction, dispatchRelay } from '../../utils/gm-relay.mjs';
import { STAND_UP_FEET, PICK_UP_FEET, feetLeft } from '../../utils/combat/movement-budget.mjs';
import { canWriteCombatant, combatantOfActor, findCombatById, findCombatant, ownsRelayedCombatant } from './combatants.mjs';
import { combatantOfToken, movementBudgetOf, movedCostOf } from './movement-budget-of.mjs';

/** Why feet were spent; the ids also name the `COG.Movement.SpentReason` keys. */
export const SPENT_FEET_REASONS = Object.freeze({ stand: 'stand', pickUp: 'pickUp' });

const SPENT_FEET_FLAG = 'spentFeet';
const ADD_SPENT_FEET_RELAY = 'addSpentFeet';

/** The feet each reason costs (core p. 69): a relayed request names the reason, never the number. */
const REASON_FEET = Object.freeze({ [SPENT_FEET_REASONS.stand]: STAND_UP_FEET, [SPENT_FEET_REASONS.pickUp]: PICK_UP_FEET });

const text = langText({
  'COG.Movement.PickUp.Line': '{name} picks up an item ({feet} ft of Move)',
  'COG.Movement.PickUp.NotEnoughTitle': 'Not Enough Move',
  'COG.Movement.PickUp.NotEnough': 'Not enough Move left ({left} of {feet} ft). Go ahead anyway as a Rule Break?'
});

/** The combat a combatant is in: its own, else the active one. */
const combatOf = (combatant) => combatant?.combat ?? combatant?.parent ?? globalThis.game?.combat ?? null;

const stampOf = (combat) => ({ round: Number(combat?.round) || 0, turn: Number(combat?.turn) || 0 });

/** What the combatant's flag says for this turn (flag-blind: the readers that ask the live flag are below). */
function readSpent(combatant) {
  const none = { feet: 0, reasons: [] };
  const raw = readFlag(combatant, SPENT_FEET_FLAG);
  if (!raw || typeof raw !== 'object') return none;
  const now = stampOf(combatOf(combatant));
  if (Number(firstScalar(raw.round, NaN)) !== now.round || Number(firstScalar(raw.turn, NaN)) !== now.turn) return none;
  const feet = Number(firstScalar(raw.feet, 0));
  if (!Number.isFinite(feet) || feet <= 0) return none;
  const reasons = (Array.isArray(raw.reasons) ? raw.reasons : []).filter((r) => Object.hasOwn(REASON_FEET, r));
  return { feet, reasons };
}

/**
 * @param {Combatant|null} combatant
 * @returns {{ feet: number, reasons: string[] }} the feet spent this turn by 0-distance actions; 0 when
 *   the stamp is another turn's, or the stored value is malformed
 */
export function spentFeetOf(combatant) {
  return readSpent(combatant);
}

/** Add `feet` for `reason` to this turn's spent feet (a stale stamp starts again from 0). */
function addSpent(combatant, feet, reason) {
  const current = readSpent(combatant);
  return writeFlag(combatant, SPENT_FEET_FLAG, { ...stampOf(combatOf(combatant)), feet: current.feet + feet, reasons: [...current.reasons, reason] });
}

registerRelayAction(ADD_SPENT_FEET_RELAY, {
  authorize: (payload, user) => Object.hasOwn(REASON_FEET, payload?.reason) && ownsRelayedCombatant(payload, user),
  async apply(payload) {
    const combatant = findCombatant(findCombatById(payload.combatId), payload.combatantId);
    if (!combatant) throw new Error(`Combatant ${payload.combatantId} not found.`);
    // Read on the GM client and add there, so two quick presses never lose one
    await addSpent(combatant, REASON_FEET[payload.reason], payload.reason);
  }
});

/** The running combat (round 1 on) and the combatant of this token, else of this actor; null when either is missing. */
function runningCombatantOf(actor, tokenDoc) {
  const combat = globalThis.game?.combat;
  if (!combat || !(Number(combat.round) >= 1) || !actor) return null;
  const combatant = (tokenDoc ? combatantOfToken(tokenDoc) : null) ?? combatantOfActor(combat, actor);
  return combatant ? { combat, combatant } : null;
}

/**
 * Spend `feet` of the actor's Move this turn for `reason`. The combatant is the token's own when `tokenDoc` is given (the
 * Token HUD), else the actor's (page 0, Stand). With less than `feet` left a Rule Break is asked first (D15) unless `confirmed`.
 * @param {Actor} actor
 * @param {string} reason a `SPENT_FEET_REASONS` value
 * @param {{ feet: number, confirmed?: boolean, tokenDoc?: TokenDocument|null }} options
 * @returns {Promise<{ spent: boolean, ruleBreak: boolean }>} nothing is stored outside a running combat,
 *   with no combatant, when the Rule Break is refused, or when no GM could take the relayed write
 */
export async function spendMoveFeet(actor, reason, { feet, confirmed = false, tokenDoc = null } = {}) {
  const none = { spent: false, ruleBreak: false };
  if (!Object.hasOwn(REASON_FEET, reason) || !(feet > 0)) return none;
  const found = runningCombatantOf(actor, tokenDoc);
  if (!found) return none;
  const { combat, combatant } = found;
  let ruleBreak = false;
  if (!confirmed) {
    const token = tokenDoc ?? combatant.token ?? null;
    const budget = token ? movementBudgetOf(token) : null;
    const left = budget ? feetLeft({ budget: budget.budget, moved: movedCostOf(token), spent: readSpent(combatant).feet }) : Infinity;
    if (left < feet) {
      const verdict = await confirmRuleBreak({
        title: text('COG.Movement.PickUp.NotEnoughTitle'),
        message: text('COG.Movement.PickUp.NotEnough', { left, feet })
      });
      if (!verdict.confirmed) return none;
      ruleBreak = verdict.ruleBreak;
    }
  }
  if (canWriteCombatant(combatant)) {
    await addSpent(combatant, feet, reason);
  } else {
    const sent = await dispatchRelay(ADD_SPENT_FEET_RELAY, { combatId: combat.id, combatantId: combatant.id, reason }, { direct: false });
    if (!sent) return none;
  }
  return { spent: true, ruleBreak };
}

/**
 * @param {Actor} actor
 * @param {{ tokenDoc?: TokenDocument|null }} [options]
 * @returns {boolean} whether Pick Up is offered: an actor that acts (not a vehicle, marker or personal
 *   space), a running combat, a combatant for this token or actor
 */
export function pickUpOffered(actor, { tokenDoc = null } = {}) {
  return isActionHudActor(actor) && runningCombatantOf(actor, tokenDoc) !== null;
}

/**
 * Pick an item up (core p. 69: 10 ft of Move): spend the feet and post the chat line.
 * @param {Actor} actor
 * @param {{ tokenDoc?: TokenDocument|null }} [options]
 * @returns {Promise<{ spent: boolean, ruleBreak: boolean }>}
 */
export async function pickUp(actor, { tokenDoc = null } = {}) {
  const result = await spendMoveFeet(actor, SPENT_FEET_REASONS.pickUp, { feet: PICK_UP_FEET, tokenDoc });
  if (!result.spent || typeof ChatMessage === 'undefined' || typeof ChatMessage.create !== 'function') return result;
  const line = text('COG.Movement.PickUp.Line', { name: actor.name, feet: PICK_UP_FEET });
  const data = {
    speaker: ChatMessage.getSpeaker?.({ actor }) ?? { alias: actor.name },
    content: `<div class="cog-chat-card cog-pick-up-card"><div class="cog-card-body"><strong>${escapeAttr(line)}</strong></div></div>`
  };
  await ChatMessage.create(result.ruleBreak ? withRuleBreak(data) : data);
  return result;
}
