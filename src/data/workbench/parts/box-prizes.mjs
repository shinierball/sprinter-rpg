/**
 * src/data/workbench/parts/box-prizes.mjs
 * The loot box's parts (10.60 section 6.2, group `rewards`, create type `loot-box`): the prize rows a box holds when it is opened
 * (`system.box.contents`, the shapes `blankBoxRow` writes, the sheet's own) and "sealed" (`system.box.whenEmpty: 'keep'`, a box that
 * waits for the GM to fill it). Every part is offered to every viewer (Question 4820 (a)); the GM adjudicates whether the box is real.
 * A prize that needs a document (an item, a spell tome, a roll table) is made by dropping the document on the box, the sheet's own
 * drop; `prize-item` only recognises the rows such a drop writes. Each prize row is its sentence's card (`loot-box-row.hbs`).
 */
import { getPath } from '../../../utils/set-path.mjs';
import { GOLD_PRIZE_START_FORMULA, blankBoxRow } from '../../loot-box-rows.mjs';
import { BOX_CREATE_TYPE } from '../../builders/loot-create-types.mjs';
import { registerWorkbenchPart } from '../registry.mjs';

/** The prize row kinds of the sheet (`blankBoxRow`'s first argument). */
const GOLD = 'gold';
const MAGIC_ITEM = 'magicItem';
const CHOICE = 'choice';
/** The kinds a dropped document writes: an Item, a spell tome, a roll table. */
const DROPPED_KINDS = Object.freeze(['item', 'spell', 'table']);
/** What `whenEmpty` says for a box that waits for the GM. */
const KEEP = 'keep';

const CONTENTS = 'system.box.contents';
const rowsOf = (system) => (Array.isArray(system?.box?.contents) ? system.box.contents : []);

/** The places of the rows of these kinds. */
const placesOf = (system, kinds) => rowsOf(system).flatMap((row, index) => (kinds.includes(String(row?.kind ?? '')) ? [{ path: `${CONTENTS}.${index}` }] : []));

/** The row at the end of `path` taken out of the contents. */
function withoutRow(system, path) {
  const at = Number(String(path).split('.').at(-1));
  return { [CONTENTS]: rowsOf(system).filter((row, index) => index !== at).map((row) => ({ ...row })) };
}

/**
 * One prize part that appends a row of one kind.
 * @param {object} spec
 * @param {string} spec.id
 * @param {string} spec.lang the lang name under `COG.Workbench.Box.Part`
 * @param {string} spec.kind the row kind it appends and finds
 * @param {object} spec.extra the keys the new row starts with besides its kind
 * @param {object} spec.mark
 * @param {string[]} spec.blanks
 */
function prizePart({ id, lang, kind, extra = {}, mark, blanks, ...rest }) {
  return {
    id,
    group: 'rewards',
    createTypes: [BOX_CREATE_TYPE],
    labelKey: `COG.Workbench.Box.Part.${lang}.Label`,
    hintKey: `COG.Workbench.Box.Part.${lang}.Hint`,
    slot: 'tip',
    mark,
    nameWordKey: `COG.Workbench.Box.NameWord.${lang}`,
    blanks,
    add: (system) => ({ [CONTENTS]: [...rowsOf(system), blankBoxRow(kind, extra)] }),
    find: (system) => placesOf(system, [kind]),
    remove: withoutRow,
    ...rest
  };
}

/** The whole number a quantity blank writes: at least one prize. */
const quantityBlank = {
  setBlank: (system, place, key, value) => (key === 'quantity' ? { [`${place}.quantity`]: Math.max(1, Math.trunc(Number(value) || 0)) } : undefined)
};

registerWorkbenchPart(prizePart({
  id: 'prize-gold', lang: 'Gold', kind: GOLD, extra: { formula: GOLD_PRIZE_START_FORMULA }, mark: { kind: 'coin', colour: 'gold' }, blanks: ['formula']
}));

/** The magic item's tier blank is the row's own `tier`; empty means the box's own tier. */
registerWorkbenchPart(prizePart({
  id: 'prize-magic', lang: 'Magic', kind: MAGIC_ITEM, mark: { kind: 'gift', colour: 'gold' }, blanks: ['boxTier'],
  blankValue: (system, place, key) => (key === 'boxTier' ? (getPath({ system }, `${place}.tier`) ?? '') : undefined),
  setBlank: (system, place, key, value) => (key === 'boxTier' ? { [`${place}.tier`]: String(value ?? '').trim() } : undefined)
}));

registerWorkbenchPart(prizePart({
  id: 'prize-choice', lang: 'Choice', kind: CHOICE, extra: { itemType: '' }, mark: { kind: 'gift', colour: 'neutral' }, blanks: ['quantity'], ...quantityBlank
}));

/** A prize that is a document: the part adds nothing and says to drop the document on the box; it finds what a drop wrote. */
registerWorkbenchPart(prizePart({
  id: 'prize-item', lang: 'Item', kind: 'item', mark: { kind: 'gift', colour: 'neutral' }, blanks: ['quantity'], ...quantityBlank,
  add: () => ({}),
  addNote: () => 'COG.Workbench.Box.Note.DropItem',
  find: (system) => placesOf(system, DROPPED_KINDS)
}));

registerWorkbenchPart({
  id: 'sealed',
  group: 'rewards',
  createTypes: [BOX_CREATE_TYPE],
  labelKey: 'COG.Workbench.Box.Part.Sealed.Label',
  hintKey: 'COG.Workbench.Box.Part.Sealed.Hint',
  slot: 'grip',
  nameWordKey: 'COG.Workbench.Box.NameWord.Sealed',
  add: () => ({ 'system.box.whenEmpty': KEEP }),
  find: (system) => (system?.box?.whenEmpty === KEEP ? [{ path: 'system.box.whenEmpty' }] : []),
  remove: () => ({ 'system.box.whenEmpty': '' })
});
