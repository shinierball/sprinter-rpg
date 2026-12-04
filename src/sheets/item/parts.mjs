/**
 * The item sheet's parts: the template of every part id, the frame parts every item renders around its body part,
 * and which part ids one item renders.
 */
import { SYSTEM_PATH } from '../../constants.mjs';
import { ITEM_TYPE_PART } from '../../data/item-type-parts.mjs';
import { debuffView } from '../../utils/effects/debuff-mask.mjs';
import { modifierArrayKeys } from './util.mjs';

// `scrollable` keeps each part's scroll position across a re-render (a pick or any field change), so the form does not jump to the top.
const part = (name) => ({ template: `${SYSTEM_PATH}/templates/items/parts/${name}.hbs`, scrollable: [''] });

/** Parts every item renders around its body part (`modifiers` only when the item's schema has a modifier row array). */
export const ITEM_FRAME_PARTS = Object.freeze({ before: ['header', 'findings', 'summary'], after: ['modifiers', 'interrupt', 'light', 'tags'] });

export const ITEM_PART_TEMPLATES = {
  header: part('header'),
  findings: part('findings'),
  summary: part('summary'),
  skill: part('skill'),
  attack: part('attack'),
  spell: part('spell'),
  gear: part('gear'),
  race: part('race'),
  class: part('class'),
  deity: part('deity'),
  patron: part('patron'),
  traits: part('traits'),
  buff: part('buff'),
  debuff: part('debuff'),
  debuffMasked: part('debuff-masked'),
  loot: part('loot'),
  achievement: part('achievement'),
  spaceUpgrade: part('space-upgrade'),
  modifiers: part('modifiers'),
  interrupt: part('interrupt'),
  light: part('light'),
  tags: part('tags')
};

/** The one part a debuff the GM hid shows a viewer who is not the GM: the stand-in name, picture and description. */
export const MASKED_DEBUFF_PART = 'debuffMasked';

/**
 * The part ids this item renders, in order.
 * @param {object} item
 * @param {{ isGM?: boolean }} [user] the viewer; given, a debuff hidden from them renders only the masked part
 */
export function itemPartIds(item, user) {
  if (user && item?.type === 'debuff' && debuffView(item, user).masked) return [MASKED_DEBUFF_PART];
  const { before, after } = ITEM_FRAME_PARTS;
  const body = ITEM_TYPE_PART[item.type];
  const hasRows = modifierArrayKeys(item).length > 0;
  return [...before, ...(body ? [body] : []), ...after.filter((id) => id !== 'modifiers' || hasRows)];
}
