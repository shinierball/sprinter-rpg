/**
 * Pets and minions in the simulated fight (8.7.1, 8.7.2): who may act, how a guide or command check settles, and who acts
 * right after whom. The rules are the live ones (`guidanceCauses`, `guidanceFromOutcome`, `petCheckDifficulty`,
 * `minionOrderCauses`, `commandsAfterCheck`); this module only carries the state the engine keeps per combatant.
 */
import { guidanceCauses, guidanceFromOutcome, petCheckDifficulty } from '../../data/rules/pet-rules.mjs';
import { minionOrderCauses, commandsAfterCheck } from '../../data/rules/minion-rules.mjs';
import { evaluateRollOutcome } from '../../documents/session/roll-outcomes.mjs';
import { isSuccessOutcome } from '../roll/check-assists.mjs';

/**
 * What a snapshot knows of a combatant that is a pet or a minion.
 * @typedef {object} SimCompanion
 * @property {'pet'|'minion'} role `minion` when it holds a `mob.minion` buff (a split creature is a minion even when it is a pet)
 * @property {string} controllerKey the `sourceKey` of the owner or controller (an actor uuid)
 * @property {boolean} guided the guidance rule governs it (an owned pet that is not a dedicated mount and not a split copy)
 * @property {boolean} isMount a dedicated mount (one Action a round, listed `mount-movement`)
 * @property {boolean} selfDirected the minion needs no command
 * @property {boolean} bereft the minion's controller had died when the snapshot was taken
 * @property {boolean} commandCheck a split creature: commanded one at a time with a check
 * @property {boolean} commandTogether a Success on the check commands every copy of the cast
 * @property {string} group copies of one cast share it (caster, card and buff identifier)
 */

/** The state a pet or minion starts a fight in: no Combat has run, so nothing is guided or commanded. */
export const START_GUIDANCE = 'none';

/**
 * The reasons a pet or minion may not take an Action of this type now (empty: it may). A combatant that is neither is never held.
 * @param {{ companions?: SimCompanion|null }} actor
 * @param {{ guidance: string, commanded: boolean, controllerDead: boolean, attacked: boolean }} state the engine's runtime record
 * @param {string} actionType a `COG_ACTION_TYPES` id
 * @returns {string[]}
 */
export function companionCauses(actor, { guidance, commanded, controllerDead, attacked }, actionType) {
  const c = actor.companions;
  if (!c) return [];
  if (c.role === 'pet') return c.guided ? guidanceCauses({ state: guidance, actionType, hasAttacked: attacked }) : [];
  return minionOrderCauses({ commanded, selfDirected: c.selfDirected, bereft: c.bereft || controllerDead });
}

/**
 * The ids in the order the party acts: every pet or minion right after its owner or controller (8.7.1), the rest as listed.
 * @param {string[]} ids
 * @param {(id: string) => string|null} controllerOf
 * @returns {string[]}
 */
export function actingOrder(ids, controllerOf) {
  const here = new Set(ids);
  const followers = new Map();
  for (const id of ids) {
    const boss = controllerOf(id);
    if (boss && here.has(boss)) followers.set(boss, [...(followers.get(boss) ?? []), id]);
  }
  const out = [];
  const place = (id) => {
    out.push(id);
    for (const next of followers.get(id) ?? []) place(next);
  };
  for (const id of ids) {
    const boss = controllerOf(id);
    if (!boss || !here.has(boss)) place(id);
  }
  return out;
}

/** The Difficulty of a guiding check: Int-Opposed, 10 + the pet's Int Mod + Floor (p. 232). */
export const guideDifficulty = ({ intMod, floor }) => petCheckDifficulty('guide', { intMod, floor });

/** The Difficulty of a split creature's command check: Unopposed (core p. 203). */
export const commandDifficulty = ({ floor }) => petCheckDifficulty('command', { floor });

/**
 * What a guiding check settles (p. 232): the outcome of the roll against the Difficulty and the state `guidanceFromOutcome`
 * gives it. A state of `none` leaves the pet as it was (its owner may try again).
 * @param {{ total: number, d20: number, dc: number }} p
 * @returns {{ outcome: string, state: 'limited'|'free'|'none'|'hiding' }}
 */
export function settleGuide({ total, d20, dc }) {
  const outcome = evaluateRollOutcome({ total, d20Result: d20, targetDC: dc, naturals: null });
  return { outcome, state: guidanceFromOutcome(outcome) };
}

/**
 * Settle a split creature's command check (core pp. 203, 233): a Success commands the creature, and with `command-together`
 * every copy of the cast (`commandsAfterCheck`).
 * @param {{ total: number, d20: number, dc: number, commanded: string[], group: string[] }} p
 * @returns {{ outcome: string, success: boolean, commanded: string[] }}
 */
export function settleCommandCheck({ total, d20, dc, commanded, group }) {
  const outcome = evaluateRollOutcome({ total, d20Result: d20, targetDC: dc, naturals: null });
  const success = isSuccessOutcome(outcome);
  return { outcome, success, commanded: commandsAfterCheck({ list: commanded, group, added: [], success }).list };
}
