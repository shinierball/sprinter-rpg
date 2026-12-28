/**
 * A mob generator's row lists on the mob sheet (`system.generator.triggers` and `.disarms`), through the item sheet's row editor.
 *
 * The editor and its actions (`buildRowEditorContext`, `ROW_ACTIONS`, `TAG_ACTIONS`) run against an item-shaped host: here a
 * {@link GeneratorRowsHost}, whose `system` holds the two arrays under their row-kind names (`generatorTriggers`,
 * `generatorDisarms`), whose schema is the real row schema, and whose `update()` writes the actor. Input names and paths are
 * renamed to the stored ones (`system.generator.triggers.0.count`) after the context is built, and mapped back when an action runs.
 */
import { generatorSchemaFields } from '../../models/fields/generator-fields.mjs';
import { buildRowEditorContext } from '../item/context-rows.mjs';
import { renameRowPaths, retargetRow, tagPickerOptions } from '../item/row-host.mjs';
import { ROW_ACTIONS } from '../item/actions-rows.mjs';
import { TAG_ACTIONS } from '../item/actions-tags.mjs';

/** The host's `system` keys and the stored key each is written to under `system.generator`. */
const STORED_KEYS = Object.freeze({ generatorTriggers: 'triggers', generatorDisarms: 'disarms' });
const HOST_KEYS = Object.freeze(Object.keys(STORED_KEYS));
const ROOT = 'system.generator';
const ID_PREFIX = Object.freeze({ generatorTriggers: 'trigger', generatorDisarms: 'disarm' });

const clone = (value) => foundry.utils.deepClone(value);
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

let hostSchema = null;

/** The schema fields the host presents as `system`: the two row arrays of the generator model. */
function hostFields() {
  if (hostSchema) return hostSchema;
  const { triggers, disarms } = generatorSchemaFields(foundry.data.fields);
  hostSchema = { generatorTriggers: triggers, generatorDisarms: disarms };
  return hostSchema;
}

class GeneratorRowsSystem {
  static get schema() {
    return { fields: hostFields() };
  }
}

/** Rows cleaned through their schema; a row with no id gets the first free `<prefix>-<n>` (row ids stay unique within a generator). */
function cleanRows(key, rows) {
  const cleaned = hostFields()[key].clean(clone((Array.isArray(rows) ? rows : []).filter(isPlain)));
  const taken = new Set(cleaned.map((row) => row.id).filter(Boolean));
  let n = 0;
  for (const row of cleaned) {
    if (row.id) continue;
    do n++; while (taken.has(`${ID_PREFIX[key]}-${n}`));
    row.id = `${ID_PREFIX[key]}-${n}`;
    taken.add(row.id);
  }
  return cleaned;
}

/** An item-shaped view of a mob generator's rows, for the item sheet's row editor and actions. */
class GeneratorRowsHost {
  /** @param {Actor} actor a mob carrying `mob.generator` */
  constructor(actor) {
    this.actor = actor;
    this.id = actor.id;
    this.type = actor.type;
    this.system = new GeneratorRowsSystem();
    for (const [key, stored] of Object.entries(STORED_KEYS)) this.system[key] = clone(actor.system?.generator?.[stored] ?? []);
  }

  get isOwner() {
    return Boolean(this.actor.isOwner);
  }

  /**
   * Apply `{ 'system.<key>[.path]': value }` changes to the host's rows, clean them and write the actor.
   * @param {object} changes
   * @returns {Promise<unknown>}
   */
  async update(changes) {
    const written = {};
    for (const [path, value] of Object.entries(changes ?? {})) {
      if (!path.startsWith('system.')) continue;
      const rest = path.slice('system.'.length);
      const key = rest.split('.')[0];
      if (!HOST_KEYS.includes(key)) continue;
      if (rest !== key) foundry.utils.setProperty(this.system, rest, value);
      else this.system[key] = value;
      this.system[key] = cleanRows(key, this.system[key]);
      written[`${ROOT}.${STORED_KEYS[key]}`] = clone(this.system[key]);
    }
    if (!Object.keys(written).length) return undefined;
    return this.actor.update(written);
  }
}

/** The host path of a stored path (`system.generator.triggers.0.query` is `system.generatorTriggers.0.query`). */
const toHostPath = (path) => {
  const text = String(path ?? '');
  const key = HOST_KEYS.find((k) => text.startsWith(`${ROOT}.${STORED_KEYS[k]}.`));
  return key === undefined ? text : `system.${key}.${text.slice(`${ROOT}.${STORED_KEYS[key]}.`.length)}`;
};

/**
 * The row editor's view of an actor's generator rows: `{ blocks, addBar, tagOptions }` (what `modifiers.hbs` calls `rowEditors`),
 * with every input name and `data-path` already the stored path.
 * @param {Actor} actor
 */
export function generatorRowEditors(actor) {
  const host = new GeneratorRowsHost(actor);
  const context = { system: host.system };
  buildRowEditorContext(context, host, { arrays: HOST_KEYS });
  const editors = renameRowPaths(context.rowEditors ?? { blocks: [], addBar: [] }, HOST_KEYS, ROOT, STORED_KEYS);
  return { blocks: editors.blocks, addBar: editors.addBar, tagOptions: tagPickerOptions() };
}

/** Run one of the item sheet's own handlers against the actor's generator rows: `this` of the call is a sheet-like with the host as its item. */
const delegate = (table, name) => async function generatorRowsAction(event, target) {
  const sheetLike = { isEditable: Boolean(this.isEditable), item: new GeneratorRowsHost(this.actor) };
  await table[name].call(sheetLike, event, retargetRow(target, toHostPath));
};

/**
 * The mob sheet's actions for the generator rows: the same names and `data-*` as the item sheet's row and tag-query controls.
 * The handlers are read when called, so the import cycle through `actions-tags.mjs` never matters.
 */
export const GENERATOR_ROW_ACTIONS = Object.freeze({
  addRow: delegate(ROW_ACTIONS, 'addRow'),
  deleteRow: delegate(ROW_ACTIONS, 'deleteRow'),
  moveRow: delegate(ROW_ACTIONS, 'moveRow'),
  duplicateRow: delegate(ROW_ACTIONS, 'duplicateRow'),
  clearRowField: delegate(ROW_ACTIONS, 'clearRowField'),
  addQueryTag: delegate(TAG_ACTIONS, 'addQueryTag'),
  removeQueryTag: delegate(TAG_ACTIONS, 'removeQueryTag'),
  createSituationTag: delegate(TAG_ACTIONS, 'createSituationTag')
});

/**
 * The generator rows of a submitted mob sheet form, laid over the stored rows by index (a row's fields with no input, such as its
 * tag query, keep their stored value) and cleaned. The result replaces `data.system.generator.triggers` / `.disarms`.
 * @param {Actor} actor
 * @param {object} data the expanded form data, changed in place
 */
export function mergeSubmittedGeneratorRows(actor, data) {
  const submitted = data?.system?.generator;
  if (!isPlain(submitted)) return;
  for (const [key, stored] of Object.entries(STORED_KEYS)) {
    if (submitted[stored] === undefined) continue;
    const rows = isPlain(submitted[stored]) ? Object.keys(submitted[stored]).sort((a, b) => a - b).map((i) => submitted[stored][i]) : submitted[stored];
    const before = actor.system?.generator?.[stored] ?? [];
    const merged = (Array.isArray(rows) ? rows : []).map((row, i) => (isPlain(row) && isPlain(before[i]) ? foundry.utils.mergeObject(clone(before[i]), row, { inplace: false }) : row));
    submitted[stored] = cleanRows(key, merged);
  }
}
