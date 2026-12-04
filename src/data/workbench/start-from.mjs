/**
 * src/data/workbench/start-from.mjs
 * "Start from one like it": the seed a Workbench draft takes from an existing weapon (Question 2990 (a), design D10).
 * The new item is the weapon as it was made, not as it was played or enchanted since: nothing is written back to the
 * source, and the copy gets no `identifier` (the builder fills a blank one from the new name; a kept one would duplicate
 * the source's). Pure.
 */
import { fieldOriginOf } from '../../models/items/field-origins.mjs';
import { ENCHANTMENT_ROW_ARRAYS } from '../../utils/loot/outcome-defaults.mjs';
import { workbenchKind } from './kinds.mjs';
import './kinds/index.mjs';

/** The key an enchantment stamps on each row it wrote. */
const ENCHANTMENT_STAMP = 'enchantment';

/**
 * @param {object} data an item's creation data (`type`, `name`, `img`, `system`)
 * @param {string} [docType] the Item document type `data` is (its own `type` by default)
 * @param {object} [kind] the Workbench kind whose `startFrom.accepts` says what may seed a draft (the weapon's by default)
 * @returns {{ img?: string, system: object }|null} the seed (a partial spec), or null when the kind does not accept `data`.
 *   No name, flags or folder: the copy is not stamped as the source's set and is named by the author (or the bench).
 *   Dropped from `system`: the identifier, every top-level key the item's owner writes during play (equipped, quantity,
 *   use records, aura state, the enchantment ledger), and the rows an enchantment wrote.
 */
export function startingSeed(data, docType = data?.type, kind = workbenchKind('weapon')) {
  if (!kind.startFrom.accepts(data)) return null;
  const system = structuredClone(data.system);
  delete system.identifier;
  for (const key of Object.keys(system)) {
    if (fieldOriginOf(docType, key) === 'play') delete system[key];
  }
  for (const array of ENCHANTMENT_ROW_ARRAYS) {
    if (Array.isArray(system[array])) system[array] = system[array].filter((row) => !String(row?.[ENCHANTMENT_STAMP] ?? '').trim());
  }
  return { ...(data.img ? { img: data.img } : {}), system };
}
