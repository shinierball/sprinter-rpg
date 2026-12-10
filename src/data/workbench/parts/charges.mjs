/**
 * src/data/workbench/parts/charges.mjs
 * "Charges" (10.60 section 6.2, group `uses`): how many times the item can be used before it is spent (`system.charges`, a counter
 * with a `value` and a `max`). One id for loot and gear (10.57 section 6.11): a wand starts at one charge, a gadget at three. The
 * blank is the most charges; typing it sets the remaining count to the same number, so a new counter starts full. The wand's charges
 * live here only. Using the last charge and one more asks for a Rule Break (Directive 2); nothing here blocks.
 */
import { getPath } from '../../../utils/set-path.mjs';
import { payloadDocumentType } from '../../builders/item-payload.mjs';
import { registerWorkbenchPart } from '../registry.mjs';
import { USE_CREATE_TYPES, activateGear, activatedNote } from './use-gear.mjs';

/** The charges a new counter starts with, by the document type the create type builds. */
const CHARGES_START = Object.freeze({ loot: 1, gear: 3 });

const hasCharges = (system) => Number(system?.charges?.max) > 0;

registerWorkbenchPart({
  id: 'charges',
  group: 'uses',
  createTypes: USE_CREATE_TYPES,
  labelKey: 'COG.Workbench.Uses.Part.Charges.Label',
  hintKey: 'COG.Workbench.Uses.Part.Charges.Hint',
  slot: 'tip',
  mark: { kind: 'pips', colour: 'gold' },
  nameWordKey: 'COG.Workbench.Uses.NameWord.Charges',
  blanks: ['amount'],
  blankValue: (system, place, key) => (key === 'amount' ? (getPath({ system }, `${place}.max`) ?? '') : undefined),
  // The most charges and the charges left move together, so a counter never starts spent.
  setBlank: (system, place, key, value) => (key === 'amount' ? { [`${place}.max`]: Math.max(1, Math.trunc(Number(value) || 0)), [`${place}.value`]: Math.max(1, Math.trunc(Number(value) || 0)) } : undefined),
  add: (system, ctx) => {
    if (hasCharges(system)) return {};
    const start = CHARGES_START[payloadDocumentType(ctx?.createType)] ?? CHARGES_START.loot;
    return { 'system.charges.value': start, 'system.charges.max': start, ...activateGear(system, ctx) };
  },
  addNote: (system, ctx) => (hasCharges(system) ? 'COG.Workbench.Note.OneField' : activatedNote(system, ctx)),
  find: (system) => (hasCharges(system) ? [{ path: 'system.charges' }] : []),
  remove: () => ({ 'system.charges.value': 0, 'system.charges.max': 0 })
});
