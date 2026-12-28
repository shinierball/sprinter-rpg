/**
 * src/documents/hub/scenario-regions.mjs
 * The Regions a scenario run puts on a scene beside its tokens (10.95 D6, D7): a trap row becomes the trap Region a dropped trap
 * item makes (one square, GM-only, stamped with the hub trap's key so a second run, or a book map that already holds it, never
 * makes another); an item row becomes a cache Region holding it as the prize (D5, Question 5913 a). The Region data comes from
 * the obstacle module's own builders; nothing here spends an item or asks for a target.
 */
import { readFlag } from '../../utils/flags.mjs';
import { HUB_TRAP_FLAG } from '../../utils/hub/trap-key.mjs';
import { createObstacleRegion } from '../obstacle/obstacle-place.mjs';

const listOf = (coll) => (!coll ? [] : (Array.isArray(coll.contents) ? coll.contents : Array.from(coll.values?.() ?? coll)));

/** The hub trap keys already on a scene: the `HUB_TRAP_FLAG` of each of its Regions. @param {object} scene @returns {Set<string>} */
export function sceneHubTrapKeys(scene) {
  const keys = new Set();
  for (const region of listOf(scene?.regions)) {
    const key = readFlag(region, HUB_TRAP_FLAG);
    if (typeof key === 'string' && key) keys.add(key);
  }
  return keys;
}

/**
 * Create one of those Regions with its top-left corner at `point`.
 * @param {object} scene
 * @param {{ x: number, y: number }} point
 * @param {{ behavior: object, options: { flags?: object } }} spec
 * @param {object} [flags] more system flags for the Region (the scenario's mark)
 * @returns {Promise<object|null>}
 */
export function createScenarioRegion(scene, point, spec, flags = {}) {
  return createObstacleRegion(scene, point, spec.behavior, { ...spec.options, flags: { ...flags, ...spec.options.flags } });
}
