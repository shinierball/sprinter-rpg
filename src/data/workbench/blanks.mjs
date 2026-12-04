/**
 * src/data/workbench/blanks.mjs
 * The Workbench's blanks: the small fields shown beside a sentence or a part chip. A part names the blanks it carries by key
 * (`blanks: ['dice']` under the part's chip, or `lineBlanks` on a line of the describer that is not a row); this file is the
 * closed vocabulary of those keys, each with the kind of input it is and its label, and the one way a blank is read and
 * written, so no part and no sentence handles a field path of its own. Pure.
 *
 * A blank is read and written at a *place* (the path a part was found at, or the line's path) and a key. By default it is the
 * field `<place>.<key>` (or the place itself when it already ends in the key), read and written as the vocabulary's kind says.
 * A part whose data is not shaped like that carries the pair `blankValue(system, place, key)` / `setBlank(system, place, key,
 * value)` for its keys (an on-hit debuff's moment is which list it sits in); either returns `undefined` for a key it does not
 * own, and the default applies.
 */
import { getPath } from '../../utils/set-path.mjs';

/**
 * The vocabulary. `kind` is how the input behaves, `options` (a select only) names the list its choices come from, `labelKey`
 * is its label.
 */
export const WORKBENCH_BLANKS = Object.freeze({
  dice: Object.freeze({ kind: 'text', labelKey: 'COG.Workbench.Sentences.Blank.dice' }),
  value: Object.freeze({ kind: 'number', labelKey: 'COG.Workbench.Sentences.Blank.value' }),
  radius: Object.freeze({ kind: 'whole', labelKey: 'COG.Workbench.Sentences.Blank.radius' }),
  lineLength: Object.freeze({ kind: 'whole', labelKey: 'COG.Workbench.Sentences.Blank.lineLength' }),
  damageType: Object.freeze({ kind: 'select', options: 'damageTypes', labelKey: 'COG.Workbench.Sentences.Blank.damageType' }),
  moment: Object.freeze({ kind: 'select', options: 'moments', labelKey: 'COG.Workbench.Sentences.Blank.moment' }),
  targetFilter: Object.freeze({ kind: 'select', options: 'targetFilter', labelKey: 'COG.Workbench.Sentences.Blank.targetFilter' }),
  hands: Object.freeze({ kind: 'select', options: 'wield', labelKey: 'COG.Workbench.Sentences.Blank.hands' })
});

/**
 * The field a blank edits when the part gives none: the place itself when it already ends in the key, else `<place>.<key>`.
 * @param {string} place
 * @param {string} key
 * @returns {string}
 */
export function blankField(place, key) {
  return String(place).split('.').at(-1) === key ? String(place) : `${place}.${key}`;
}

/**
 * The value a blank shows.
 * @param {object|null} part the part that owns the blank (its `blankValue` is asked first)
 * @param {object} system the draft's `system`
 * @param {string} place
 * @param {string} key
 * @param {string} [field] the field to read when the part does not answer; default `blankField(place, key)`
 * @returns {*}
 */
export function readBlank(part, system, place, key, field = blankField(place, key)) {
  const own = part?.blankValue?.(system, place, key);
  return own !== undefined ? own : (getPath({ system }, field) ?? '');
}

/**
 * The update that writes what the author typed into a blank, converted as the key's kind says (a number blank stores a
 * number, an empty box stores zero; a whole-number blank also drops a typed decimal so the schema never refuses it).
 * @param {object|null} part the part that owns the blank (its `setBlank` is asked first)
 * @param {object} system the draft's `system`
 * @param {string} place
 * @param {string} key
 * @param {string} raw what the control holds
 * @param {string} [field] the field to write when the part does not answer; default `blankField(place, key)`
 * @returns {object} an update for the draft (empty for a key outside the vocabulary)
 */
export function writeBlank(part, system, place, key, raw, field = blankField(place, key)) {
  const kind = WORKBENCH_BLANKS[key]?.kind;
  if (!kind) return {};
  const whole = kind === 'whole';
  const own = part?.setBlank?.(system, place, key, blankUpdate('v', whole ? 'number' : kind, raw, { whole }).v);
  return own ?? blankUpdate(field, whole ? 'number' : kind, raw, { whole });
}

/**
 * The update that writes one blank's value into the draft: a number blank stores a number (an empty box stores zero, as does
 * text that is not a number), the others the text as typed. A whole-number blank drops a typed decimal.
 * @param {string} path a `system.` path
 * @param {string} type `text`, `number` or `select`
 * @param {string} raw what the control holds
 * @param {{ whole?: boolean }} [options] `whole`: the field is a whole number
 * @returns {object}
 */
function blankUpdate(path, type, raw, { whole = false } = {}) {
  if (type === 'number') {
    const number = String(raw).trim() === '' ? 0 : Number(raw) || 0;
    return { [path]: whole ? Math.trunc(number) : number };
  }
  return { [path]: String(raw ?? '').trim() };
}
