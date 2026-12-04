/**
 * Reaction disposition hooks: when a crawler arrives or leaves, a scene opens, or gear, a debuff or a Notoriety changes,
 * the active GM re-syncs that scene's mob and NPC token dispositions (`syncSceneDispositions`). The sync's own writes are
 * token updates, which nothing here listens to.
 */
import { isActiveGM } from '../utils/gm-relay.mjs';
import { isMigrationWrite } from '../documents/migrations/world-migration.mjs';
import { createSceneQueue } from '../utils/scene-queue.mjs';
import { syncSceneDispositions } from '../documents/actor/reaction-disposition.mjs';

/** Changes for one scene inside this window share one sync. */
const SYNC_DELAY_MS = 250;

const REACTING_TYPES = ['crawler', 'mob', 'npc'];

const queue = createSceneQueue({ delayMs: SYNC_DELAY_MS, run: syncSceneDispositions });

/** Fire and forget: a listener never hands its pending sync back to the hook call, so no caller waits out the delay. */
const queueScenes = (scenes) => {
  const byId = new Map();
  for (const scene of scenes) if (scene) byId.set(scene.id, scene);
  for (const scene of byId.values()) queue(scene);
  return undefined;
};

function onReactionTokenChange(tokenDoc, options) {
  if (!isActiveGM() || isMigrationWrite(options)) return undefined;
  return queueScenes([tokenDoc?.parent]);
}

function onReactionCanvasReady() {
  if (!isActiveGM()) return undefined;
  return queueScenes([globalThis.canvas?.scene]);
}

/** An item or actor that carries reactions changes: the active scene, the viewed one, and a synthetic actor's own. */
function queueForActor(doc, options) {
  if (!isActiveGM() || isMigrationWrite(options)) return undefined;
  const actor = doc?.documentName === 'Actor' ? doc : doc?.parent;
  if (!REACTING_TYPES.includes(actor?.type)) return undefined;
  return queueScenes([globalThis.game?.scenes?.active, globalThis.canvas?.scene, actor.isToken ? actor.token?.parent : null]);
}

const onReactionItemCreateOrDelete = (doc, options) => queueForActor(doc, options);
const onReactionDocumentUpdate = (doc, _changes, options) => queueForActor(doc, options);

export function registerReactionDispositionHooks() {
  Hooks.on('createToken', onReactionTokenChange);
  Hooks.on('deleteToken', onReactionTokenChange);
  Hooks.on('canvasReady', onReactionCanvasReady);
  Hooks.on('createItem', onReactionItemCreateOrDelete);
  Hooks.on('deleteItem', onReactionItemCreateOrDelete);
  Hooks.on('updateItem', onReactionDocumentUpdate);
  Hooks.on('updateActor', onReactionDocumentUpdate);
}
