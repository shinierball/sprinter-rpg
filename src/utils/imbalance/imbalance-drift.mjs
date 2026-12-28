/**
 * Opt-in drift of the AI Imbalance dial: with drift set to per-floor, the party going down to a deeper floor moves the dial
 * one stage up (never past the top stage). Only the active GM's client acts; the move posts one GM-whispered card with an
 * Undo button (`setImbalance` with `onFloor`). Going back up the dungeon, drift off, or the top stage changes nothing.
 */
import { isActiveGM } from '../gm-relay.mjs';
import { getCurrentFloor } from '../floor/current-floor.mjs';
import { IMBALANCE_DRIFT, currentImbalance, setImbalance } from './imbalance-setting.mjs';
import { imbalanceStagesInOrder } from './stages.mjs';

/** The floor the last change left the party on; a floor change is a descent only when it is deeper than this. */
let lastFloor = null;
let registered = false;

/** The stage one rank above `stageId`, or null at the top. */
function nextStageId(stageId) {
  const order = imbalanceStagesInOrder();
  const at = order.findIndex((s) => s.id === stageId);
  return at >= 0 && at < order.length - 1 ? order[at + 1].id : null;
}

/** The `cogFloorChanged` handler. */
async function onFloorChanged({ floor } = {}) {
  const before = lastFloor;
  lastFloor = Number(floor);
  if (!isActiveGM()) return;
  if (before === null || !(lastFloor > before)) return;
  const now = currentImbalance();
  if (now.drift !== IMBALANCE_DRIFT.perFloor) return;
  const next = nextStageId(now.stage.id);
  if (next) await setImbalance({ stage: next }, { onFloor: lastFloor });
}

/** Listen for floor changes, once, from the ready hook (every client tracks the floor; the active GM acts). */
export function registerImbalanceDriftHook() {
  if (registered) return;
  registered = true;
  lastFloor = getCurrentFloor();
  globalThis.Hooks?.on?.('cogFloorChanged', onFloorChanged);
}
