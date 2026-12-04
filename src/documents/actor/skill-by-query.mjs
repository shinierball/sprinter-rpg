/**
 * The skill an actor rolls for a purpose a tag query names (driving a vehicle, taming a pet): found by tags, never by name.
 */
import { getItemAllTags } from '../active-tags.mjs';
import { skillStandInByQuery } from '../../utils/skill/skill-stand-in.mjs';
import { pickOperateSkill } from '../../data/rules/vehicle-rules.mjs';
import { matchesTagQuery } from '../../utils/tag/tag-query.mjs';

/** The skill items of an actor as `pickOperateSkill` entries: tags and Modified Rank. */
function skillEntries(actor) {
  const items = Array.from(actor?.items ?? []).filter((i) => i?.type === 'skill');
  return items.map((item) => ({
    item,
    tags: [...getItemAllTags(item)],
    rank: Number(item.modifiedRank ?? item.system?.modifiedRank ?? item.system?.rank) || 0
  }));
}

/**
 * The skills an actor owns whose tags match the query, at Modified Rank 1 or more, highest Rank first (the first of equals
 * first). Unlike `skillByQuery` it never answers with an untrained stand-in.
 * @param {Actor} actor
 * @param {object|string|null} query a tag query
 * @returns {Array<{ item: object, tags: string[], rank: number }>}
 */
export function ownedSkillsByQuery(actor, query) {
  if (!query) return [];
  return skillEntries(actor)
    .filter((entry) => entry.rank >= 1 && matchesTagQuery(new Set(entry.tags), query))
    .sort((a, b) => b.rank - a.rank);
}

/**
 * Among the actor's skills whose tags match the query, the highest Modified Rank; none owned gives the untrained stand-in of
 * the first catalog skill that matches. Null when nothing matches (the caller rolls a stat check or nothing).
 * @param {Actor} actor
 * @param {object|string|null} query a tag query
 * @returns {object|null} an owned skill item or a stand-in
 */
export function skillByQuery(actor, query) {
  const picked = pickOperateSkill(skillEntries(actor), query);
  if (picked?.item) return picked.item;
  return skillStandInByQuery(actor, query);
}
