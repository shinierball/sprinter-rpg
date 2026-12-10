/**
 * src/data/workbench/parts/string-list.mjs
 * The Workbench parts that keep one identifier per element of a list of strings on the draft (a debuff's `alsoApplies`, an aura's
 * `grantedBuffs`, a charm's `persistentBuffs`): the place is the element (`<list>.<i>`), so the default blank field `<place>.<key>`
 * would be wrong. One helper gives them the shape: add appends the first catalogue entry (or writes nothing and says so), a blank
 * writes the whole list with one element changed, a remove takes one element out.
 */

/**
 * The element a place names.
 * @param {string} listPath `system.alsoApplies`
 * @param {string} place `system.alsoApplies.<i>`
 * @returns {number} its index, or -1
 */
function indexAt(listPath, place) {
  const text = String(place ?? '');
  if (!text.startsWith(`${listPath}.`)) return -1;
  const index = Number(text.slice(listPath.length + 1));
  return Number.isInteger(index) ? index : -1;
}

/**
 * The part keys of a list of identifiers.
 * @param {string} listPath the list on the draft, with its `system.` prefix
 * @param {string} key the blank that names an element (`debuff`, `buff`)
 * @param {(ctx: object) => string} firstOf the identifier a new element starts as ('' when the world has none)
 * @param {string} noteKey the lang key of the note said when there is none to add
 * @returns {{ blanks: string[], blankValue: Function, setBlank: Function, add: Function, addNote: Function, find: Function, remove: Function }}
 */
export function stringListPart(listPath, key, firstOf, noteKey) {
  const rest = listPath.split('.').slice(1);
  const listOf = (system) => {
    const value = rest.reduce((node, step) => node?.[step], system);
    return Array.isArray(value) ? [...value] : [];
  };
  return {
    blanks: [key],
    blankValue: (system, place, blank) => (blank === key ? (listOf(system)[indexAt(listPath, place)] ?? '') : undefined),
    setBlank: (system, place, blank, value) => {
      if (blank !== key) return undefined;
      const list = listOf(system);
      list[indexAt(listPath, place)] = value;
      return { [listPath]: list };
    },
    add: (system, ctx) => (firstOf(ctx) ? { [listPath]: [...listOf(system), firstOf(ctx)] } : {}),
    addNote: (system, ctx) => (firstOf(ctx) ? '' : noteKey),
    find: (system) => listOf(system).map((id, index) => ({ path: `${listPath}.${index}` })),
    remove: (system, place) => ({ [listPath]: listOf(system).filter((id, index) => index !== indexAt(listPath, place)) })
  };
}
