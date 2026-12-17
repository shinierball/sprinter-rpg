/**
 * The controls of a form nobody has touched since it was drawn. Core submits the whole form on every change, and many inputs
 * show a derived value (a mob's "full" HP is stored as null), so an edit to one field would store the derived value of
 * the others. The rendered state is the browser's own `defaultValue`,
 * `defaultChecked` and `defaultSelected`, which typing never changes.
 */

/** Whether a control still shows what was rendered; false for any control that does not say what it was rendered with. */
function isUntouched(el) {
  const tag = String(el.tagName ?? '').toLowerCase();
  const type = String(el.type ?? '').toLowerCase();
  if (tag === 'select') {
    if (el.multiple) return false;
    const options = [...(el.options ?? [])];
    const rendered = options.filter((o) => o.defaultSelected).at(-1) ?? options.find((o) => !o.disabled);
    return rendered?.defaultSelected !== undefined && el.value === rendered.value;
  }
  if (tag !== 'textarea' && tag !== 'input') return false;
  if (type === 'radio') return false;
  if (type === 'checkbox') return el.defaultChecked !== undefined && el.checked === el.defaultChecked;
  return el.defaultValue !== undefined && el.value === el.defaultValue;
}

/**
 * Names in the form whose every control is untouched. The control the event came from is never one of them: setting a value
 * back before the last save has redrawn the form is still an edit.
 * @param {HTMLFormElement} form
 * @param {Event} [event] the change or submit event
 * @returns {Set<string>}
 */
export function untouchedNames(form, event) {
  const names = new Set();
  const touched = new Set([event?.type === 'change' ? event.target?.name : ''].filter(Boolean));
  for (const el of form?.querySelectorAll?.('[name]') ?? []) {
    const name = el.getAttribute('name');
    if (isUntouched(el)) names.add(name);
    else touched.add(name);
  }
  for (const name of touched) names.delete(name);
  return names;
}

/** The field a control belongs to: `system.<field>`, or the whole name outside `system`. */
const fieldOf = (name) => (name.startsWith('system.') ? name.split('.', 2).join('.') : name);

/**
 * Names to leave out of an item sheet's save: those of every `system.<field>` with no touched control. A field with one
 * touched control is submitted whole, because row tables, timings and rank breaks are merged from all their inputs.
 * @param {HTMLFormElement} form
 * @param {Event} [event]
 * @returns {Set<string>}
 */
export function untouchedFieldNames(form, event) {
  const untouched = untouchedNames(form, event);
  const changed = new Set();
  for (const el of form?.querySelectorAll?.('[name]') ?? []) {
    const name = el.getAttribute('name');
    if (!untouched.has(name)) changed.add(fieldOf(name));
  }
  return new Set([...untouched].filter((name) => !changed.has(fieldOf(name))));
}
