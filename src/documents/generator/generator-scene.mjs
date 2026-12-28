/**
 * What a scene holds of mob generators (10.99 D9): the generator tokens, the tokens they spawned and the "alive" count the caps
 * read. Reads documents and writes nothing. A spawn is a token carrying the `generatorSpawn` mark (`generator-flags.mjs`); it is alive
 * while its actor has no Dead debuff.
 */
import { spawnFlagOf } from '../../utils/generator/generator-flags.mjs';
import { generatorConfigOf, isGeneratorActor } from '../../utils/generator/generator-config.mjs';
import { isDead } from '../actor/dying.mjs';

const listOf = (coll) => (!coll ? [] : (Array.isArray(coll.contents) ? coll.contents : Array.from(coll.values?.() ?? coll)));

/** A Scene from a Scene, an id or a uuid; null when none resolves. */
export function sceneOf(ref) {
  if (ref && typeof ref === 'object') return ref;
  const text = String(ref ?? '').trim();
  if (!text) return null;
  return globalThis.game?.scenes?.get?.(text) ?? globalThis.fromUuidSync?.(text) ?? null;
}

/** The tokens of a scene whose actor is a mob generator. */
function generatorTokens(scene) {
  return listOf(scene?.tokens).filter((token) => isGeneratorActor(token?.actor));
}

/**
 * The tokens on the scene spawned by one generator (`generator`, a token uuid) or carrying one key (`key`), whose actor is not
 * Dead. With neither, none (an unnamed source has nothing to count).
 * @param {object} scene
 * @param {{ generator?: string, key?: string }} [match]
 * @returns {object[]} TokenDocuments
 */
export function aliveSpawns(scene, { generator = '', key = '' } = {}) {
  if (!generator && !key) return [];
  return listOf(scene?.tokens).filter((token) => {
    const mark = spawnFlagOf(token);
    if (!mark) return false;
    if (generator ? mark.generator !== generator : mark.key !== key) return false;
    return !isDead(token.actor);
  });
}

/**
 * Every generator on a scene, as the interface for 10.100 and 10.101 reads it.
 * @param {object} scene
 * @returns {Array<{ token: object, key: string, armed: boolean, dead: boolean, alive: number, spawned: number, caps: { maxAlive: number, budget: number, lifetimeRounds: number } }>}
 */
export function listGenerators(scene) {
  return generatorTokens(scene).map((token) => {
    const config = generatorConfigOf(token.actor.system);
    return {
      token, key: config.key, armed: config.state.armed, dead: isDead(token.actor),
      alive: aliveSpawns(scene, { generator: token.uuid }).length, spawned: config.state.spawned, caps: config.caps
    };
  });
}
