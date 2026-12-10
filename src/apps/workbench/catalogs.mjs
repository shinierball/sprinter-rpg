/**
 * src/apps/workbench/catalogs.mjs
 * The lists of things a Workbench part may name (the buffs, debuffs, Skills and deities of this world), each a function of the
 * sheet context. A `pick` blank's provider and the `ctx` a part's `add` starts from call the same builder, so what a pick
 * offers and what `add` writes are one list in one order. `prepareItemContext` gives `availableBuffs`, `availableDebuffs` and
 * `availableSkills` for every create type (`buildCommonContext` sets them for every item), so no builder fetches a catalog.
 */
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { identifierOptions } from '../../utils/ui/identifier-options.mjs';
import { deityRecords } from '../../utils/deity/deity-names.mjs';
import { giftEntry } from '../../utils/deity/gift-entries.mjs';

/**
 * Catalog entries as `{ value, label, group }`: by identifier in name order, `group` the name of the source the entry's stamp
 * gives (a world item without one is the world's).
 * @param {object[]} entries documents or catalog entries with `system.identifier`
 */
function listOf(entries) {
  return identifierOptions(entries ?? [], null).map(({ value, label, sourceBadge }) => ({ value, label, group: sourceBadge?.label || t('COG.Workbench.Pick.World') }));
}

/**
 * The whole records of effects a part copies (a deity's gifts): `{ identifier, name, img, system }`, in the order `listOf` gives
 * (by name, one per identifier), `system` plain data. An entry with no identifier is never offered, as in the pick lists.
 * @param {object[]} entries documents or catalog entries
 */
function recordsOf(entries) {
  const first = new Map();
  for (const entry of entries ?? []) {
    const identifier = entry?.system?.identifier;
    if (identifier && !first.has(identifier)) first.set(identifier, entry);
  }
  return listOf(entries).map(({ value }) => {
    const { name, img, system } = giftEntry(first.get(value));
    return { identifier: value, name, img, system };
  });
}

/** @param {object} context the sheet context @returns {Array<{ value: string, label: string, group: string }>} */
export const buffs = (context) => listOf(context?.availableBuffs);

/** @param {object} context the sheet context @returns {Array<{ value: string, label: string, group: string }>} */
export const debuffs = (context) => listOf(context?.availableDebuffs);

/** @param {object} context the sheet context @returns {Array<{ value: string, label: string, group: string }>} */
export const skills = (context) => listOf(context?.availableSkills);

/** @returns {Array<{ value: string, label: string, group: string }>} the world's and the catalog's deities */
export const deities = () => listOf(deityRecords());

/** @param {object} context the sheet context @returns {Array<{ identifier: string, name: string, img: string, system: object }>} the buffs a gift copies */
export const buffRecords = (context) => recordsOf(context?.availableBuffs);

/** @param {object} context the sheet context @returns {Array<{ identifier: string, name: string, img: string, system: object }>} the debuffs a gift copies */
export const debuffRecords = (context) => recordsOf(context?.availableDebuffs);
