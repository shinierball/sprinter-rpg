/**
 * The Mob Creator's generator block: the spec a draft holds under `spec.generator` (null = not a generator), the coercion of every
 * control that writes it, and the two skills a generator that explodes carries (Self Destruct and the Contingency that uses it
 * at 0 Health Bars). Pure data and functions: the draft calls them, the Generator stage shows them, and `buildMobActorData` turns
 * the block into `system.generator` (through `generatorConfigOf`, which keeps only the stored fields).
 */
import { buildPayload } from '../builders/item-payload.mjs';
import { selfDestructSkillSpec, contingencySkillSpec } from '../builders/contingency-specs.mjs';
import { GENERATOR_KILL_SCOPES, GENERATOR_ON_DISARM, GENERATOR_PRODUCE_MODES, GENERATOR_SPAWN_MODES, GENERATOR_SKILL_DISARM, SELF_DESTRUCT_IDENTIFIER } from '../rules/generator-rules.mjs';
import { DEFAULT_DISARM_CHECKS } from '../rules/obstacle-rules.mjs';
import { SELF_DESTRUCT_DEFAULT_GRADE, SOUL_CRYSTAL_GRADE_FACES } from '../rules/self-destruct-rules.mjs';
import { SKILL_MAX_RANK } from '../../utils/skill/rank-limits.mjs';
import { getRowKind } from '../../utils/row-kinds.mjs';
import { DEFAULT_DISARM_QUERY } from '../../models/fields/trap-fields.mjs';

/** The Self Destruct grades a generator can have, strongest die first (`SOUL_CRYSTAL_GRADE_FACES`). */
export const SELF_DESTRUCT_GRADES = Object.freeze(Object.keys(SOUL_CRYSTAL_GRADE_FACES));

/** The Health Bars at which a generator's Contingency uses Self Destruct: none left. */
const EXPLODES_AT_BARS = 0;

const asInt = (raw) => {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};
const atLeast = (min, fallback) => (raw) => {
  const n = asInt(raw);
  return n === null ? fallback : Math.max(min, n);
};
const text = (raw) => String(raw ?? '').trim();
const flag = (raw) => raw === true || raw === 'true';
const oneOf = (allowed, fallback) => (raw) => (allowed.includes(String(raw)) ? String(raw) : fallback);

/** The controls of the block itself, by path: the coercion each value goes through. Anything else is refused. */
const GENERATOR_FIELDS = Object.freeze({
  key: text,
  'produce.mode': oneOf(GENERATOR_PRODUCE_MODES, 'actor'),
  'produce.uuid': text,
  'produce.tableUuid': text,
  'produce.zone': text,
  spawnMode: oneOf(GENERATOR_SPAWN_MODES, 'auto'),
  'caps.maxAlive': atLeast(0, 0),
  'caps.budget': atLeast(0, 0),
  'caps.lifetimeRounds': atLeast(0, 0),
  onDisarm: oneOf(GENERATOR_ON_DISARM, 'inert'),
  explodes: flag,
  grade: oneOf(SELF_DESTRUCT_GRADES, SELF_DESTRUCT_DEFAULT_GRADE),
  rankFollowsFloor: flag,
  rank: (raw) => Math.min(SKILL_MAX_RANK, atLeast(1, 1)(raw))
});

/** The controls of a trigger row, by key. `kind` is checked against the registry by the caller. */
const TRIGGER_FIELDS = Object.freeze({
  count: atLeast(0, 1),
  every: atLeast(1, 1),
  startRound: atLeast(1, 1),
  scope: oneOf(GENERATOR_KILL_SCOPES, 'scene'),
  range: atLeast(0, 0),
  includeOwn: flag
});

/** The controls of a disarm row, by key. `dc` blank is null (the Unopposed Difficulty at the Floor). */
const DISARM_FIELDS = Object.freeze({
  checks: atLeast(1, DEFAULT_DISARM_CHECKS),
  dc: (raw) => asInt(raw),
  key: text,
  consume: flag
});

/** The two row lists of a generator, by the key the stage uses: the spec list, the row-kind array, the field coercions and the id prefix. */
export const GENERATOR_ROW_LISTS = Object.freeze({
  triggers: Object.freeze({ array: 'generatorTriggers', fields: TRIGGER_FIELDS, prefix: 'trigger' }),
  disarms: Object.freeze({ array: 'generatorDisarms', fields: DISARM_FIELDS, prefix: 'disarm' })
});

const emptyQuery = () => ({ all: [], any: [], none: [] });
const cloneQuery = (query) => ({ all: [...query.all], any: [...query.any], none: [...query.none] });

/** The first `<prefix>-<n>` no row of the list has: row ids stay unique within a generator. */
function freeRowId(list, prefix) {
  const taken = new Set(list.map((row) => row.id));
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

/**
 * A blank trigger row of a kind (a round trigger by default).
 * @param {object[]} list the rows already there (for the id)
 * @param {string} [kind]
 */
const newTriggerRow = (list, kind = 'round') => ({
  id: freeRowId(list, GENERATOR_ROW_LISTS.triggers.prefix), kind, count: 1, every: 1, startRound: 1, scope: 'scene', range: 0, query: emptyQuery(), includeOwn: false
});

/** A blank disarm row of a kind; a skill disarm starts on a trap's skills (the trap skill group, no Passives). */
const newDisarmRow = (list, kind = GENERATOR_SKILL_DISARM) => ({
  id: freeRowId(list, GENERATOR_ROW_LISTS.disarms.prefix), kind, checks: DEFAULT_DISARM_CHECKS, dc: null, query: kind === GENERATOR_SKILL_DISARM ? cloneQuery(DEFAULT_DISARM_QUERY) : emptyQuery(), key: '', consume: false
});

/** A new generator block: one round trigger, no caps, no disarm, and it explodes when destroyed (grade E, its Rank follows the Floor). */
export function newGeneratorSpec() {
  return {
    key: '',
    produce: { mode: 'actor', uuid: '', tableUuid: '', zone: '' },
    spawnMode: 'auto',
    caps: { maxAlive: 0, budget: 0, lifetimeRounds: 0 },
    triggers: [newTriggerRow([])],
    disarms: [],
    onDisarm: 'inert',
    explodes: true,
    grade: SELF_DESTRUCT_DEFAULT_GRADE,
    rankFollowsFloor: true,
    rank: 1
  };
}

/**
 * Write one control of the block. The value is coerced by the control's path; a path with no control is refused.
 * @param {object} generator `spec.generator`, changed in place
 * @returns {boolean} whether the path is a control
 */
export function setGeneratorField(generator, path, value) {
  if (!Object.hasOwn(GENERATOR_FIELDS, path)) return false;
  const keys = path.split('.');
  const last = keys.pop();
  const holder = keys.reduce((node, key) => node[key], generator);
  holder[last] = GENERATOR_FIELDS[path](value);
  return true;
}

/**
 * Add a row to a list, of a registered kind.
 * @param {object} generator
 * @param {'triggers'|'disarms'} list
 * @param {string} [kind] a kind of the list's row array; the list's default when omitted
 * @returns {number} the new row's index, or -1 for an unknown list or kind
 */
export function addGeneratorRow(generator, list, kind) {
  const def = GENERATOR_ROW_LISTS[list];
  if (!def) return -1;
  if (kind !== undefined && !getRowKind(def.array, String(kind))) return -1;
  const rows = generator[list];
  rows.push(list === 'triggers' ? newTriggerRow(rows, kind) : newDisarmRow(rows, kind));
  return rows.length - 1;
}

/** Remove a row of a list. */
export function removeGeneratorRow(generator, list, index) {
  const rows = generator[list];
  const at = Number(index);
  if (!GENERATOR_ROW_LISTS[list] || !Number.isInteger(at) || at < 0 || at >= rows.length) return false;
  rows.splice(at, 1);
  return true;
}

/**
 * Write one control of a row: `kind` (a registered kind of the list's array) or a field of the list. Choosing a skill disarm on a
 * row with no query starts it on a trap's skills.
 * @returns {boolean} whether the row and the control exist
 */
export function setGeneratorRowField(generator, list, index, key, value) {
  const def = GENERATOR_ROW_LISTS[list];
  const row = def ? generator[list][Number(index)] : null;
  if (!row) return false;
  if (key === 'kind') {
    if (!getRowKind(def.array, String(value))) return false;
    row.kind = String(value);
    const empty = !row.query.all.length && !row.query.any.length && !row.query.none.length;
    if (list === 'disarms' && row.kind === GENERATOR_SKILL_DISARM && empty) row.query = cloneQuery(DEFAULT_DISARM_QUERY);
    return true;
  }
  if (!Object.hasOwn(def.fields, key)) return false;
  row[key] = def.fields[key](value);
  return true;
}

/**
 * The Self Destruct and Contingency of a generator that explodes, as item creation data (what `buildPayload('skill', ...)` gives),
 * or an empty list when it does not. Self Destruct is floor-ranked (Table 75's dice at the world's Floor) unless the author set
 * its own Rank; the Contingency uses it once a day at 0 Health Bars.
 * @param {object} generator `spec.generator`
 * @returns {object[]}
 */
export function explosionItemsOf(generator) {
  if (!generator?.explodes) return [];
  const blast = selfDestructSkillSpec({ grade: generator.grade, rank: generator.rank, rankSource: generator.rankFollowsFloor ? 'floor' : 'own' });
  const trigger = contingencySkillSpec({ event: 'bars', atBars: EXPLODES_AT_BARS, identifier: SELF_DESTRUCT_IDENTIFIER, holds: 1, oncePer: 'day', limit: 1 });
  return [buildPayload('skill', blast), buildPayload('skill', trigger)];
}
