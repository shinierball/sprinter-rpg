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
 * The vocabulary. `kind` is how the input behaves (`text`, `number` a decimal, `whole`, `select`, or `pick`: a select of one
 * Skill, buff, debuff or deity that a long list needs searched), `options` (a select or pick) names the list its choices come
 * from, `labelKey` is its label. A key no part names yet is data only; the provider of its list comes with its first user.
 */
export const WORKBENCH_BLANKS = Object.freeze({
  dice: Object.freeze({ kind: 'text', labelKey: 'COG.Workbench.Sentences.Blank.dice' }),
  value: Object.freeze({ kind: 'number', labelKey: 'COG.Workbench.Sentences.Blank.value' }),
  radius: Object.freeze({ kind: 'whole', labelKey: 'COG.Workbench.Sentences.Blank.radius' }),
  lineLength: Object.freeze({ kind: 'whole', labelKey: 'COG.Workbench.Sentences.Blank.lineLength' }),
  damageType: Object.freeze({ kind: 'select', options: 'damageTypes', labelKey: 'COG.Workbench.Sentences.Blank.damageType' }),
  moment: Object.freeze({ kind: 'select', options: 'moments', labelKey: 'COG.Workbench.Sentences.Blank.moment' }),
  targetFilter: Object.freeze({ kind: 'select', options: 'targetFilter', labelKey: 'COG.Workbench.Sentences.Blank.targetFilter' }),
  hands: Object.freeze({ kind: 'select', options: 'wield', labelKey: 'COG.Workbench.Sentences.Blank.hands' }),
  amount: Object.freeze({ kind: 'whole', labelKey: 'COG.Workbench.Sentences.Blank.amount' }),
  stat: Object.freeze({ kind: 'select', options: 'stats', labelKey: 'COG.Workbench.Sentences.Blank.stat' }),
  statForm: Object.freeze({ kind: 'select', options: 'statForms', labelKey: 'COG.Workbench.Sentences.Blank.statForm' }),
  skill: Object.freeze({ kind: 'pick', options: 'skills', labelKey: 'COG.Workbench.Sentences.Blank.skill' }),
  buff: Object.freeze({ kind: 'pick', options: 'buffs', labelKey: 'COG.Workbench.Sentences.Blank.buff' }),
  debuff: Object.freeze({ kind: 'pick', options: 'debuffs', labelKey: 'COG.Workbench.Sentences.Blank.debuff' }),
  cureTarget: Object.freeze({ kind: 'pick', options: 'cureTargets', labelKey: 'COG.Workbench.Sentences.Blank.cureTarget' }),
  deity: Object.freeze({ kind: 'pick', options: 'deities', labelKey: 'COG.Workbench.Sentences.Blank.deity' }),
  ward: Object.freeze({ kind: 'select', options: 'wards', labelKey: 'COG.Workbench.Sentences.Blank.ward' }),
  formula: Object.freeze({ kind: 'text', labelKey: 'COG.Workbench.Sentences.Blank.formula' }),
  quantity: Object.freeze({ kind: 'whole', labelKey: 'COG.Workbench.Sentences.Blank.quantity' }),
  weight: Object.freeze({ kind: 'whole', labelKey: 'COG.Workbench.Sentences.Blank.weight' }),
  outcomeTarget: Object.freeze({ kind: 'select', options: 'outcomeTargets', labelKey: 'COG.Workbench.Sentences.Blank.outcomeTarget' }),
  lightGate: Object.freeze({ kind: 'select', options: 'lightGates', labelKey: 'COG.Workbench.Sentences.Blank.lightGate' }),
  escapeDifficulty: Object.freeze({ kind: 'select', options: 'escapeDifficulties', labelKey: 'COG.Workbench.Sentences.Blank.escapeDifficulty' }),
  failDegree: Object.freeze({ kind: 'select', options: 'failDegrees', labelKey: 'COG.Workbench.Sentences.Blank.failDegree' }),
  boxTier: Object.freeze({ kind: 'select', options: 'lootBoxTiers', labelKey: 'COG.Workbench.Sentences.Blank.boxTier' }),
  boxKind: Object.freeze({ kind: 'select', options: 'lootBoxKinds', labelKey: 'COG.Workbench.Sentences.Blank.boxKind' }),
  whenEmpty: Object.freeze({ kind: 'select', options: 'boxWhenEmpty', labelKey: 'COG.Workbench.Sentences.Blank.whenEmpty' }),
  usedForm: Object.freeze({ kind: 'select', options: 'usedForms', labelKey: 'COG.Workbench.Sentences.Blank.usedForm' }),
  rank: Object.freeze({ kind: 'whole', labelKey: 'COG.Workbench.Sentences.Blank.rank' }),
  rangeFeet: Object.freeze({ kind: 'whole', labelKey: 'COG.Workbench.Sentences.Blank.rangeFeet' }),
  rounds: Object.freeze({ kind: 'whole', labelKey: 'COG.Workbench.Sentences.Blank.rounds' }),
  unit: Object.freeze({ kind: 'select', options: 'cooldownUnits', labelKey: 'COG.Workbench.Sentences.Blank.unit' }),
  buffTarget: Object.freeze({ kind: 'select', options: 'buffTargets', labelKey: 'COG.Workbench.Sentences.Blank.buffTarget' }),
  giftZone: Object.freeze({ kind: 'select', options: 'giftZones', labelKey: 'COG.Workbench.Sentences.Blank.giftZone' }),
  words: Object.freeze({ kind: 'text', labelKey: 'COG.Workbench.Sentences.Blank.words' }),
  tableType: Object.freeze({ kind: 'select', options: 'tableTypes', labelKey: 'COG.Workbench.Sentences.Blank.tableType' }),
  bossTier: Object.freeze({ kind: 'select', options: 'bossTiers', labelKey: 'COG.Workbench.Sentences.Blank.bossTier' })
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
 * @param {object} [ctx] the window's catalogs (what the part's `add` is given), passed on as `setBlank`'s fifth argument
 * @param {Function} [onNote] called with the part's note when its `setBlank` answered `{ update, note }` (a lang key, or `{ key, data }` as an
 *   `addNote` may give); a `setBlank` that answers a plain update has none
 * @returns {object} an update for the draft (empty for a key outside the vocabulary)
 */
export function writeBlank(part, system, place, key, raw, field = blankField(place, key), ctx = {}, onNote = null) {
  const kind = WORKBENCH_BLANKS[key]?.kind;
  if (!kind) return {};
  const whole = kind === 'whole';
  const answer = part?.setBlank?.(system, place, key, blankUpdate('v', whole ? 'number' : kind, raw, { whole }).v, ctx);
  // A part may add a note to its update: `{ update, note }`. No update path is spelled `update`, so the pair is told from a plain update by that key.
  const noted = answer && typeof answer === 'object' && Object.hasOwn(answer, 'update') && Object.hasOwn(answer, 'note');
  if (noted && answer.note) onNote?.(answer.note);
  const own = noted ? answer.update : answer;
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
