/**
 * The GM's side of the placed obstacles on a scene: list them (traps, caches, doors that are locked or hidden) with the
 * facts the Obstacles window shows, and the writes it offers: Arm and Disarm, Reveal and Hide, Reset for a new session,
 * Refresh from item and asking a crawler to search. Everything is read by the readers the hosts already have (the lock
 * host, the hidden-door flag, `isHiddenBehavior`, the Difficulty specs) and written through them or the behavior's own
 * update; nothing here re-derives a Difficulty and nothing crosses clients. A write never blocks: the GM adjudicates.
 */
import { langText } from '../../utils/lang-text.mjs';
import { difficultyFor } from '../../utils/roll/check-difficulty.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { hiddenOf, isSecretDoor, hasHiddenFlag, revealedDoorUpdate } from '../../utils/obstacle/hidden-door-flag.mjs';
import { wallLockHost, cacheLockHost, hasLockFlag, isLockedDoor } from '../../utils/obstacle/lock-host.mjs';
import { distanceToRegion, distanceToWall } from '../../utils/obstacle/obstacles-in-reach.mjs';
import { LOCK_TAGS } from '../../data/tag-vocabulary.mjs';
import { TRAP_BEHAVIOR_TYPE, CACHE_BEHAVIOR_TYPE } from '../../data/rules/trap-rules.mjs';
import { hasConcealmentTag } from '../../data/rules/detect-rules.mjs';
import { obstacleDifficultySpec } from '../../data/rules/obstacle-rules.mjs';
import { lockDifficultySpec, lockTierOf } from '../../data/rules/lock-rules.mjs';
import { isHiddenBehavior, revealObstacle, askForPerception } from './obstacle-detect.mjs';
import { enableTeleportBehaviors } from './trap-spring.mjs';
import { disarmTrap } from './trap-disarm.mjs';
import { regionVisibility, trapDataFromItem, cacheDataFromItem } from '../../utils/obstacle/region-data.mjs';

const text = langText({
  'COG.Obstacle.Overview.NameTrap': 'Trap',
  'COG.Obstacle.Overview.NameCache': 'Hiding place',
  'COG.Obstacle.Overview.NameDoor': 'Door {n}'
});

const STATE_LOCKED = `${LOCK_TAGS.statePrefix}locked`;

const listOf = (coll) => (!coll ? [] : (Array.isArray(coll.contents) ? coll.contents : Array.from(coll.values?.() ?? coll)));
const resolveDoc = (uuid) => {
  if (!uuid || typeof uuid !== 'string') return null;
  try { return globalThis.fromUuidSync?.(uuid) ?? null; } catch { return null; }
};

/** The kinds a listing holds. */
export const OBSTACLE_KINDS = Object.freeze({ trap: 'trap', cache: 'cache', door: 'door', generator: 'generator' });

const findDifficulty = (spec, floor) => difficultyFor(spec, { floor });

/** The facts of a trap behavior. */
function trapEntry(behavior, floor) {
  const sys = behavior.system ?? {};
  return {
    kind: OBSTACLE_KINDS.trap, doc: behavior, uuid: behavior.uuid, name: sys.name || behavior.parent?.name || text('COG.Obstacle.Overview.NameTrap'),
    hidden: isHiddenBehavior(behavior), armed: sys.state?.armed !== false, disarmed: Number(sys.state?.disarmed) || 0,
    sourceUuid: sys.sourceUuid ?? '', find: findDifficulty(sys.findSpec ?? obstacleDifficultySpec(sys.trap), floor), pick: null
  };
}

/** The facts of a cache behavior. */
function cacheEntry(behavior, floor) {
  const sys = behavior.system ?? {};
  const host = cacheLockHost(behavior);
  const lock = host.read();
  const locked = host.isLocked();
  return {
    kind: OBSTACLE_KINDS.cache, doc: behavior, uuid: behavior.uuid, name: sys.name || behavior.parent?.name || text('COG.Obstacle.Overview.NameCache'),
    hidden: isHiddenBehavior(behavior), hasBox: sys.hasBox === true, opened: sys.state?.opened === true, openedBy: sys.state?.openedBy ?? '',
    locked, lockState: lock.state, sourceUuid: sys.sourceUuid ?? '',
    find: hasConcealmentTag(sys.tags) ? findDifficulty(sys.findSpec ?? obstacleDifficultySpec(sys), floor) : null,
    pick: locked ? findDifficulty(lockDifficultySpec(lock, lockTierOf(lock), { floor }), floor) : null
  };
}

/** The facts of a door wall that is locked, has a lock or is hidden. `n` numbers the doors on the scene. */
function doorEntry(wall, n, floor) {
  const host = wallLockHost(wall);
  const lock = host.read();
  const secret = isSecretDoor(wall);
  const locked = isLockedDoor(wall);
  return {
    kind: OBSTACLE_KINDS.door, doc: wall, uuid: wall.uuid, name: text('COG.Obstacle.Overview.NameDoor', { n }), hidden: secret,
    locked, lockState: lock.state, sourceUuid: '',
    find: hasHiddenFlag(wall) || secret ? findDifficulty(obstacleDifficultySpec(hiddenOf(wall)), floor) : null,
    pick: locked ? findDifficulty(lockDifficultySpec(lock, lockTierOf(lock), { floor }), floor) : null
  };
}

/**
 * Every trap, cache and door of interest on a scene: the enabled and disabled trap and cache behaviors, and the door walls
 * that are hidden, locked or configured with a lock or a hidden-door flag. An ordinary door is not listed.
 * @param {object} scene
 * @param {{ floor?: number }} [options]
 * @returns {object[]} entries `{ kind, doc, uuid, name, hidden, ... find, pick }`, traps then caches then doors
 */
export function listObstacles(scene, { floor = getCurrentFloor() } = {}) {
  const traps = [];
  const caches = [];
  for (const region of listOf(scene?.regions)) {
    for (const behavior of listOf(region.behaviors)) {
      if (behavior.type === TRAP_BEHAVIOR_TYPE) traps.push(trapEntry(behavior, floor));
      else if (behavior.type === CACHE_BEHAVIOR_TYPE) caches.push(cacheEntry(behavior, floor));
    }
  }
  const walls = listOf(scene?.walls).filter((w) => Number(w.door) > 0);
  const doors = walls.map((wall, index) => ({ wall, n: index + 1 }))
    .filter(({ wall }) => isSecretDoor(wall) || isLockedDoor(wall) || hasLockFlag(wall) || hasHiddenFlag(wall))
    .map(({ wall, n }) => doorEntry(wall, n, floor));
  return [...traps, ...caches, ...doors];
}

// ---------------------------------------------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------------------------------------------

/** Hide a Region again: from everyone but the GM. Only a Region shown to all is changed (a player's own trap stays theirs). */
async function hideRegion(region) {
  if (region && Number(region.visibility) === regionVisibility().ALWAYS) await region.update({ visibility: regionVisibility().GAMEMASTER });
}

/**
 * Arm or disarm a trap by hand. Armed: no disarm checks done and the Teleport Token behaviours that share its Region back on.
 * Disarmed: what a finished disarm does (not armed, those behaviours off).
 * @param {object} behavior a trap behavior
 * @param {boolean} armed
 */
export async function setTrapArmed(behavior, armed) {
  if (!armed) return disarmTrap(behavior);
  await behavior.update({ 'system.state.armed': true, 'system.state.disarmed': 0 });
  return enableTeleportBehaviors(behavior.parent);
}

/**
 * Show a trap, cache or hidden door to everyone, or hide it again. A door goes back to a secret door; a trap or cache forgets
 * who found it and its Region is the GM's again.
 * @param {object} entry a `listObstacles` entry
 * @param {boolean} hidden
 */
export async function setObstacleHidden(entry, hidden) {
  if (entry.kind === OBSTACLE_KINDS.door) {
    return entry.doc.update(hidden ? { door: globalThis.CONST?.WALL_DOOR_TYPES?.SECRET ?? 2 } : revealedDoorUpdate());
  }
  if (!hidden) return revealObstacle({ kind: entry.kind, doc: entry.doc }, { finder: null });
  await entry.doc.update({ 'system.state.found': [] });
  return hideRegion(entry.doc.parent);
}

/**
 * Put one obstacle back as it stood at the start of a session. A trap: found, disarmed, warned and sprung time cleared and its
 * Region hidden again. A cache: found, opened and opened-by cleared, hidden again when it is concealed, and its lock locked
 * again with nobody having picked it. A door: its lock locked again with nobody having picked it, and a configured hidden
 * door a secret door again. Arming is a separate button.
 * @param {object} entry a `listObstacles` entry
 */
export async function resetObstacle(entry) {
  const { doc } = entry;
  if (entry.kind === OBSTACLE_KINDS.trap) {
    await doc.update({ 'system.state.found': [], 'system.state.disarmed': 0, 'system.state.warned': [], 'system.state.sprungAt': 0 });
    return hideRegion(doc.parent);
  }
  if (entry.kind === OBSTACLE_KINDS.cache) {
    await doc.update({ 'system.state.found': [], 'system.state.opened': false, 'system.state.openedBy': '' });
    if (hasConcealmentTag(doc.system?.tags)) await hideRegion(doc.parent);
    const host = cacheLockHost(doc);
    if (host.read().state !== STATE_LOCKED) {
      await host.setLocked(true);
      await host.write({ pickedBy: '' });
    }
    return undefined;
  }
  const hideAgain = hasHiddenFlag(doc) && !isSecretDoor(doc) ? { door: globalThis.CONST?.WALL_DOOR_TYPES?.SECRET ?? 2 } : {};
  if (hasLockFlag(doc)) return wallLockHost(doc).relock(hideAgain);
  return Object.keys(hideAgain).length ? doc.update(hideAgain) : undefined;
}

/**
 * Copy the source item's fields onto a placed trap or cache again: its name, picture, tags and trap fields (a trap) or prize
 * rows (a cache). The placement's state and who placed it stay. With the source item gone, nothing is written.
 * @param {object} entry a `listObstacles` entry
 * @returns {Promise<{ done: boolean, reason?: 'no-source' }>}
 */
export async function refreshFromItem(entry) {
  const item = entry.kind === OBSTACLE_KINDS.door ? null : resolveDoc(entry.sourceUuid);
  if (!item) return { done: false, reason: 'no-source' };
  if (entry.kind === OBSTACLE_KINDS.trap) {
    const { name, img, tags, sourceUuid, trap } = trapDataFromItem(item);
    await entry.doc.update({ 'system.name': name, 'system.img': img, 'system.tags': tags, 'system.sourceUuid': sourceUuid, 'system.trap': trap });
  } else {
    const { name, img, tags, sourceUuid, box } = cacheDataFromItem(item);
    await entry.doc.update({ 'system.name': name, 'system.img': img, 'system.tags': tags, 'system.sourceUuid': sourceUuid, 'system.box': box });
  }
  return { done: true };
}

// ---------------------------------------------------------------------------------------------------------------
// Where it is
// ---------------------------------------------------------------------------------------------------------------

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** The middle of a Region shape's bounds, in scene pixels. */
const SHAPE_CENTRE = Object.freeze({
  circle: (shape) => ({ x: num(shape.x), y: num(shape.y) }),
  ellipse: (shape) => ({ x: num(shape.x), y: num(shape.y) }),
  polygon: (shape) => {
    const points = Array.isArray(shape.points) ? shape.points.map(num) : [];
    const xs = points.filter((_, i) => i % 2 === 0);
    const ys = points.filter((_, i) => i % 2 === 1);
    return xs.length ? { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 } : null;
  },
  rectangle: (shape) => ({ x: num(shape.x) + num(shape.width) / 2, y: num(shape.y) + num(shape.height) / 2 })
});
const shapeCentre = (shape) => (SHAPE_CENTRE[shape.type] ?? SHAPE_CENTRE.rectangle)(shape);

/**
 * Where an obstacle is on the scene, in pixels: the middle of its Region's first shape, of a door's wall or of a generator's token.
 * @param {object} entry a `listObstacles` entry
 * @returns {{ x: number, y: number }|null}
 */
function obstacleCentre(entry) {
  if (entry.kind === OBSTACLE_KINDS.generator) {
    const size = num(entry.doc.parent?.grid?.size) || 100;
    return { x: num(entry.doc.x) + (num(entry.doc.width) || 1) * size / 2, y: num(entry.doc.y) + (num(entry.doc.height) || 1) * size / 2 };
  }
  if (entry.kind === OBSTACLE_KINDS.door) {
    const c = Array.isArray(entry.doc.c) ? entry.doc.c.map(num) : [];
    return c.length >= 4 ? { x: (c[0] + c[2]) / 2, y: (c[1] + c[3]) / 2 } : null;
  }
  const shape = listOf(entry.doc.parent?.shapes).find((s) => s && s.hole !== true);
  return shape ? shapeCentre(shape) : null;
}

/** Centre the canvas on an obstacle, when the scene is the one being viewed. */
export function panToObstacle(entry) {
  const point = obstacleCentre(entry);
  const scene = entry.kind === OBSTACLE_KINDS.door || entry.kind === OBSTACLE_KINDS.generator ? entry.doc.parent : entry.doc.parent?.parent;
  if (!point || !globalThis.canvas?.animatePan || globalThis.canvas.scene?.id !== scene?.id) return false;
  globalThis.canvas.animatePan(point);
  return true;
}

/**
 * The crawler token on the scene nearest to an obstacle: the one to ask to search.
 * @param {object} scene
 * @param {object} entry a `listObstacles` entry
 * @returns {object|null} a TokenDocument
 */
export function nearestCrawlerToken(scene, entry) {
  let best = null;
  let bestDistance = Infinity;
  for (const token of listOf(scene?.tokens)) {
    if (token.actor?.type !== 'crawler') continue;
    const d = entry.kind === OBSTACLE_KINDS.door ? distanceToWall(token, entry.doc) : distanceToRegion(token, entry.doc.parent);
    if (best === null || d < bestDistance) { best = token; bestDistance = d; }
  }
  return best;
}

/**
 * Whisper a crawler's owners a button that rolls Perception at the GM's call (the notice area's Ask).
 * @param {object} token a TokenDocument
 */
export const askCrawlerToSearch = (token) => askForPerception(null, { tokenUuid: token?.uuid });
