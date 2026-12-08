/**
 * src/data/workbench/pick-one.mjs
 * The view model of a `pick` blank: a single choice of one Skill, buff, debuff or deity from a long list, shown as a select
 * grouped by source with a filter box (`templates/items/parts/pick-one.hbs`). Unlike a sheet's pick list, which shows each
 * pick as a chip and takes it out of its options, a single value removes nothing from its list. Pure.
 */

/**
 * @param {Array<{ value: string, label: string, group?: string }>} options a provider's flat list (`group` is the source's name)
 * @param {*} value the blank's current value
 * @returns {{ groups: Array<{ group: string, options: Array<{ value: string, label: string, selected: boolean, unknown?: boolean }> }>,
 *   unknown: boolean, empty: boolean }} groups in the order each source is first seen, every entry listed, the current value
 *   `selected`; a stored value the list lacks is kept as its own selected option, marked unknown (as `identifierOptions` keeps
 *   one); `empty` when nothing is chosen
 */
export function buildPickOne(options, value) {
  const current = String(value ?? '').trim();
  const groups = [];
  for (const option of Array.isArray(options) ? options : []) {
    const name = String(option?.group ?? '');
    let group = groups.find((candidate) => candidate.group === name);
    if (!group) groups.push((group = { group: name, options: [] }));
    group.options.push({ value: option.value, label: option.label, selected: current !== '' && option.value === current });
  }
  const unknown = current !== '' && !groups.some((group) => group.options.some((option) => option.selected));
  if (unknown) groups.push({ group: '', options: [{ value: current, label: current, selected: true, unknown: true }] });
  return { groups, unknown, empty: current === '' };
}
