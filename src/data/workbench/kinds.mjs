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
 * `startFrom` is `{ options, accepts(data) }`: the options the item library opens with, and the rule for what may seed a draft.
 */
import { WORKBENCH_GROUPS } from './registry.mjs';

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
  if (!Array.isArray(def.groups) || !def.groups.length) throw new Error(name('needs "groups", the bin\'s order'));
  const bad = def.groups.find((group) => !WORKBENCH_GROUPS.includes(group));
  if (bad) throw new Error(name(`has group "${bad}"; use ${WORKBENCH_GROUPS.join(', ')}`));
  for (const key of ['drawOptions', 'nameNoun']) {
    if (typeof def[key] !== 'function') throw new Error(name(`needs a function "${key}"`));
  }
  if (def.lines !== undefined && typeof def.lines !== 'function') throw new Error(name('has "lines" that is not a function'));
  if (typeof def.startFrom?.accepts !== 'function') throw new Error(name('needs "startFrom.accepts", a function'));
  const kind = Object.freeze({ ...def, groups: Object.freeze([...def.groups]) });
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
