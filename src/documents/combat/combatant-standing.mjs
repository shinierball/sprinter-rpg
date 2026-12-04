/**
 * A companion combatant's standing in a combat, read the same way by the combat tracker and by page 0: a pet's guidance
 * (core book p. 232), a minion's state (p. 233) and the Actions its combatant has spent this round. The controls these
 * readouts offer (Guide, Command) are offered only to a user who may edit the combatant that pays for them.
 */
import { guidanceOfCombatant } from '../actor/pet-guidance.mjs';
import { minionState } from '../actor/minion-orders.mjs';
import { MINION_STATES } from '../../data/rules/minion-rules.mjs';
import { PET_GUIDANCE } from '../../data/rules/pet-rules.mjs';
import { RULE_FLAGS, hasRuleFlag } from '../../utils/tag/tag-behaviour.mjs';
import { canEditCombatantActions, combatantOfActor } from './combatants.mjs';

/** The owner's combatant of a pet's combatant in this combat, or null. */
export function ownerCombatantOf(combat, combatant) {
  const ownerId = combatant?.actor?.system?.details?.ownerId;
  return ownerId ? combatantOfActor(combat, globalThis.game?.actors?.get?.(ownerId)) : null;
}

/**
 * A pet's guidance badge, and whether `user` may use Guide now (only while it is not yet guided, in the live round).
 * @returns {{ state: string, label: string, badge: string, canGuide: boolean }|null} null when guidance does not apply
 */
export function guidanceStanding(combat, combatant, { isLiveRound, user = globalThis.game?.user }) {
  const state = guidanceOfCombatant(combatant);
  if (!state) return null;
  const def = PET_GUIDANCE[state];
  const owner = ownerCombatantOf(combat, combatant);
  return { state, label: def.label, badge: def.badge, canGuide: state === 'none' && isLiveRound && Boolean(owner) && canEditCombatantActions(owner, user) };
}

/**
 * A minion's state badge, and whether `user` may Command it now (the controller's combatant is theirs, in the live round).
 * @returns {{ state: string, label: string, badge: string, check: boolean, canCommand: boolean }|null} null when it is no minion
 */
export function minionStanding(combat, combatant, { isLiveRound, user = globalThis.game?.user }) {
  if (!combatant?.actor) return null;
  const here = minionState(combat, combatant.actor);
  if (!here) return null;
  const def = MINION_STATES[here.state];
  const controllerCombatant = combatantOfActor(combat, here.controller);
  const commandable = here.state === 'uncommanded' || here.state === 'commanded';
  return {
    state: here.state,
    label: def.label,
    badge: def.badge,
    check: hasRuleFlag(here.buff, RULE_FLAGS.commandCheck),
    canCommand: commandable && isLiveRound && Boolean(controllerCombatant) && canEditCombatantActions(controllerCombatant, user)
  };
}

/**
 * For page 0: the actor's combatant in the running combat, its Actions this round and the two standings. Null outside a
 * started combat or when the actor is not in it.
 * @returns {{ combat: Combat, combatant: Combatant, round: number, spent: number, max: number, hasAttacked: boolean,
 *   guidance: object|null, minion: object|null }|null}
 */
export function roundStanding(actor, { user = globalThis.game?.user } = {}) {
  const combat = globalThis.game?.combat;
  if (!combat || !(Number(combat.round) >= 1)) return null;
  const combatant = combatantOfActor(combat, actor);
  if (!combatant) return null;
  const actions = combat.getCombatantActions(combatant);
  return {
    combat,
    combatant,
    round: Number(combat.round),
    spent: Number(actions.spent) || 0,
    max: Number(actions.max) || 0,
    hasAttacked: Boolean(actions.hasAttacked),
    guidance: guidanceStanding(combat, combatant, { isLiveRound: true, user }),
    minion: minionStanding(combat, combatant, { isLiveRound: true, user })
  };
}
