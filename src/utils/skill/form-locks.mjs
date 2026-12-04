/**
 * A lock per form: a Skill, Spell or attack whose `usableWhile` tag query does not match the bearer's tags is derived
 * unusable, reason `'shape'`, and using it asks a permissive Rule Break (`confirmUnusableSkill`). A race adds its tags
 * to the bearer's tag set only while it is in force, so the query "all: [the shark form's tag]" reads "only in shark
 * form" and "none: [that tag]" reads "only in the original body". A leaf module: it imports only the tag query engine.
 */
import { cleanTagQuery, matchesTagQuery } from '../tag/tag-query.mjs';

/**
 * Whether an item's `usableWhile` lock holds against the bearer's tags.
 * A null or empty query never locks (an empty query is no condition, not "never").
 * @param {object} item a skill, spell or attack item
 * @param {Set<string>|Iterable<string>} tags the bearer's tag set
 * @returns {boolean} true when the item is locked
 */
export function shapeLocked(item, tags) {
  const query = cleanTagQuery(item?.system?.usableWhile);
  if (!query.all.length && !query.any.length && !query.none.length) return false;
  return !matchesTagQuery(tags instanceof Set ? tags : new Set(tags ?? []), query);
}
