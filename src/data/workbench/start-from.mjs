/**
 * src/data/workbench/start-from.mjs
 * "Start from one like it": the seed a Workbench draft takes from an existing weapon (Question 2990 (a), design D10).
 * The new item is the weapon as it was made, not as it was played or enchanted since: nothing is written back to the
 * source, and the copy gets no `identifier` (the builder fills a blank one from the new name; a kept one would duplicate
 * the source's). Pure.
 */
import { fieldOriginOf } from '../../models/items/field-origins.mjs';
import { ENCHANTMENT_ROW_ARRAYS } from '../../utils/loot/outcome-defaults.mjs';

/** The key an enchantment stamps on each row it wrote. */
const ENCHANTMENT_STAMP = 'enchantment';

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * The deep copy rule: drop every path, at any depth, whose origin is `play` (a play parent is dropped whole, its children not
 * visited); an ancestor of listed paths (`'parent'`) is walked into; every other value is kept whole. Mutates `node`.
 * @param {object} node the object at `prefix`
 * @param {string} docType
 * @param {string} prefix the dotted `system` path of `node` ('' for `system`)
 */
function dropPlayPaths(node, docType, prefix) {
  for (const key of Object.keys(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const origin = fieldOriginOf(docType, path);
    if (origin === 'play') delete node[key];
    else if (origin === 'parent' && isPlainObject(node[key])) dropPlayPaths(node[key], docType, path);
  }
}

/**
 * @param {object} data an item's creation data (`type`, `name`, `img`, `system`)
 * @param {string} [docType] the Item document type `data` is (its own `type` by default)
 * @param {object} kind the Workbench kind whose `startFrom.accepts` says what may seed a draft (required: the framework has no default kind)
 * @returns {{ img?: string, system: object }|null} the seed (a partial spec), or null when the kind does not accept `data`.
 *   No name, flags or folder: the copy is not stamped as the source's set and is named by the author (or the bench).
 *   Dropped from `system`: the identifier, every top-level key the item's owner writes during play (equipped, quantity,
 *   use records, aura state, the enchantment ledger), and the rows an enchantment wrote.
 */
export function startingSeed(data, docType = data?.type, kind) {
  if (!kind) throw new Error('startingSeed: pass the Workbench kind whose rule accepts the item');
  if (!kind.startFrom.accepts(data)) return null;
  const system = structuredClone(data.system);
  delete system.identifier;
  dropPlayPaths(system, docType, '');
  // A copy starts full: the pool left is play, and the same field copies the same way on gear and loot.
  if (typeof system.charges?.max === 'number') system.charges.value = system.charges.max;
  for (const array of ENCHANTMENT_ROW_ARRAYS) {
    if (Array.isArray(system[array])) system[array] = system[array].filter((row) => !String(row?.[ENCHANTMENT_STAMP] ?? '').trim());
  }
  return { ...(data.img ? { img: data.img } : {}), system };
}
