/**
 * src/data/workbench/bin.mjs
 * The parts bin as data: parts sorted into the bin's groups, the search that narrows them, and the name a weapon is
 * suggested from the parts on it. Pure; the window supplies the words (it localises) and the draft.
 */
import { WORKBENCH_GROUPS } from './registry.mjs';

/**
 * Whether a part's searchable text matches a typed query: every word of the query is found in it, ignoring case. An empty
 * query matches everything.
 * @param {string} haystack the part's label, hint and id as one text
 * @param {string} query
 * @returns {boolean}
 */
export function partMatchesSearch(haystack, query) {
  const words = String(query ?? '').toLowerCase().split(' ').filter(Boolean);
  const text = String(haystack ?? '').toLowerCase();
  return words.every((word) => text.includes(word));
}

/** The id of the last group, which lists a part whose own group is in no kind's order, so a module part is never invisible. */
const MORE_GROUP = 'more';

/**
 * The parts in a kind's group order, each group listing its parts in registration order; a group with no part is left out.
 * A part whose group is not among the kind's groups is listed in a last "More" group rather than dropped.
 * @param {object[]} parts
 * @param {readonly string[]} [order] the groups to list (the weapon's order by default)
 * @param {readonly string[]} [kindOrder] every group of the kind, when `order` is narrowed for the viewer (a part of a group in
 *   the kind's order but not in `order` is not listed)
 * @returns {Array<{ id: string, parts: object[] }>}
 */
export function groupParts(parts, order = WORKBENCH_GROUPS, kindOrder = order) {
  const groups = order.map((id) => ({ id, parts: parts.filter((part) => part.group === id) }));
  if (order.length) groups.push({ id: MORE_GROUP, parts: parts.filter((part) => !kindOrder.includes(part.group)) });
  return groups.filter((group) => group.parts.length);
}

/**
 * The lang key of the suggested-name word a part on the draft gives: its first found place's own `nameWordKey` (the word follows the
 * data where one part's places differ), else the kind's word for the part, else the part's own.
 * @param {object} part
 * @param {Array<{ nameWordKey?: string }>} found the places `part.find(system)` returned
 * @param {object} [kindWords] the kind's `nameWords`
 * @returns {string} '' when the part has none
 */
export function nameWordKeyOf(part, found, kindWords = {}) {
  return found?.[0]?.nameWordKey ?? kindWords?.[part.id] ?? part.nameWordKey ?? '';
}

/**
 * The suggested-name word each shape gives a spell, Skill or attack (a kind's `nameWords`). The weapon bench has none, so a weapon
 * with a cone is named as it always was.
 */
export const ATTACK_SHAPE_NAME_WORDS = Object.freeze({
  'attack-shape.burst': 'COG.Workbench.Ability.NameWord.Wide',
  'attack-shape.cone': 'COG.Workbench.Ability.NameWord.Sweeping',
  'attack-shape.line': 'COG.Workbench.Ability.NameWord.Long'
});

/** The words of a spell or a Skill: the attack shapes' and "Lingering" for the aura (an attack has no aura). */
export const ABILITY_NAME_WORDS = Object.freeze({
  ...ATTACK_SHAPE_NAME_WORDS,
  aura: 'COG.Workbench.Ability.NameWord.Lingering'
});

/** Most adjectives a suggested name takes: more would read as a list. */
const MAX_NAME_WORDS = 3;

/**
 * The name the Workbench suggests: the adjectives of the parts on the weapon (elements first, then shape, then sockets, each
 * word once), then the weapon's type. "Flaming Two-Handed Axe". Authoring-time text for a human, never read back.
 * @param {string[]} words the adjectives, in the order the parts are listed
 * @param {string} typeName the weapon type's name ("Axe")
 * @returns {string}
 */
export function suggestedName(words, typeName) {
  const unique = [...new Set(words.filter((word) => typeof word === 'string' && word.trim()))].slice(0, MAX_NAME_WORDS);
  return [...unique, typeName].join(' ');
}
