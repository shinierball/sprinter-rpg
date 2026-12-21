/**
 * src/documents/hub/scenario-regions.mjs
 * The Regions a scenario run puts on a scene beside its tokens (10.95 D6, D7): a trap row becomes the trap Region a dropped trap
 * item makes (one square, GM-only, stamped with the hub trap's key so a second run, or a book map that already holds it, never
 * makes another); an item row becomes a cache Region holding it as the prize (D5, Question 5913 a). The Region data comes from
 * the obstacle module's own builders; nothing here spends an item or asks for a target.
 */
import { TRAP_DROP_SQUARES, TRAP_BEHAVIOR_TYPE, CACHE_BEHAVIOR_TYPE } from '../../data/rules/trap-rules.mjs';
import { hasConcealmentTag } from '../../data/rules/detect-rules.mjs';
import { readFlag } from '../../utils/flags.mjs';
import { HUB_TRAP_FLAG } from '../../utils/hub/trap-key.mjs';
import { createObstacleRegion, regionVisibility, trapDataFromItem, cacheDataFromItem, cacheDataForFoundItem, isBoxItem } from '../obstacle/obstacle-place.mjs';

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
 * The trap Region a hub trap row places: the item's trap fields, GM-only, `TRAP_DROP_SQUARES` square, flagged with the key.
 * @param {object} item the trap item
 * @param {{ trapKey: string, userId?: string }} options
 * @returns {{ behavior: { type: string, name: string, system: object }, options: { visibility: number, squares: number, flags: object } }}
 */
export function trapRegionSpec(item, { trapKey, userId = '' }) {
  return {
    behavior: { type: TRAP_BEHAVIOR_TYPE, name: item.name ?? '', system: trapDataFromItem(item, { userId }) },
    options: { visibility: regionVisibility().GAMEMASTER, squares: TRAP_DROP_SQUARES, flags: { [HUB_TRAP_FLAG]: trapKey } }
  };
}

/**
 * The cache Region a hub item row places: a box item as its own cache, any other item as a cache whose prize is that item.
 * GM-only to see when the item is concealed or the scenario is hidden, else in plain sight.
 * @param {object} item
 * @param {{ hidden?: boolean }} [options]
 */
export function itemRegionSpec(item, { hidden = false } = {}) {
  const data = isBoxItem(item) ? cacheDataFromItem(item) : cacheDataForFoundItem(item);
  const level = regionVisibility();
  return {
    behavior: { type: CACHE_BEHAVIOR_TYPE, name: data.name, system: data },
    options: { visibility: hidden === true || hasConcealmentTag(data.tags) ? level.GAMEMASTER : level.ALWAYS, squares: TRAP_DROP_SQUARES, flags: {} }
  };
}

/**
 * Create one of those Regions with its top-left corner at `point`.
 * @param {object} scene
 * @param {{ x: number, y: number }} point
 * @param {ReturnType<typeof trapRegionSpec>} spec
 * @param {object} [flags] more system flags for the Region (the scenario's mark)
 * @returns {Promise<object|null>}
 */
export function createScenarioRegion(scene, point, spec, flags = {}) {
  return createObstacleRegion(scene, point, spec.behavior, { ...spec.options, flags: { ...flags, ...spec.options.flags } });
}
