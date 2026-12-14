/**
 * src/data/workbench/kinds.mjs
 * The Workbench's third registry: a kind is what one create type supplies to the window (its bin's group order, what the
 * draft says that changes the drawing, the suggested name's last word, the lines the Workbench adds to the describer's, and
 * what "Start from one like it" accepts). Each kind registers itself from its own file under `kinds/`. The window's side of a
 * kind (its controls) is `src/apps/workbench/kinds.mjs`. Internal: not part of the public API. Pure, below the layering line.
 *
 * A kind `{ createType, groups, drawOptions(system), nameNoun(system, tagLabel), lines?(context, text), startFrom }`:
 * `groups` is the bin's order (each in `WORKBENCH_GROUPS`); `drawOptions` is what `benchView` hands the shape;
 * `nameNoun` is the suggested name's last word ('' for the fallback); `lines` returns describer-shaped lines
 * `{ text, badge, kind, rowPath }` laid before the describer's (one at a path the describer also fills is dropped);
 * `startFrom` is `{ library, options, optionsFor?, accepts(data) }`: the name of the library "Start from" opens (a key of `COGWorkbenchApp.libraryOpeners`),
 * the options it opens with, and the rule for what may seed a draft. `optionsFor(system)`, when given, computes those options from the draft's `system` (it replaces `options`).
 * Optional `documentName` (`'Item'` when absent, or `'Actor'`): the document the kind drafts, which decides the window that opens it.
 * Also required: `fallbackShape`, the drawing when no registered shape is picked. Optional: `setupKind` (the setup and builder kind the
 * mode switch hands the draft to; the create type when absent), `available()` (whether the Workbench is offered now; true when absent), `binGroups(viewer)` (the groups the bin
 * lists for a viewer `{ isGM, user, character }`, a subset of `groups`), `seed()` (the `system` a new draft starts from),
 * `redirect(seed)` (another create type whose Workbench takes the seed), `conditionArrays` (the row arrays a condition chip can
 * limit), `nameWords` (`{ partId: lang key }`, a suggested-name word this kind gives a part), `typeLabel` (the lang key of the
 * kind's name in another window's "Opened on the ... Workbench" line; the registered Item type's name when absent) and `words`
 * (`{ title, stageHint, startHint, startStarted, startNotItem, noTarget, drawing, nameFallback, remove, removed, controls }`, lang keys that replace the
 * window's weapon words for this kind; the last three read as neutral words when a kind gives other `words` but not these). `startFrom.library` may be null: a kind with no library draws no "Start from" button.
 */
import { ROW_ARRAYS } from '../../utils/row-kinds/registry.mjs';
import { WORKBENCH_GROUPS } from './registry.mjs';

/** The words of the window a kind may replace with its own lang keys (`words`). */
const WINDOW_WORD_KEYS = Object.freeze(['title', 'stageHint', 'startHint', 'startStarted', 'startNotItem', 'noTarget', 'drawing', 'nameFallback', 'remove', 'removed', 'controls']);

/** The documents a kind drafts: an Item (the default) or an Actor (the mob's kind, keyed `Actor:<type>`, 10.62 D3). Each has its own window class. */
const DOCUMENT_NAMES = Object.freeze(['Item', 'Actor']);

/** @type {Map<string, object>} */
const KINDS = new Map();

/**
 * Add or replace a kind.
 * @param {object} def see the module comment
 * @returns {object} the frozen kind
 * @throws {Error} when a key is missing or of the wrong kind
 */
export function registerWorkbenchKind(def) {
  const name = (message) => `registerWorkbenchKind: kind "${def?.createType}" ${message}`;
  if (typeof def?.createType !== 'string' || !def.createType.trim()) throw new Error('registerWorkbenchKind: a kind needs a text "createType"');
  if (!Array.isArray(def.groups)) throw new Error(name('needs "groups", the bin\'s order (empty for a kind with no bin)'));
  const bad = def.groups.find((group) => !WORKBENCH_GROUPS.includes(group));
  if (bad) throw new Error(name(`has group "${bad}"; use ${WORKBENCH_GROUPS.join(', ')}`));
  for (const key of ['drawOptions', 'nameNoun']) {
    if (typeof def[key] !== 'function') throw new Error(name(`needs a function "${key}"`));
  }
  if (typeof def.fallbackShape?.draw !== 'function' || typeof def.fallbackShape?.id !== 'string') throw new Error(name('needs "fallbackShape", a shape with an id and a draw function'));
  if (def.setupKind !== undefined && (typeof def.setupKind !== 'string' || !def.setupKind.trim())) throw new Error(name('has a "setupKind" that is not text'));
  for (const key of ['binGroups', 'seed', 'redirect', 'available']) {
    if (def[key] !== undefined && typeof def[key] !== 'function') throw new Error(name(`has "${key}" that is not a function`));
  }
  const badArray = (def.conditionArrays ?? []).find((array) => !Object.hasOwn(ROW_ARRAYS, array));
  if (def.conditionArrays !== undefined && (!Array.isArray(def.conditionArrays) || badArray)) throw new Error(name(`has "conditionArrays" with ${badArray ? `"${badArray}", not a row array` : 'no list'}`));
  if (def.nameWords !== undefined && (!def.nameWords || typeof def.nameWords !== 'object' || Object.values(def.nameWords).some((key) => typeof key !== 'string'))) {
    throw new Error(name('has "nameWords" that is not { partId: lang key }'));
  }
  if (def.typeLabel !== undefined && (typeof def.typeLabel !== 'string' || !def.typeLabel)) throw new Error(name('has a "typeLabel" that is not a lang key'));
  if (def.words !== undefined) {
    const bad = !def.words || typeof def.words !== 'object' ? '' : Object.entries(def.words).find(([key, value]) => !WINDOW_WORD_KEYS.includes(key) || typeof value !== 'string' || !value);
    if (!def.words || typeof def.words !== 'object' || bad) throw new Error(name(`has "words" that is not { ${WINDOW_WORD_KEYS.join(', ')} } lang keys${bad ? ` (at "${bad[0]}")` : ''}`));
  }
  if (def.documentName !== undefined && !DOCUMENT_NAMES.includes(def.documentName)) throw new Error(name(`has a "documentName" that is not ${DOCUMENT_NAMES.map((word) => `"${word}"`).join(' or ')}`));
  if (def.lines !== undefined && typeof def.lines !== 'function') throw new Error(name('has "lines" that is not a function'));
  if (typeof def.startFrom?.accepts !== 'function') throw new Error(name('needs "startFrom.accepts", a function'));
  if (def.startFrom.optionsFor !== undefined && typeof def.startFrom.optionsFor !== 'function') throw new Error(name('has "startFrom.optionsFor" that is not a function'));
  const kind = Object.freeze({ ...def, groups: Object.freeze([...def.groups]), ...(def.conditionArrays ? { conditionArrays: Object.freeze([...def.conditionArrays]) } : {}) });
  KINDS.set(kind.createType, kind);
  return kind;
}

/**
 * @param {string} createType
 * @returns {object|null} the registered kind, or null
 */
export function workbenchKind(createType) {
  return KINDS.get(createType) ?? null;
}

/**
 * Whether a create type has a Workbench to open now: a kind is registered for it and says it is available.
 * @param {string} createType
 * @returns {boolean}
 */
export function hasWorkbench(createType) {
  const kind = KINDS.get(createType);
  return Boolean(kind && (kind.available ? kind.available() : true));
}
