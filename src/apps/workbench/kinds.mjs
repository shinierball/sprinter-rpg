/**
 * src/apps/workbench/kinds.mjs
 * The window's side of a Workbench kind (the pure side is `src/data/workbench/kinds.mjs`): the controls a create type puts in
 * the window's controls row. Each registers itself from its own file under `kinds/`. Internal: not part of the public API.
 *
 * Controls `{ partials, context(context, host, app), onDraftChange?(app, before), blankOptions? }`:
 * `partials` are Handlebars partial paths drawn in the controls row, `context` adds what they read to the window's context,
 * `onDraftChange` runs after each change to the draft (`before` is the draft's `system` before the change) and returns true
 * when it wrote to the draft (the write draws the window), and `blankOptions` is `{ listName: (context, app) => [{ value, label }] }`,
 * the select lists this type adds to `blank-options.mjs`'s.
 */

/** @type {Map<string, object>} */
const CONTROLS = new Map();

/**
 * Add or replace a create type's controls.
 * @param {string} createType
 * @param {object} def see the module comment
 * @returns {object} the frozen controls
 * @throws {Error} when a key is missing or of the wrong kind
 */
export function registerWorkbenchControls(createType, def) {
  const name = (message) => `registerWorkbenchControls: "${createType}" ${message}`;
  if (typeof createType !== 'string' || !createType.trim()) throw new Error('registerWorkbenchControls: needs the create type');
  if (!Array.isArray(def?.partials) || def.partials.some((path) => typeof path !== 'string')) throw new Error(name('needs "partials", a list of partial paths'));
  if (typeof def.context !== 'function') throw new Error(name('needs a function "context"'));
  if (def.onDraftChange !== undefined && typeof def.onDraftChange !== 'function') throw new Error(name('has "onDraftChange" that is not a function'));
  for (const [list, provider] of Object.entries(def.blankOptions ?? {})) {
    if (typeof provider !== 'function') throw new Error(name(`has the option list "${list}" that is not a function`));
  }
  const controls = Object.freeze({ ...def, partials: Object.freeze([...def.partials]) });
  CONTROLS.set(createType, controls);
  return controls;
}

/**
 * @param {string} createType
 * @returns {object|null} the registered controls, or null (a kind with no glue has an empty controls row)
 */
export function workbenchControls(createType) {
  return CONTROLS.get(createType) ?? null;
}
