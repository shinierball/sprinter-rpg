/**
 * Mob generators' game moments: the Step 5 Clean Up step that emits a `round` event
 * and the Dead-debuff listener that emits a `death` event, both on the active GM's client only. Deaths are batched per scene
 * so an explosion that kills ten mobs makes one evaluation and one card per generator. The engine is
 * `documents/generator/generator-events.mjs`.
 */
import { COGCombat } from '../documents/combat.mjs';
import { CLEAN_UP_ORDER } from '../documents/combat/steps.mjs';
import { combatSceneOf } from '../documents/combat/combat-scene.mjs';
import { isDeadDebuff } from '../documents/actor/dying.mjs';
import { collectActorTags } from '../documents/active-tags.mjs';
import { clearGeneratorLifetimes, evaluateGeneratorEvents, scenesWithGenerators } from '../documents/generator/generator-events.mjs';
import { spawnFlagOf } from '../utils/generator/generator-flags.mjs';
import { isActiveGM } from '../utils/gm-relay.mjs';
import { createSceneQueue } from '../utils/scene-queue.mjs';

/** Deaths on one scene inside this window share one evaluation (tooling constant, ms). */
const GENERATOR_BATCH_MS = 250;

/**
 * The Clean Up step: one `round` event for the combat's scene. Returns at once when this user is not a GM. It is not gated on the
 * active GM: Clean Up runs only on the client that stepped and marks the round done first, so a second GM stepping must not drop the round.
 * @param {object} combat
 * @param {{ round: number }} ctx
 */
async function runGeneratorRound(combat, { round }) {
  if (!globalThis.game?.user?.isGM) return [];
  const scene = combatSceneOf(combat);
  if (!scene) return [];
  return evaluateGeneratorEvents([{ kind: 'round', scene: scene.id, round, combatId: combat.id }]);
}

COGCombat.registerCleanUpStep('generators', runGeneratorRound, { order: CLEAN_UP_ORDER.EXTENSION });

/** The token a dead actor stood as: its own (an unlinked mob's synthetic actor), else one of its tokens. */
const tokenOf = (actor) => actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;

/** A `death` event for the token of a dead actor, or null when it has no token on a scene. */
function deathEvent(actor) {
  const token = tokenOf(actor);
  const scene = token?.parent;
  if (!scene) return null;
  const centre = { x: (Number(token.x) || 0) + ((Number(token.width) || 1) * (Number(scene.grid?.size) || 0)) / 2, y: (Number(token.y) || 0) + ((Number(token.height ?? token.width) || 1) * (Number(scene.grid?.size) || 0)) / 2 };
  return {
    kind: 'death', scene: scene.id,
    victim: { uuid: token.uuid, tags: [...collectActorTags(actor)], spawnOf: spawnFlagOf(token)?.generator || undefined, at: centre }
  };
}

const deathQueue = createSceneQueue({
  delayMs: GENERATOR_BATCH_MS,
  start: () => ({ events: [] }),
  run: (scene, { events }) => evaluateGeneratorEvents(events, { scenes: scenesWithGenerators() })
});

/**
 * The `createItem` hook body: an in-force Dead debuff on an actor with a token on a scene is a `death`. Runs on the active GM's
 * client only and queues the event for its scene's batch.
 * @param {Item} item
 */
export function onGeneratorDeath(item) {
  if (item?.type !== 'debuff' || !isDeadDebuff(item) || !item.parent || !isActiveGM()) return null;
  const event = deathEvent(item.parent);
  if (!event) return null;
  return deathQueue(globalThis.game?.scenes?.get?.(event.scene), (entry) => entry.events.push(event));
}

/**
 * The `deleteCombat` hook body: the generators on the ended combat's scene start their lifetime again with the next fight.
 * Active GM only (the hook fires on every client).
 * @param {object} combat
 */
export function onGeneratorCombatEnd(combat) {
  if (!isActiveGM()) return null;
  const scene = combatSceneOf(combat);
  return scene ? clearGeneratorLifetimes(scene) : null;
}

export function registerGeneratorHooks() {
  Hooks.on('createItem', onGeneratorDeath);
  Hooks.on('deleteCombat', onGeneratorCombatEnd);
}
