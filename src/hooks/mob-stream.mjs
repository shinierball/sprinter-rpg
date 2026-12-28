/**
 * The Mob Stream's game moments: the Step 5 Clean Up step that sends a wave for each running
 * stream, just after the generators' round step, and the combat-ended hook that stops the streams that run only while the combat
 * does. Both run on the active GM's client only. The engine is `documents/imbalance/mob-stream.mjs`.
 */
import { COGCombat } from '../documents/combat.mjs';
import { CLEAN_UP_ORDER } from '../documents/combat/steps.mjs';
import { runMobStreamRound, stopStreamsOfCombat } from '../documents/imbalance/mob-stream.mjs';
import { isActiveGM } from '../utils/gm-relay.mjs';

/** The step runs after the generators' (a stream's arrivals are not counted by a generator's round of the same Clean Up). */
const STREAM_STEP_ORDER = CLEAN_UP_ORDER.EXTENSION + 10;

/**
 * The Clean Up step. Spawns nothing when this user is not a GM; any GM may step the round (Clean Up runs only on the client that
 * stepped and marks the round done first), so it is not gated on the active GM.
 * @param {object} combat
 * @param {{ round: number }} ctx
 */
async function runStreamStep(combat, { round }) {
  if (!globalThis.game?.user?.isGM) return [];
  return runMobStreamRound(combat, { round });
}

COGCombat.registerCleanUpStep('mob-stream', runStreamStep, { order: STREAM_STEP_ORDER });

/** `deleteCombat`: the streams tied to the combat stop. Active GM only. @param {object} combat */
export function onStreamCombatEnd(combat) {
  if (!isActiveGM()) return null;
  return stopStreamsOfCombat(combat);
}

export function registerMobStreamHooks() {
  Hooks.on('deleteCombat', onStreamCombatEnd);
}
