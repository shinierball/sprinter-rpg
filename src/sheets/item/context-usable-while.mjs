/**
 * The "Usable while" tag query editor shared by the skill, spell and attack sheets: the item works only while its
 * bearer carries tags matching the query (a Chomp that works only in the shark form). A 1-to-1 schema field edited
 * through the shared tag-query editor.
 */
import { buildQueryView } from './context-query.mjs';

const BUCKETS = Object.freeze(['all', 'any', 'none']);

/**
 * The "Only while" tag query editor of a skill, spell or attack.
 * @param {object} context the render context
 * @param {object} item the skill, spell or attack item
 */
export function buildUsableWhileContext(context, item) {
  context.usableWhileQuery = buildQueryView(item.system?.usableWhile, 'system.usableWhile', BUCKETS);
}
