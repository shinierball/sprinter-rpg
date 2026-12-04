/**
 * Obstacles: the traps, locks, hidden doors and caches a GM puts on the map (core book pp. 189-196, 258, 268-269). This
 * file holds the registries their rules read, so a module adds a trap kind, a concealment, a lock tier or a check without a
 * schema change (Principle 1), and the one place a typed Difficulty, a maker's Int Mod or the plain formula becomes a
 * `difficultyFor` spec. Every registry has a `register...(def)` that refuses a malformed id or a missing label (the
 * `registerRollPenalty` shape) and exposes its table on `CONFIG.COG`.
 */
import { SYSTEM_ID } from '../../constants.mjs';
import { COG_ROLL_OUTCOMES } from '../../documents/session/roll-outcomes.mjs';
import { LOCK_TAGS, TRAP_TAGS } from '../tag-vocabulary.mjs';

/** World setting key: whether players see the Search button, the Lock prompt and the buttons in an obstacle block. */
export const OBSTACLES_FOR_PLAYERS_SETTING = 'obstaclesForPlayers';

/** Whether players get the obstacle controls. Anything but a stored `false` (an unregistered setting included) reads as on. */
export function obstaclesForPlayers() {
  try {
    return globalThis.game?.settings?.get?.(SYSTEM_ID, OBSTACLES_FOR_PLAYERS_SETTING) !== false;
  } catch {
    return true;
  }
}

/** Successful disarm checks a trap needs unless its author says more (p. 258: a simple trap takes one roll). */
export const DEFAULT_DISARM_CHECKS = 1;

/** Detect Trap finds a magical trap from this Rank (p. 189). */
const DETECT_MAGIC_RANK = 5;
/** Detect Trap Rank 15: the party has Advantage on its first Check to avoid or escape the trap's effects (p. 189). */
const DETECT_PARTY_ADVANTAGE_RANK = 15;
/** The Rank at which Perception halves each of its penalties (p. 196). */
const PERCEPTION_HALVING_RANKS = Object.freeze({ clutter: 5, window: 10, range: 15 });
/** Investigation takes 10 minutes, 5 from Rank 10 (p. 194). */
const INVESTIGATION_MINUTES = 10;
const INVESTIGATION_FAST_MINUTES = 5;
const INVESTIGATION_FAST_RANK = 10;

/**
 * The most targets one search result lists on a card flag: a scene with more obstacles in reach than this cuts the GM copy
 * short rather than writing an unbounded message. Table tooling, not a rule.
 */
export const MAX_OBSTACLE_RESULT_TARGETS = 50;

const ID_PATTERN = /^[a-z][a-z0-9_.-]*$/;
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const cleanText = (v) => (typeof v === 'string' ? v.trim() : '');
const cleanNumber = (v, fallback = 0) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback);
const cleanStrings = (v) => (Array.isArray(v) ? v.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim()) : []);

function refuse(what, id, why) {
  console.warn(`Sprinter RPG | ${what} ${String(id)} was not registered: ${why}.`);
  return false;
}

/** The id and label every definition needs; returns the refusal text, or null when both are fine. */
const identityProblem = (def) => {
  if (typeof def?.id !== 'string' || !ID_PATTERN.test(def.id)) return 'the id is not valid';
  if (!cleanText(def.label)) return 'a label is required';
  return null;
};

// ---------------------------------------------------------------------------------------------------------------
// Trap kinds (p. 269)
// ---------------------------------------------------------------------------------------------------------------

/**
 * @typedef {{ avoid?: object, effects?: object }} TrapStarter the fields "Fill from kind" gives an empty trap
 * @typedef {{ id: string, tag: string, label: string, starter: TrapStarter }} TrapKindDef
 */
/** @type {Record<string, TrapKindDef>} The registry. `CONFIG.COG.trapKinds === TRAP_KINDS`. */
export const TRAP_KINDS = {};

/**
 * Add a trap kind: a label and the starting fields it gives a new trap. The kind carries no mechanics.
 * @param {{ id: string, label: string, starter?: TrapStarter }} def
 * @returns {boolean}
 */
export function registerTrapKind(def) {
  const problem = identityProblem(def);
  if (problem) return refuse('Trap kind', def?.id, problem);
  const starter = isPlainObject(def.starter) ? def.starter : {};
  TRAP_KINDS[def.id] = {
    id: def.id,
    tag: `${TRAP_TAGS.kindPrefix}${def.id}`,
    label: cleanText(def.label),
    starter: { ...(isPlainObject(starter.avoid) ? { avoid: { ...starter.avoid } } : {}), ...(isPlainObject(starter.effects) ? { effects: { ...starter.effects } } : {}) }
  };
  return true;
}

// Dungeon and crafted traps deal Xd6 (X the Floor), which is a blank `dice`; the others start with no damage line.
registerTrapKind({ id: 'dungeon', label: 'COG.Obstacle.TrapKind.dungeon', starter: {} });
registerTrapKind({ id: 'crafted', label: 'COG.Obstacle.TrapKind.crafted', starter: {} });
registerTrapKind({ id: 'psychological', label: 'COG.Obstacle.TrapKind.psychological', starter: { effects: { dice: '0' } } });
// A teleport trap's core Teleport Token behaviour acts on entry by itself, so there is nothing to avoid with a check.
registerTrapKind({ id: 'teleport', label: 'COG.Obstacle.TrapKind.teleport', starter: { avoid: { mode: 'none' }, effects: { dice: '0' } } });
registerTrapKind({ id: 'snare', label: 'COG.Obstacle.TrapKind.snare', starter: { effects: { dice: '0' } } });
registerTrapKind({ id: 'alarm', label: 'COG.Obstacle.TrapKind.alarm', starter: { effects: { dice: '0', alarm: true } } });
registerTrapKind({ id: 'spawn', label: 'COG.Obstacle.TrapKind.spawn', starter: { effects: { dice: '0' } } });

// ---------------------------------------------------------------------------------------------------------------
// Concealment (p. 269): used by traps, hidden doors and caches
// ---------------------------------------------------------------------------------------------------------------

/**
 * @typedef {{
 *   id: string, tag: string, label: string, needed: string, obviousBonus: boolean, extension: string, default: boolean
 * }} ConcealmentDef `needed` is the lowest roll outcome that finds it; `extension` says, when not empty, that the book gives the
 * rule for Detect Trap only and this is its application to doors and caches
 */
/** @type {Record<string, ConcealmentDef>} The registry. `CONFIG.COG.trapConcealment === TRAP_CONCEALMENT`. */
export const TRAP_CONCEALMENT = {};

/**
 * Add a concealment: how well hidden something is and the degree a check must reach to find it.
 * @param {{ id: string, label: string, needed?: string, obviousBonus?: boolean, extension?: string, default?: boolean }} def
 * @returns {boolean}
 */
export function registerConcealment(def) {
  const problem = identityProblem(def);
  if (problem) return refuse('Concealment', def?.id, problem);
  const needed = def.needed ?? COG_ROLL_OUTCOMES.SUCCESS;
  if (!Object.values(COG_ROLL_OUTCOMES).includes(needed)) return refuse('Concealment', def.id, 'needed is not a roll outcome');
  if (def.default === true) for (const other of Object.values(TRAP_CONCEALMENT)) other.default = false;
  TRAP_CONCEALMENT[def.id] = {
    id: def.id,
    tag: `${TRAP_TAGS.concealmentPrefix}${def.id}`,
    label: cleanText(def.label),
    needed,
    obviousBonus: def.obviousBonus === true,
    extension: cleanText(def.extension),
    default: def.default === true
  };
  return true;
}

registerConcealment({ id: 'obvious', label: 'COG.Obstacle.Concealment.obvious', needed: COG_ROLL_OUTCOMES.SUCCESS, obviousBonus: true });
registerConcealment({ id: 'off', label: 'COG.Obstacle.Concealment.off', needed: COG_ROLL_OUTCOMES.SUCCESS, default: true });
registerConcealment({ id: 'hidden', label: 'COG.Obstacle.Concealment.hidden', needed: COG_ROLL_OUTCOMES.AMAZING_SUCCESS, extension: 'COG.Obstacle.Concealment.extension' });

// ---------------------------------------------------------------------------------------------------------------
// Locks (p. 195)
// ---------------------------------------------------------------------------------------------------------------

/**
 * @typedef {{
 *   id: string, tag: string, label: string, mode: 'unopposed'|'opposed', dcShift: number, bashShift: number, toolsWaived: boolean
 * }} LockTierDef
 */
/** @type {Record<string, LockTierDef>} The registry. `CONFIG.COG.lockTiers === LOCK_TIERS`. */
export const LOCK_TIERS = {};

/**
 * Add a lock tier: how its Difficulty is worked out and what tools it needs. Both shifts are 0 in the core tiers; the book
 * leaves a harder lock's number to the GM (p. 195).
 * @param {{ id: string, label: string, mode?: 'unopposed'|'opposed', dcShift?: number, bashShift?: number, toolsWaived?: boolean }} def
 * @returns {boolean}
 */
export function registerLockTier(def) {
  const problem = identityProblem(def);
  if (problem) return refuse('Lock tier', def?.id, problem);
  if (def.mode !== undefined && !['unopposed', 'opposed'].includes(def.mode)) return refuse('Lock tier', def.id, 'mode is unopposed or opposed');
  LOCK_TIERS[def.id] = {
    id: def.id,
    tag: `${LOCK_TAGS.tierPrefix}${def.id}`,
    label: cleanText(def.label),
    mode: def.mode ?? 'unopposed',
    dcShift: Math.trunc(cleanNumber(def.dcShift)),
    bashShift: Math.trunc(cleanNumber(def.bashShift)),
    toolsWaived: def.toolsWaived === true
  };
  return true;
}

registerLockTier({ id: 'crude', label: 'COG.Obstacle.LockTier.crude', toolsWaived: true });
registerLockTier({ id: 'standard', label: 'COG.Obstacle.LockTier.standard' });
registerLockTier({ id: 'named', label: 'COG.Obstacle.LockTier.named', mode: 'opposed' });

/** @typedef {{ id: string, tag: string, label: string }} LockStateDef */
/** @type {Record<string, LockStateDef>} The registry. `CONFIG.COG.lockStates === LOCK_STATES`. */
export const LOCK_STATES = {};

/**
 * Add a core lock state (the states are the engine's: a module does not add one).
 * @param {{ id: string, label: string }} def
 * @returns {boolean}
 */
function registerLockState(def) {
  const problem = identityProblem(def);
  if (problem) return refuse('Lock state', def?.id, problem);
  LOCK_STATES[def.id] = { id: def.id, tag: `${LOCK_TAGS.statePrefix}${def.id}`, label: cleanText(def.label) };
  return true;
}

registerLockState({ id: 'locked', label: 'COG.Obstacle.LockState.locked' });
registerLockState({ id: 'picked', label: 'COG.Obstacle.LockState.picked' });
registerLockState({ id: 'broken', label: 'COG.Obstacle.LockState.broken' });

// ---------------------------------------------------------------------------------------------------------------
// Search checks (pp. 189, 194, 196)
// ---------------------------------------------------------------------------------------------------------------

/**
 * @typedef {{
 *   id: string, label: string, query: object, finds: string[], minutes: number, fastRank: number|null, fastMinutes: number|null,
 *   scanSituation: string, magicRank: number|null, partyAdvantageRank: number|null, halving: Record<string, number>|null
 * }} ObstacleCheckDef `query` is the tag query that finds the skill (never its name); `finds` what it can find
 * (`trap`, `door`, `cache`, `trap-obvious`); `halving` the Rank at which each Perception penalty halves
 */
/** @type {Record<string, ObstacleCheckDef>} The registry. `CONFIG.COG.obstacleChecks === OBSTACLE_CHECKS`. */
export const OBSTACLE_CHECKS = {};

/**
 * Add a check the Search window offers.
 * @param {{ id: string, label: string, query: object, finds?: string[], minutes?: number, fastRank?: number, fastMinutes?: number, scanSituation?: string, magicRank?: number, partyAdvantageRank?: number, halving?: Record<string, number> }} def
 * @returns {boolean}
 */
export function registerObstacleCheck(def) {
  const problem = identityProblem(def);
  if (problem) return refuse('Obstacle check', def?.id, problem);
  if (!isPlainObject(def.query)) return refuse('Obstacle check', def.id, 'a tag query is required');
  const rank = (v) => (Number.isFinite(Number(v)) && v !== null && v !== undefined && v !== '' ? Math.max(0, Math.trunc(Number(v))) : null);
  OBSTACLE_CHECKS[def.id] = {
    id: def.id,
    label: cleanText(def.label),
    query: def.query,
    finds: cleanStrings(def.finds),
    minutes: Math.max(0, Math.trunc(cleanNumber(def.minutes))),
    fastRank: rank(def.fastRank),
    fastMinutes: rank(def.fastMinutes),
    scanSituation: cleanText(def.scanSituation),
    magicRank: rank(def.magicRank),
    partyAdvantageRank: rank(def.partyAdvantageRank),
    halving: isPlainObject(def.halving) ? Object.fromEntries(Object.entries(def.halving).map(([k, v]) => [k, rank(v)]).filter(([, v]) => v !== null)) : null
  };
  return true;
}

registerObstacleCheck({
  id: 'detect-trap',
  label: 'COG.Obstacle.Check.detect-trap',
  query: { any: ['id.skill.detect-trap'] },
  finds: ['trap'],
  scanSituation: 'situation.trap_scan',
  magicRank: DETECT_MAGIC_RANK,
  partyAdvantageRank: DETECT_PARTY_ADVANTAGE_RANK
});
registerObstacleCheck({
  id: 'perception',
  label: 'COG.Obstacle.Check.perception',
  query: { any: ['id.skill.perception'] },
  finds: ['door', 'cache', 'trap-obvious'],
  halving: PERCEPTION_HALVING_RANKS
});
registerObstacleCheck({
  id: 'investigation',
  label: 'COG.Obstacle.Check.investigation',
  query: { any: ['id.skill.investigation'] },
  finds: ['door', 'cache', 'trap-obvious'],
  minutes: INVESTIGATION_MINUTES,
  fastRank: INVESTIGATION_FAST_RANK,
  fastMinutes: INVESTIGATION_FAST_MINUTES
});

// ---------------------------------------------------------------------------------------------------------------
// Check kinds: what settles a card that carries an `obstacle` reference (the pet check kinds' place)
// ---------------------------------------------------------------------------------------------------------------

/**
 * @typedef {{
 *   id: string,
 *   settle: (message: object, ctx: { record: object, ref: object, prior: string|null, outcome: string }) => Promise<{ result: object, gmCopy?: object }|null|undefined>,
 *   queueKey?: (ref: object) => string,
 *   buttons?: Record<string, (message: object, data: object) => Promise<unknown>>
 * }} ObstacleCheckKindDef
 */
/** @type {Record<string, ObstacleCheckKindDef>} The registry. `CONFIG.COG.obstacleCheckKinds === OBSTACLE_CHECK_KINDS`. Core entries: none yet. */
export const OBSTACLE_CHECK_KINDS = {};

/**
 * Add a kind of obstacle check (a search, an avoid, a pick, a bash, a disarm). `settle` runs on the active GM's client for the
 * card's first posting and again for every change to the card, with the card's degree as `outcome` and the best degree already
 * settled as `prior` (so it applies only what the new degree adds); `buttons` are the card's GM or player buttons by id, called with the message and the button's data.
 * @param {ObstacleCheckKindDef} def
 * @returns {boolean}
 */
export function registerObstacleCheckKind(def) {
  if (typeof def?.id !== 'string' || !ID_PATTERN.test(def.id)) return refuse('Obstacle check kind', def?.id, 'the id is not valid');
  if (typeof def.settle !== 'function') return refuse('Obstacle check kind', def.id, 'settle is required');
  const buttons = isPlainObject(def.buttons) ? Object.fromEntries(Object.entries(def.buttons).filter(([, fn]) => typeof fn === 'function')) : {};
  OBSTACLE_CHECK_KINDS[def.id] = {
    id: def.id,
    settle: def.settle,
    ...(typeof def.queueKey === 'function' ? { queueKey: def.queueKey } : {}),
    buttons
  };
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// The Difficulty of an obstacle
// ---------------------------------------------------------------------------------------------------------------

const wholeOrNull = (v) => (v === null || v === undefined || v === '' || typeof v === 'boolean' || !Number.isFinite(Number(v)) ? null : Math.trunc(Number(v)));

/**
 * The `difficultyFor` spec for an obstacle's find, pick or disarm: a typed `dc` wins (p. 59: the GM may set any Difficulty),
 * else a maker's Int Mod gives the Int-Opposed `10 + maker Int Mod + Floor` (p. 268), else `mode` (`'unopposed'`,
 * `10 + 2 × Floor`, p. 268; or `'stat'`, `10 + Floor`, p. 59). Nothing re-derives a formula.
 * @param {{ dc?: number|null, maker?: { name?: string, intMod?: number|null } }|null} obstacle
 * @param {{ mode?: 'unopposed'|'stat' }} [options]
 * @returns {{ mode: string, value?: number, stat?: string, foe?: { name: string, mod: number } }}
 */
export function obstacleDifficultySpec(obstacle, { mode = 'unopposed' } = {}) {
  const dc = wholeOrNull(obstacle?.dc);
  if (dc !== null) return { mode: 'typed', value: dc };
  const intMod = wholeOrNull(obstacle?.maker?.intMod);
  if (intMod !== null) return { mode: 'opposed', stat: 'int', foe: { name: cleanText(obstacle?.maker?.name), mod: intMod } };
  return { mode };
}
