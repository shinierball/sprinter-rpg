/**
 * src/data/workbench/parts/gear/uses.mjs
 * The gear kind's own `uses` parts (10.58 section 6): the Use button (`system.hasActivatedAbility`, without which gear does nothing
 * when used) and Single use (the stored tag `usage.consumable`, which `itemUsage` reads first, so each use spends one of the quantity
 * and the last leaves its used form). The outcome parts and `charges` are the shared ones (`../outcomes.mjs`, `../charges.mjs`).
 */
import { USAGE_KINDS } from '../../../../utils/tag/tag-mechanics.mjs';
import { registerWorkbenchPart } from '../../registry.mjs';
import { removeRowAt } from '../stat-rows.mjs';
import { activateGear, activatedNote } from '../use-gear.mjs';

const ONE_FIELD = 'COG.Workbench.Note.OneField';
const SINGLE_USE_CHARGES = 'COG.Workbench.Uses.Note.SingleUseCharges';

const tagsOf = (system) => (Array.isArray(system?.tags) ? system.tags : []);

/** The usage tags Single use takes out: the other two ways an item is used (`itemUsage` reads the consumable tag first anyway). */
const OTHER_USAGE_TAGS = Object.freeze([USAGE_KINDS.reusable, USAGE_KINDS.rechargeable]);

const isSingleUse = (system) => tagsOf(system).includes(USAGE_KINDS.consumable);

registerWorkbenchPart({
  id: 'use-button',
  group: 'uses',
  createTypes: ['gear'],
  labelKey: 'COG.Workbench.Uses.Part.UseButton.Label',
  hintKey: 'COG.Workbench.Uses.Part.UseButton.Hint',
  slot: 'tip',
  mark: { kind: 'button', colour: 'signal' },
  nameWordKey: 'COG.Workbench.Uses.NameWord.UseButton',
  add: (system) => (system?.hasActivatedAbility === true ? {} : { 'system.hasActivatedAbility': true }),
  addNote: (system) => (system?.hasActivatedAbility === true ? ONE_FIELD : ''),
  find: (system) => (system?.hasActivatedAbility === true ? [{ path: 'system.hasActivatedAbility' }] : []),
  remove: () => ({ 'system.hasActivatedAbility': false })
});

registerWorkbenchPart({
  id: 'single-use',
  group: 'uses',
  createTypes: ['gear'],
  labelKey: 'COG.Workbench.Uses.Part.SingleUse.Label',
  hintKey: 'COG.Workbench.Uses.Part.SingleUse.Hint',
  slot: 'tip',
  mark: { kind: 'sticker', colour: 'neutral' },
  nameWordKey: 'COG.Workbench.Uses.NameWord.SingleUse',
  blanks: ['usedForm'],
  // The place is the tag (`system.tags.<i>`); what the item leaves is its own field.
  blankValue: (system, place, key) => (key === 'usedForm' ? (system?.usedInto ?? '') : undefined),
  setBlank: (system, place, key, value) => (key === 'usedForm' ? { 'system.usedInto': value } : undefined),
  add: (system, ctx) => {
    if (isSingleUse(system)) return {};
    const tags = tagsOf(system).filter((tag) => !OTHER_USAGE_TAGS.includes(tag));
    return { 'system.tags': [...tags, USAGE_KINDS.consumable], ...activateGear(system, ctx) };
  },
  // An item with charges stays a multi-dose item: each use spends a charge (`itemUsage`, 3.76), so the note says so.
  addNote: (system, ctx) => {
    if (isSingleUse(system)) return ONE_FIELD;
    return Number(system?.charges?.max) > 0 ? SINGLE_USE_CHARGES : activatedNote(system, ctx);
  },
  find: (system) => tagsOf(system).flatMap((tag, index) => (tag === USAGE_KINDS.consumable ? [{ path: `system.tags.${index}` }] : [])),
  remove: removeRowAt
});
