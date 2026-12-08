/**
 * src/data/workbench/conditions.mjs
 * The Workbench's conditions: the curated chips the bin offers, and the rule for which list of a row's tag query (`all`,
 * `any`, `none`; evaluated by `matchesTagQuery`) a chip lands in (Question 2988 (a)). Pure, over `{ all, any, none }`; the
 * window writes the result through `addQueryTag` / `removeQueryTag`, so what is stored is what the sheet would have written.
 *
 * The rule: two or more creature kinds (every `creature.` tag but the four that mean "and", `AND_CREATURE_TAGS`) mean "either"
 * (`any`); every other condition must hold together (`all`); a click on a chip moves its tag to "except" (`none`) and back.
 */
import { MOB_BOSS_TAG, STOCK_SITUATIONS, ENGINE_SITUATIONS, isPartyTag, roleTag, splitRoleTag, subjectTag } from '../tag-vocabulary.mjs';
import { ROW_ARRAYS } from '../../utils/row-kinds/registry.mjs';
import { partMatchesSearch } from './bin.mjs';

/** The creature tags that mean "and" (a target is one sex and a kind), not a kind: the rest of the `creature.` namespace is "either" (10.57h C3). */
const AND_CREATURE_TAGS = Object.freeze(['creature.female', 'creature.male', 'creature.nonbinary', 'creature.sex_other']);

/** The situations of the curated list that the engine and stock vocabularies do not name (each is a catalog tag). */
const SITUATION_AIMING = 'situation.aiming';
const SITUATION_SURPRISE_ROUND = 'situation.surprise_round';
const SITUATION_NIGHT = 'situation.night';
const SITUATION_DAY = 'situation.day';

/**
 * The conditions the bin lists: a tag and the role it is read in. A creature kind and the boss tag describe the target (the
 * `subject.` role); a situation describes the action itself.
 * @type {ReadonlyArray<{ tag: string, role: 'subject'|'action' }>}
 */
export const BIN_CONDITIONS = Object.freeze([
  ...['creature.undead', 'creature.beast', 'creature.elemental', 'creature.humanoid', 'creature.reptile', 'creature.ooze', 'creature.avian']
    .map((tag) => ({ tag, role: 'subject' })),
  { tag: MOB_BOSS_TAG, role: 'subject' },
  ...[ENGINE_SITUATIONS.criticalHit, STOCK_SITUATIONS.higherGround, SITUATION_AIMING, SITUATION_SURPRISE_ROUND, SITUATION_NIGHT, SITUATION_DAY]
    .map((tag) => ({ tag, role: 'action' }))
]);

/** The row arrays whose rows a condition chip can limit (the parts that take conditions write these). */
export const CONDITION_ROW_ARRAYS = Object.freeze(['damageModifiers', 'attackModifiers']);

/** The tag id a row stores for a bin condition. */
export const conditionTagId = ({ tag, role }) => (role === 'subject' ? subjectTag(tag) : tag);

/** The start of the id of a chip the search lists (`condition-search.<stored tag>`): it is a condition chip the registry does not hold. */
export const SEARCH_PART_PREFIX = 'condition-search.';

/** Most chips the search lists at once; the rest are counted, and a longer query narrows them. */
const SEARCH_CHIP_LIMIT = 12;

/** The roles of the other party a row can see, in the order a creature tag is read: the target of the action, else the attacker. */
const PARTY_ROLES = Object.freeze(['subject', 'attacker']);

/**
 * The role of the other party a row array sees (a damage or attack row: `subject`; a defense row: `attacker`), or '' when it
 * sees neither (the row takes situation chips only). Read from the row array's own roles, so a new row array needs no entry.
 * @param {string} array a row array key
 * @returns {''|'subject'|'attacker'}
 */
function otherPartyRole(array) {
  return PARTY_ROLES.find((role) => (ROW_ARRAYS[array]?.roles ?? []).includes(role)) ?? '';
}

/**
 * A curated chip's tag as stored on a row of `array`: a creature chip is read in the other party's role of that array, a
 * situation chip is the action's own. A creature chip is '' on a row that sees no other party.
 * @param {string} tagId the chip's stored id in the weapon's spelling (`subject.creature.undead`) or a bare action tag
 * @param {string} array
 * @returns {string}
 */
export function conditionTagOn(tagId, array) {
  const split = splitRoleTag(tagId);
  if (!split || !PARTY_ROLES.includes(split.role)) return tagId;
  const role = otherPartyRole(array);
  return role ? roleTag(role, split.tag) : '';
}

/**
 * The other tags the search box lists as condition chips: any tag of the sheet's own list (`groups`, the row editor's
 * `tagOptions`) that the typed query matches and the target row's roles allow, other than the curated chips the bin already
 * shows. A tag that describes a creature is read in the first role the row sees (the target, `subject.`, for a damage or an
 * attack row); every other tag is the action's own. Nothing is listed for an empty query (the list is about 420 tags).
 * @param {object} input
 * @param {Array<{ namespace: string, label: string, tags: Array<{ id: string, label: string }> }>} input.groups the sheet's tag list
 * @param {string} input.query what the search box holds
 * @param {readonly string[]|null} input.roles the roles the target row's array sees (`rolesOfArray`)
 * @returns {{ chips: Array<{ partId: string, tag: string, label: string, group: string }>, more: number }} `tag` is the id the row
 *   stores, role prefix included; `more` counts the matches not listed
 */
export function searchConditions({ groups, query, roles }) {
  if (!String(query ?? '').trim()) return { chips: [], more: 0 };
  const seen = new Set(BIN_CONDITIONS.map(conditionTagId));
  const matches = [];
  for (const group of groups ?? []) {
    for (const tag of group.tags ?? []) {
      const role = isPartyTag(tag.id) ? PARTY_ROLES.find((candidate) => (roles ?? []).includes(candidate)) : 'action';
      if (!role) continue;
      const stored = roleTag(role, tag.id);
      if (seen.has(stored) || !partMatchesSearch(`${tag.label} ${tag.id}`, query)) continue;
      seen.add(stored);
      matches.push({ partId: `${SEARCH_PART_PREFIX}${stored}`, tag: stored, label: tag.label || tag.id, group: group.label });
    }
  }
  return { chips: matches.slice(0, SEARCH_CHIP_LIMIT), more: Math.max(0, matches.length - SEARCH_CHIP_LIMIT) };
}

/** The buckets of a tag query. */
const BUCKETS = Object.freeze(['all', 'any', 'none']);

/** A copy of a query with all three lists present. */
function copyQuery(query) {
  return Object.fromEntries(BUCKETS.map((bucket) => [bucket, Array.isArray(query?.[bucket]) ? [...query[bucket]] : []]));
}

/** Whether a stored tag (with or without its role prefix) is a creature kind from the named list. */
const isEither = (tagId) => {
  const bare = splitRoleTag(tagId)?.tag ?? tagId;
  return String(bare).startsWith('creature.') && !AND_CREATURE_TAGS.includes(bare);
};

/** The steps (removals, then additions) that turn one query into another: what `removeQueryTag` / `addQueryTag` are called with. */
function diffOps(before, after) {
  const ops = [];
  for (const bucket of BUCKETS) for (const tag of before[bucket]) if (!after[bucket].includes(tag)) ops.push({ op: 'remove', bucket, tag });
  for (const bucket of BUCKETS) for (const tag of after[bucket]) if (!before[bucket].includes(tag)) ops.push({ op: 'add', bucket, tag });
  return ops;
}

/**
 * Where a new condition lands in a row's query.
 * @param {{ all?: string[], any?: string[], none?: string[] }} query the row's `condition`
 * @param {string} tagId the stored id (role prefix included)
 * @returns {{ query: object, ops: Array<{ op: 'add'|'remove', bucket: string, tag: string }>, note: ''|'foreignAny' }}
 *   `note` is `foreignAny` when `any` already holds a tag from outside the list, which is left alone
 */
export function planCondition(query, tagId) {
  const before = copyQuery(query);
  const next = copyQuery(query);
  if (BUCKETS.some((bucket) => next[bucket].includes(tagId))) return { query: next, ops: [], note: '' };
  let note = '';
  if (!isEither(tagId)) {
    next.all.push(tagId);
  } else if (next.any.some((tag) => !isEither(tag))) {
    next.all.push(tagId);
    note = 'foreignAny';
  } else if (next.any.length) {
    next.any.push(tagId);
  } else {
    // One kind stays "and"; with a second the kinds already on the row move across and all are "either".
    const kinds = next.all.filter(isEither);
    if (kinds.length) {
      next.all = next.all.filter((tag) => !isEither(tag));
      next.any.push(...kinds, tagId);
    } else {
      next.all.push(tagId);
    }
  }
  return { query: next, ops: diffOps(before, next), note };
}

/**
 * A click on a chip: its tag moves to "except"; one already there goes back to where a fresh chip would land.
 * @param {{ all?: string[], any?: string[], none?: string[] }} query
 * @param {string} tagId
 * @returns {{ query: object, ops: Array<{ op: 'add'|'remove', bucket: string, tag: string }>, note: ''|'foreignAny' }}
 */
export function planFlip(query, tagId) {
  const before = copyQuery(query);
  if (before.none.includes(tagId)) {
    const without = { ...before, none: before.none.filter((tag) => tag !== tagId) };
    const plan = planCondition(without, tagId);
    return { ...plan, ops: diffOps(before, plan.query) };
  }
  const next = {
    all: before.all.filter((tag) => tag !== tagId),
    any: before.any.filter((tag) => tag !== tagId),
    none: [...before.none, tagId]
  };
  return { query: next, ops: diffOps(before, next), note: '' };
}
