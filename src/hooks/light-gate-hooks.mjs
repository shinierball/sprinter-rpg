/**
 * Light-gate hooks: on the active GM, whatever can change a bearer's light (a move, a light placed or switched, a light mark,
 * a round boundary, a token dropped in) queues one debounced sweep of that scene, which pauses and unpauses light-gated debuffs
 * at the crossing of their gate's edge. The writes and verdicts are in `documents/actor/light-gate-sync.mjs`.
 */
import { isActiveGM } from '../utils/gm-relay.mjs';
import { createSceneQueue } from '../utils/scene-queue.mjs';
import { changesMarks } from '../utils/attack/situation-marks.mjs';
import { LIGHT_SYNC_OPTION, knownLightGate } from '../utils/effects/light-gate-state.mjs';
import { isMigrationWrite } from '../documents/migrations/world-migration.mjs';
import { sweepSceneLightGates, lightTokenOf, releaseLightClaim } from '../documents/actor/light-gate-sync.mjs';

/** Changes for one scene inside this window share one sweep (a light that moves refreshes every frame). */
const LIGHT_SYNC_DELAY_MS = 100;

const queue = createSceneQueue({ delayMs: LIGHT_SYNC_DELAY_MS, run: sweepSceneLightGates });

/** Whether this client runs the sync: the active GM. */
const syncOn = () => isActiveGM();

/** Queue a sweep of a scene. Returns at once off the active GM. */
function queueLightSync(scene) {
  if (!scene || !syncOn()) return Promise.resolve();
  return queue(scene);
}

const carriesGate = (actor) => Array.from(actor?.items ?? []).some((item) => item?.type === 'debuff' && knownLightGate(item));
const changed = (changes, key) => changes?.[`system.${key}`] !== undefined || changes?.system?.[key] !== undefined;

/** The scene a gated debuff's bearer is judged on. */
const sceneOfBearer = (actor) => (actor?.isToken ? actor.token?.parent : lightTokenOf(actor)?.parent) ?? null;

function onMoveToken(tokenDoc, _movement, options) {
  if (isMigrationWrite(options) || !syncOn() || !carriesGate(tokenDoc?.actor)) return undefined;
  const scene = tokenDoc.parent;
  // The bearer's own torch has moved with it once its animation ends
  const animation = tokenDoc.object?.movementAnimationPromise;
  return animation ? Promise.resolve(animation).catch(() => {}).then(() => queueLightSync(scene)) : queueLightSync(scene);
}

const onTokenChange = (tokenDoc, options) => (isMigrationWrite(options) ? undefined : queueLightSync(tokenDoc?.parent));
const onMarksChange = (doc, changes, options) => {
  if (isMigrationWrite(options) || !changesMarks(changes)) return undefined;
  return queueLightSync(doc?.documentName === 'Scene' ? doc : doc?.parent);
};
const onCombatUpdate = (combat, changes, options) => (!isMigrationWrite(options) && 'round' in (changes ?? {}) ? queueLightSync(combat?.scene ?? globalThis.game?.scenes?.active) : undefined);

/** A gated debuff lands, its gate changes, or its pause is changed by hand or by a transformation. */
async function onDebuffChange(item, changes, options, { created = false } = {}) {
  if (isMigrationWrite(options) || options?.[LIGHT_SYNC_OPTION] || item?.type !== 'debuff' || !syncOn()) return;
  const actor = item.parent;
  if (!actor || !knownLightGate(item)) return;
  if (!created && !changed(changes, 'lightGate') && !changed(changes, 'paused')) return;
  // A hand change to Paused takes the pause back from the light before the sweep judges the debuff again
  if (changed(changes, 'paused')) await releaseLightClaim(item);
  await queueLightSync(sceneOfBearer(actor));
}

/** The GM opens the world: sweep the active scene (called from the ready hook). */
export const sweepLightGatesAtReady = () => queueLightSync(globalThis.game?.scenes?.active);

export function registerLightGateHooks() {
  Hooks.on('moveToken', onMoveToken);
  Hooks.on('lightingRefresh', () => queueLightSync(globalThis.canvas?.scene));
  Hooks.on('createToken', onTokenChange);
  Hooks.on('deleteToken', onTokenChange);
  Hooks.on('updateToken', onMarksChange);
  Hooks.on('updateScene', onMarksChange);
  Hooks.on('updateCombat', onCombatUpdate);
  Hooks.on('createItem', (item, options) => { void onDebuffChange(item, null, options, { created: true }); });
  Hooks.on('updateItem', (item, changes, options) => { void onDebuffChange(item, changes, options); });
  Hooks.on('canvasReady', () => queueLightSync(globalThis.canvas?.scene));
}
