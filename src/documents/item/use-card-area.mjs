/**
 * The Place Area button on a Use card (12.43c, Question 4452 a): gear or a consumable with an `area` (a smoke bomb) offers
 * the same button a spell or skill card has, so the cloud can be put on the map.
 */
import { areaSystemAt } from '../../utils/area/area-geometry.mjs';
import { offersAreaTemplate } from '../../utils/tag/tag-mechanics.mjs';
import { getItemAllTags } from '../active-tags.mjs';
import { areaTemplateButtonHtml } from '../actor/use-card-parts.mjs';

/**
 * @param {Actor|null} actor the user (the button needs a holder)
 * @param {Item} item the item Used
 * @returns {string} the button block, '' when the item offers no area
 */
export function useCardAreaHtml(actor, item) {
  if (!actor) return '';
  const tags = item.allTags instanceof Set ? item.allTags : getItemAllTags(item);
  if (!offersAreaTemplate(areaSystemAt(item, 0), tags)) return '';
  return areaTemplateButtonHtml(actor, item, { rank: 0, idKind: 'item', wrapperStyle: 'margin-top: 10px; padding-top: 6px; border-top: 1px dashed var(--cog-danger);' });
}
