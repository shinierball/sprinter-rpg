import { EFFECT_ITEM_TYPES } from '../../utils/document-types.mjs';
import { isNonEmptyTagQuery, matchesTagQuery } from '../../utils/tag/tag-query.mjs';

/** Grant kinds. Roll, damage, DR and defense modifiers live in the `*Modifiers[]` fields, not here. */
/** What a row's `pick` asks for when the item is received (12.43d): a Skill (grant rows) or a race (reaction rows). */
export const PICK_KINDS = Object.freeze(['skill', 'race']);

/** Whether a row still waits for its pick: it names a kind. An unpicked row is inert until the owner resolves it. */
export const rowWaitsForPick = (row) => PICK_KINDS.includes(row?.pick?.kind);

export const GRANT_KINDS = ['stat', 'skill', 'spell', 'rank_bonus', 'rank_cap', 'rank_raise', 'skill_use'];

/** Where a skill_use row's Rank comes from: '' its own `rank`; 'floor' the current Floor Number. */
export const GRANT_RANK_SOURCES = Object.freeze(['', 'floor']);

/** Where a fixed stat row's value comes from: '' its own `value`; 'floor' the current Floor Number. */
export const GRANT_VALUE_SOURCES = Object.freeze(['', 'floor']);

/** Where a stat row's percent is taken from: '' the unenhanced score plus `beforePercent` flats; 'flats' that score plus every flat stat bonus in force. */
export const GRANT_PERCENT_BASES = Object.freeze(['', 'flats']);

/**
 * Whether a grant row holds for a wearer: its `condition` (a tag query on the wearer's own `self.*` tags, empty = always)
 * matches `tags`. True when no wearer's tags are known (`tags` null or undefined: an item preview, a detector that asks what
 * a piece gives at all).
 * @param {object} row a grant row
 * @param {Iterable<string>|null|undefined} tags the wearer's tags (`actor.system.selfTags`)
 * @returns {boolean}
 */
export function grantInForce(row, tags) {
  if (tags === null || tags === undefined) return true;
  if (!isNonEmptyTagQuery(row?.condition)) return true;
  return matchesTagQuery(tags, row.condition);
}

/** Whether a row carries a condition (non-empty). */
export function rowIsConditioned(row) {
  return isNonEmptyTagQuery(row?.condition);
}

/** Whether a stat row's `percentFrom` takes its percent after the flat bonuses (`'flats'`). */
export function percentAfterFlats(percentFrom) {
  return percentFrom === 'flats';
}

/** A skill_use row's `stat` that rolls with no Stat Mod at all (`''` is the Skill's own Stat). */
export const GRANT_NO_STAT = 'none';

/** Where a rank_raise row's Rank N comes from: '' its own `floor`; 'rank' the stored Rank of the buff carrying the row. */
export const GRANT_FLOOR_SOURCES = Object.freeze(['', 'rank']);

const GRANT_STATS = ['str', 'dex', 'con', 'int', 'cha'];

export const GRANT_MODES = ['fixed', 'choice', 'pool'];

const nonEmptyString = (v) => typeof v === 'string' && v.trim() !== '';

/** A finite number, or a non-blank string that parses to one (form input arrives as strings). */
export function isFiniteNumeric(v) {
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'string' && v.trim() !== '') return Number.isFinite(Number(v));
  return false;
}

function hasTagQuery(query) {
  if (!query || typeof query !== 'object') return false;
  return ['all', 'any'].some(k => Array.isArray(query[k]) && query[k].length > 0);
}

/**
 * Everything wrong with one grant row (empty array = valid):
 * - kind is one of stat | skill | spell | rank_bonus | rank_cap | rank_raise | skill_use
 * - stat: `stat` is a stat key and `value` is a finite number; a `mode: 'pool'` row has `value` points and
 *   `options` (stat keys) instead of one `stat`
 * - rank_cap: `value` is a finite number (the cap) and a fixed row names `identifier` or `tag`; a choice row
 *   names `query`, `options` or `category`
 * - rank_bonus: `value` is a finite number and `tag` or `query` selects what it applies to
 * - rank_raise (fixed only): `floor` is an integer of 1 or more (the Rank N the target is raised to), `value` is a finite
 *   number (the +M when already at N or higher), and `identifier`, `tag` or a `query` selects what it applies to
 * - skill_use (fixed only): `identifier` or `uuid` names the Skill one use rolls; `rankFrom` is '' (the row's `rank`) or 'floor';
 *   `stat` is '' (the Skill's own), 'none' (Stat Mod 0) or a stat key
 * - skill | spell: a fixed row names `uuid` or `identifier`; a choice row names `query`, `options` or `category`;
 *   `rank` (when set) is a positive integer
 * @param {*} grant
 * @returns {string[]}
 */
export function grantRowErrors(grant) {
  if (!grant || typeof grant !== 'object' || Array.isArray(grant)) return ['grant must be an object'];
  const errors = [];
  const kind = grant.kind;
  if (!GRANT_KINDS.includes(kind)) return [`kind "${kind}" is not one of ${GRANT_KINDS.join(', ')}`];
  // A percent is only valid on a fixed stat row (a pool hands out points, not a percentage).
  const pct = Number(grant.percent);
  if (Number.isFinite(pct) && pct !== 0 && (kind !== 'stat' || (grant.mode !== undefined && grant.mode !== '' && grant.mode !== 'fixed'))) {
    errors.push('percent is only valid on a fixed stat row');
  }
  if (grant.beforePercent === true && (kind !== 'stat' || (grant.mode !== undefined && grant.mode !== '' && grant.mode !== 'fixed'))) {
    errors.push('beforePercent is only valid on a fixed stat row');
  }
  if (grant.floorFrom !== undefined && grant.floorFrom !== null) {
    if (!GRANT_FLOOR_SOURCES.includes(grant.floorFrom)) errors.push(`floorFrom "${grant.floorFrom}" is not one of ${GRANT_FLOOR_SOURCES.map((v) => `"${v}"`).join(', ')}`);
    else if (grant.floorFrom !== '' && kind !== 'rank_raise') errors.push('floorFrom is only valid on a rank_raise row');
  }
  if (grant.rankFrom !== undefined && grant.rankFrom !== null) {
    if (!GRANT_RANK_SOURCES.includes(grant.rankFrom)) errors.push(`rankFrom "${grant.rankFrom}" is not one of ${GRANT_RANK_SOURCES.map((v) => `"${v}"`).join(', ')}`);
    else if (grant.rankFrom !== '' && kind !== 'skill_use') errors.push('rankFrom is only valid on a skill_use row');
  }
  if (grant.valueFrom !== undefined && grant.valueFrom !== null) {
    if (!GRANT_VALUE_SOURCES.includes(grant.valueFrom)) errors.push(`valueFrom "${grant.valueFrom}" is not one of ${GRANT_VALUE_SOURCES.map((v) => `"${v}"`).join(', ')}`);
    else if (grant.valueFrom !== '' && (kind !== 'stat' || (grant.mode !== undefined && grant.mode !== '' && grant.mode !== 'fixed'))) errors.push('valueFrom is only valid on a fixed stat row');
  }
  if (grant.percentFrom !== undefined && grant.percentFrom !== null) {
    if (!GRANT_PERCENT_BASES.includes(grant.percentFrom)) errors.push(`percentFrom "${grant.percentFrom}" is not one of ${GRANT_PERCENT_BASES.map((v) => `"${v}"`).join(', ')}`);
    else if (grant.percentFrom !== '' && (kind !== 'stat' || (grant.mode !== undefined && grant.mode !== '' && grant.mode !== 'fixed'))) errors.push('percentFrom is only valid on a fixed stat row');
  }
  if (grant.giveIfMissing === true && kind !== 'rank_raise') errors.push('giveIfMissing is only valid on a rank_raise row');
  // A row that waits for its pick names no Skill yet (12.43d)
  const awaiting = rowWaitsForPick(grant) && grant.pick.kind === 'skill';

  if (grant.mode !== undefined && grant.mode !== '' && !GRANT_MODES.includes(grant.mode)) {
    errors.push(`mode "${grant.mode}" is not one of ${GRANT_MODES.join(', ')}`);
  }

  if (kind === 'stat' && grant.mode === 'pool') {
    if (!isFiniteNumeric(grant.value)) errors.push('stat pool needs a numeric value (points)');
    const options = Array.isArray(grant.options) ? grant.options : [];
    if (options.length === 0 || options.some(o => !GRANT_STATS.includes(o))) {
      errors.push(`stat pool options must be a non-empty list of ${GRANT_STATS.join(', ')}`);
    }
    return errors;
  }

  if (kind === 'stat') {
    if (!GRANT_STATS.includes(grant.stat)) errors.push(`stat "${grant.stat}" is not one of ${GRANT_STATS.join(', ')}`);
    if (!isFiniteNumeric(grant.value)) errors.push('stat grant needs a numeric value');
    if (grant.percent !== undefined && grant.percent !== null && !isFiniteNumeric(grant.percent)) errors.push('stat percent must be numeric');
    if (grant.locked !== undefined && grant.locked !== null && !isFiniteNumeric(grant.locked)) errors.push('stat locked must be numeric or null');
    if (grant.floor !== undefined && grant.floor !== null && grant.floor !== '' && !(isFiniteNumeric(grant.floor) && Number.isInteger(Number(grant.floor)) && Number(grant.floor) >= 0)) {
      errors.push('stat floor must be a non-negative integer');
    }
    return errors;
  }

  if (kind === 'rank_bonus') {
    if (!isFiniteNumeric(grant.value)) errors.push('rank_bonus needs a numeric value');
    if (!nonEmptyString(grant.tag) && !hasTagQuery(grant.query)) errors.push('rank_bonus needs a tag or a query');
    return errors;
  }

  if (kind === 'rank_raise') {
    if (!isFiniteNumeric(grant.floor) || !Number.isInteger(Number(grant.floor)) || Number(grant.floor) < 1) errors.push('rank_raise needs a floor (Rank N) of 1 or more');
    if (!isFiniteNumeric(grant.value)) errors.push('rank_raise needs a numeric value');
    if (grant.mode === 'choice' || grant.mode === 'pool') errors.push('rank_raise is fixed only');
    if (!awaiting && !nonEmptyString(grant.identifier) && !nonEmptyString(grant.tag) && !hasTagQuery(grant.query)) errors.push('rank_raise needs an identifier, a tag or a query');
    return errors;
  }

  if (kind === 'rank_cap') {
    if (!isFiniteNumeric(grant.value)) errors.push('rank_cap needs a numeric value');
    if (grant.mode === 'choice') {
      const hasOptions = Array.isArray(grant.options) && grant.options.length > 0;
      if (!hasTagQuery(grant.query) && !hasOptions && !nonEmptyString(grant.category)) {
        errors.push('rank_cap choice needs a query, options or category');
      }
    } else if (!nonEmptyString(grant.identifier) && !nonEmptyString(grant.tag)) {
      errors.push('rank_cap needs an identifier or a tag');
    }
    return errors;
  }

  if (kind === 'skill_use') {
    if (grant.mode === 'choice' || grant.mode === 'pool') errors.push('skill_use is fixed only');
    if (!nonEmptyString(grant.uuid) && !nonEmptyString(grant.identifier)) errors.push('skill_use needs a uuid or identifier');
    const stat = grant.stat;
    if (stat !== undefined && stat !== null && stat !== '' && stat !== GRANT_NO_STAT && !GRANT_STATS.includes(stat)) {
      errors.push(`skill_use stat "${stat}" is not one of "", "${GRANT_NO_STAT}", ${GRANT_STATS.join(', ')}`);
    }
    if (grant.rank !== undefined && grant.rank !== null) {
      const rank = isFiniteNumeric(grant.rank) ? Number(grant.rank) : NaN;
      if (!Number.isInteger(rank) || rank <= 0) errors.push('rank must be a positive integer');
    }
    return errors;
  }

  // skill | spell
  if (grant.mode === 'choice') {
    const hasOptions = Array.isArray(grant.options) && grant.options.length > 0;
    if (!hasTagQuery(grant.query) && !hasOptions && !nonEmptyString(grant.category)) {
      errors.push(`${kind} choice needs a query, options or category`);
    }
  } else if (!awaiting && !nonEmptyString(grant.uuid) && !nonEmptyString(grant.identifier)) {
    errors.push(`${kind} grant needs a uuid or identifier`);
  }
  if (grant.rank !== undefined && grant.rank !== null) {
    const rank = isFiniteNumeric(grant.rank) ? Number(grant.rank) : NaN;
    if (!Number.isInteger(rank) || rank <= 0) errors.push('rank must be a positive integer');
  }
  if (grant.value !== undefined && grant.value !== null && !isFiniteNumeric(grant.value)) errors.push('value must be numeric');
  return errors;
}

/**
 * Whether a grant row is well-formed (see {@link grantRowErrors}).
 * @param {*} grant
 * @returns {boolean}
 */
export function validateGrantRow(grant) {
  return grantRowErrors(grant).length === 0;
}

/** Kinds whose `value` is a Skill or Spell bonus (the gear bonus table, the Workbench gem, the skill manager). */
export const GEAR_BONUS_KINDS = Object.freeze(['skill', 'spell']);

/** Kinds the gear grant table lists: the bonus kinds, and `rank_raise` (a Rank floor, not a bonus: 12.44, Question 4920 b). */
export const GEAR_GRANT_KINDS = Object.freeze([...GEAR_BONUS_KINDS, 'rank_raise']);

/** Whether a grant row is a gear skill/spell bonus row (fixed, not a choice). A `rank_raise` row never is: its `value` is no bonus. */
export function isGearBonusGrant(row) {
  return GEAR_BONUS_KINDS.includes(row?.kind) && row.mode !== 'choice';
}

/**
 * Skill bonus an equipped gear `skill` grant gives: its `value`.
 * @param {object} grant
 * @returns {number}
 */
export function gearSkillGrantBonus(grant) {
  return Number(grant?.value) || 0;
}

/**
 * Everything wrong with one `startingItems[]` entry (empty = valid enough to give out). A fixed entry names its item by
 * `uuid` or `identifier`; a choice entry needs a tag `query` with at least one tag to pick from.
 * @param {*} entry
 * @returns {string[]}
 */
export function startingItemErrors(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return ['a starting item must be an object'];
  if (entry.mode === 'choice') {
    const q = entry.query;
    return ['all', 'any', 'none'].some((bucket) => Array.isArray(q?.[bucket]) && q[bucket].length > 0) ? [] : ['a choice needs at least one tag to pick from'];
  }
  return nonEmptyString(entry.identifier) || nonEmptyString(entry.uuid) ? [] : ['a fixed item needs an identifier'];
}

/** Whether a starting item entry names something to give (the creators drop an entry that does not). */
export const validateStartingItem = (entry) => startingItemErrors(entry).length === 0;

/**
 * Everything wrong with one `grantedEffects[]` entry (empty = valid): `type` is buff or debuff, `name` is non-empty and
 * `system` is a plain object with an identifier.
 * @param {*} entry
 * @returns {string[]}
 */
export function grantedEffectErrors(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return ['a granted effect must be an object'];
  const errors = [];
  if (!EFFECT_ITEM_TYPES.includes(entry.type)) errors.push(`type must be one of ${EFFECT_ITEM_TYPES.join(', ')}`);
  if (typeof entry.name !== 'string' || !entry.name.trim()) errors.push('name must be a non-empty string');
  const sys = entry.system;
  if (!sys || typeof sys !== 'object' || Array.isArray(sys)) errors.push('system must be an object');
  else if (typeof sys.identifier !== 'string' || !sys.identifier.trim()) errors.push('system.identifier must be a non-empty string');
  return errors;
}

/**
 * Cleans a grants input for storage: an array or index-keyed object becomes an array of rows with
 * string fields trimmed and numeric strings (form input) turned into numbers. Values are never
 * defaulted or coerced to 0: a bad row stays bad so {@link validateGrantRow} and the schema reject it.
 * @param {Array|object} raw
 * @returns {Array<object>}
 */
export function normalizeGrants(raw) {
  const list = toRowArray(raw);
  const out = [];
  for (const g of list) {
    if (!g || typeof g !== 'object') continue;
    const row = { ...g };
    for (const key of ['kind', 'stat', 'uuid', 'identifier', 'tag', 'label', 'mode', 'category', 'name']) {
      if (typeof row[key] === 'string') row[key] = row[key].trim();
    }
    for (const key of ['value', 'rank', 'count', 'floor']) {
      if (typeof row[key] === 'string' && isFiniteNumeric(row[key])) row[key] = Number(row[key]);
    }
    out.push(row);
  }
  return out;
}

/**
 * A row collection as an array: arrays as-is, index-keyed objects (`expandObject` of `x.0.y`) as
 * their values, anything else as [].
 * @param {*} raw
 * @returns {Array}
 */
export function toRowArray(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') return Object.values(raw);
  return [];
}
