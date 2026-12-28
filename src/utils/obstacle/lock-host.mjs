/**
 * The lock host: one shape for "a thing with a lock" so pick, bash, key and open-anyway work the same on a door and, later,
 * on a cache. A cache keeps its lock in the cache behaviour's `lock` field and whether it is locked in its `locked` field (`cacheLockHost`). A wall's lock keeps what core has no field for in the wall flag `lock` (spelled only here, rail 12): the tier,
 * a typed Difficulty or a maker, a key id, the lock's state and the debuffs a failed bash lands. Core's door state is the truth
 * for whether the door is locked (`ds`), so nothing duplicates it. Everything read back is sanitised.
 */
import { readFlag, flagPath, withFlags } from '../flags.mjs';
import { firstScalar, toStringList } from '../first-scalar.mjs';
import { LOCK_TAGS } from '../../data/tag-vocabulary.mjs';
import { CACHE_BEHAVIOR_TYPE } from '../../data/rules/trap-rules.mjs';
import { distanceToWall, distanceToRegion } from './obstacles-in-reach.mjs';

const LOCK_FLAG = 'lock';

const DEFAULT_TIER = `${LOCK_TAGS.tierPrefix}standard`;
const STATE_LOCKED = `${LOCK_TAGS.statePrefix}locked`;
const STATE_PICKED = `${LOCK_TAGS.statePrefix}picked`;
const STATE_BROKEN = `${LOCK_TAGS.statePrefix}broken`;
const STATES = Object.freeze([STATE_LOCKED, STATE_PICKED, STATE_BROKEN]);
const MAX_DEBUFFS = 12;

const isBag = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (raw, max = 200) => String(firstScalar(raw, '') ?? '').trim().slice(0, max);
const wholeOrNull = (raw) => {
  const first = firstScalar(raw, null);
  if (first === null || first === '' || typeof first === 'boolean') return null;
  const n = Number(first);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};
/** A bounded list of short strings from an array or a comma-separated string. */
const listOf = (raw, max) => toStringList(raw).map((v) => v.slice(0, 80)).slice(0, max);

/** Core's door states, read at call time so a Node run without Foundry's constants still answers. */
const DOOR_STATES = () => ({
  closed: globalThis.CONST?.WALL_DOOR_STATES?.CLOSED ?? 0,
  open: globalThis.CONST?.WALL_DOOR_STATES?.OPEN ?? 1,
  locked: globalThis.CONST?.WALL_DOOR_STATES?.LOCKED ?? 2
});

/**
 * Sanitise a lock. Every key is always present.
 * @param {*} raw
 * @returns {{
 *   tier: string, dc: number|null, maker: { name: string, intMod: number|null }, keyId: string, state: string,
 *   bashFailDebuffs: string[], pickedBy: string, trapUuid: string
 * }}
 */
function lockOf(raw) {
  const bag = isBag(raw) ? raw : {};
  const maker = isBag(bag.maker) ? bag.maker : {};
  const state = text(bag.state, 80);
  return {
    tier: text(bag.tier, 80) || DEFAULT_TIER,
    dc: wholeOrNull(bag.dc),
    maker: { name: text(maker.name, 120), intMod: wholeOrNull(maker.intMod) },
    keyId: text(bag.keyId, 120),
    state: STATES.includes(state) ? state : STATE_LOCKED,
    bashFailDebuffs: listOf(bag.bashFailDebuffs, MAX_DEBUFFS),
    pickedBy: text(bag.pickedBy, 200),
    trapUuid: text(bag.trapUuid, 300)
  };
}

/** A lock bag as a cache's `lock` field stores it, sanitised (every key present): what a built cache carries. @param {object} lock */
export const lockBag = (lock) => lockOf(lock);

/** Plain wall data with the lock flag written in (a build step's wall, not a live update): a copy of `data`. @param {object} data @param {object} lock */
export const withWallLock = (data, lock) => withFlags(data, { [LOCK_FLAG]: lockOf(lock) });

/** The update data that writes a wall's lock flag. @param {object} lock */
const lockPatch = (lock) => ({ [flagPath(LOCK_FLAG)]: lockOf(lock) });

/** Whether the GM has configured a wall with a lock (it carries the lock flag). */
export const hasLockFlag = (wallDoc) => isBag(readFlag(wallDoc, LOCK_FLAG));

/** Whether a wall is a door that core has locked. */
export const isLockedDoor = (wallDoc) => Number(wallDoc?.door) > 0 && Number(wallDoc?.ds) === DOOR_STATES().locked;

/**
 * The lock host of a door wall.
 * @param {object} wallDoc a WallDocument
 * @returns {{
 *   kind: 'door', uuid: string, doc: object, anchor: number[], distanceFrom: (token: object) => number,
 *   read: () => ReturnType<typeof lockOf>, write: (patch: object, options?: object) => Promise<unknown>,
 *   isLocked: () => boolean, unlock: (how: 'picked'|'broken', options?: { open?: boolean, by?: string, lock?: object }) => Promise<unknown>
 * }}
 */
export function wallLockHost(wallDoc) {
  const read = () => lockOf(readFlag(wallDoc, LOCK_FLAG));
  return {
    kind: 'door',
    uuid: wallDoc.uuid,
    doc: wallDoc,
    anchor: Array.isArray(wallDoc.c) ? [...wallDoc.c] : [],
    read,
    write: (patch, options = { render: false }) => wallDoc.update(lockPatch({ ...read(), ...patch }), options),
    isLocked: () => isLockedDoor(wallDoc),
    /** How far a token is from the door, in feet. */
    distanceFrom: (token) => distanceToWall(token, wallDoc),
    /** Lock it again for a new session: core's door state goes back to locked and the lock to its locked state with nobody having picked it. `extra` rides in the same write. */
    relock: (extra = {}) => wallDoc.update({ ds: DOOR_STATES().locked, ...lockPatch({ ...read(), state: STATE_LOCKED, pickedBy: '' }), ...extra }),
    /** Unlock it: a pick leaves the door closed, a bash or `open` leaves it open; the lock's state records how. `lock` is merged into the lock in the same write (re-keying). */
    unlock: (how, { open = false, by = '', lock = {} } = {}) => {
      const broken = how === 'broken';
      return wallDoc.update({
        ds: broken || open ? DOOR_STATES().open : DOOR_STATES().closed,
        ...lockPatch({ ...read(), ...lock, state: broken ? STATE_BROKEN : STATE_PICKED, pickedBy: by || read().pickedBy })
      });
    }
  };
}

/** Whether a behavior is a cache its GM has locked. */
const isLockedCache = (behavior) => behavior?.type === CACHE_BEHAVIOR_TYPE && behavior.system?.locked === true;

/**
 * The lock host of a cache behavior. The behavior's `locked` field is the truth for whether it is locked; its `lock` field
 * holds the rest. `read()` never carries a trap: a cache's linked trap is its own `trapUuid`, sprung when it is opened unpicked,
 * so a bash or Open anyway does not spring it a second time. A forced unlock (a bash, or Open anyway) leaves the state `broken`;
 * a pick or a key leaves it `picked`, which is how an open knows it was not forced.
 * @param {object} behavior a RegionBehavior of type `cache`
 * @returns {{
 *   kind: 'cache', uuid: string, doc: object, anchor: number[], distanceFrom: (token: object) => number,
 *   read: () => ReturnType<typeof lockOf>, write: (patch: object, options?: object) => Promise<unknown>,
 *   isLocked: () => boolean, setLocked: (locked: boolean) => Promise<unknown>,
 *   unlock: (how: 'picked'|'broken', options?: { open?: boolean, by?: string, lock?: object }) => Promise<unknown>
 * }}
 */
export function cacheLockHost(behavior) {
  const read = () => ({ ...lockOf(behavior.system?.lock), trapUuid: '' });
  const lockUpdate = (lock) => ({ 'system.lock': lockOf(lock) });
  return {
    kind: 'cache',
    uuid: behavior.uuid,
    doc: behavior,
    anchor: [],
    read,
    write: (patch, options = { render: false }) => behavior.update(lockUpdate({ ...read(), ...patch }), options),
    isLocked: () => isLockedCache(behavior),
    distanceFrom: (token) => distanceToRegion(token, behavior.parent),
    /** Lock or unlock it by hand (the GM's checkbox); locking it sets the state back to locked. */
    setLocked: (locked) => behavior.update({ 'system.locked': locked === true, ...(locked === true ? lockUpdate({ ...read(), state: STATE_LOCKED }) : {}) }, { render: false }),
    unlock: (how, { open = false, by = '', lock = {} } = {}) => behavior.update({
      'system.locked': false,
      ...lockUpdate({ ...read(), ...lock, state: how === 'broken' || open ? STATE_BROKEN : STATE_PICKED, pickedBy: by || read().pickedBy })
    })
  };
}

/** Whether a cache was last unlocked by a pick or a key: its linked trap does not spring on that open. */
export const wasPickedOpen = (behavior) => lockOf(behavior?.system?.lock).state === STATE_PICKED;
