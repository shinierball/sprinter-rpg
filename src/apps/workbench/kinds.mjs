/**
 * src/apps/workbench/kinds.mjs
 * The window's side of a Workbench kind (the pure side is `src/data/workbench/kinds.mjs`): the controls a create type puts in
 * the window's controls row. Each registers itself from its own file under `kinds/`. Internal: not part of the public API.
 *
 * Controls `{ partials, context(context, host, app), onDraftChange?(app, before), blankOptions? }`:
 * `partials` are Handlebars partial paths drawn in the controls row, `context` adds what they read to the window's context,
 * `onDraftChange` runs after each change to the draft (`before` is the draft's `system` before the change) and returns true
 * when it wrote to the draft (the write draws the window), `beforeCreate?(app)` runs once before Create reads the draft (it may write to it), and `blankOptions` is `{ listName: (context, app) => [{ value, label }] }`,
 * the select lists this type adds to `blank-options.mjs`'s. `actions` is `{ name: (app, event, target) => void }`: the controls of this
 * type that carry `data-action="kindAction" data-kind-action="<name>"`; the window calls only its own kind's. `catalogs(context)`
 * returns the lists this type's parts read from `ctx` (laid over the window's base `{ createType, damageTypes, debuffs }`; the
 * builders are in `catalogs.mjs`). `cards` is `[{ prefix, partial, entries(context), remove(system, path) }]`: the sentences at
 * `<prefix><key>` (an array index or a keyed object's key; no further dot) are card rows. A click opens `partial` with
 * `entry`, the item of `entries(context)` whose `key` is `<key>`; the x calls `remove` (pure, returning the update). A card with `chips: true` lists the parts found in an entry as chips under its sentence (each with its own blanks and x) instead of inline blanks.
 * `sentenceAttributes(sentence, context)` returns `{ 'data-<name>': value }` printed on that sentence's line (a drop zone the sheet
 * already routes, such as `data-deity-drop`), or null for none; a name outside `data-*` or one the line prints itself is left out.
 */

/** @type {Map<string, object>} */
const CONTROLS = new Map();

/** The attributes a bench sentence prints itself; the glue may not set them. */
const OWN_SENTENCE_ATTRIBUTES = Object.freeze(['data-sentence', 'data-link-paths', 'data-drop', 'data-drop-part', 'data-row-path']);

/**
 * The attributes a kind's glue puts on a sentence's line, as `[{ name, value }]` for the template to print (escaped).
 * @param {object|null} controls `workbenchControls(createType)`
 * @param {object} sentence
 * @param {object} context the window's context
 * @returns {Array<{ name: string, value: string }>}
 */
export function sentenceAttributes(controls, sentence, context) {
  const given = controls?.sentenceAttributes?.(sentence, context) ?? {};
  return Object.entries(given)
    .filter(([name, value]) => /^data-[a-z][a-z0-9-]*$/.test(name) && !OWN_SENTENCE_ATTRIBUTES.includes(name) && value !== undefined && value !== null)
    .map(([name, value]) => ({ name, value: String(value) }));
}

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
  if (def.beforeCreate !== undefined && typeof def.beforeCreate !== 'function') throw new Error(name('has "beforeCreate" that is not a function'));
  if (def.sentenceAttributes !== undefined && typeof def.sentenceAttributes !== 'function') throw new Error(name('has "sentenceAttributes" that is not a function'));
  if (def.catalogs !== undefined && typeof def.catalogs !== 'function') throw new Error(name('has "catalogs" that is not a function'));
  const badCard = (def.cards ?? []).find((card) => typeof card?.prefix !== 'string' || !card.prefix.endsWith('.') || typeof card.partial !== 'string' || typeof card.entries !== 'function' || typeof card.remove !== 'function');
  if (def.cards !== undefined && (!Array.isArray(def.cards) || badCard !== undefined)) throw new Error(name('has "cards" that is not [{ prefix (ending in a dot), partial, entries(), remove() }]'));
  for (const [action, fn] of Object.entries(def.actions ?? {})) {
    if (typeof fn !== 'function') throw new Error(name(`has the action "${action}" that is not a function`));
  }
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
