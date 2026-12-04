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

/**
 * The parts in a kind's group order, each group listing its parts in registration order; a group with no part is left out.
 * @param {object[]} parts
 * @param {readonly string[]} [order] the kind's `groups` (the weapon's order by default)
 * @returns {Array<{ id: string, parts: object[] }>}
 */
export function groupParts(parts, order = WORKBENCH_GROUPS) {
  return order
    .map((id) => ({ id, parts: parts.filter((part) => part.group === id) }))
    .filter((group) => group.parts.length);
}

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
