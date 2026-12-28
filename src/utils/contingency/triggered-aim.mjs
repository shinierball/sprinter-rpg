/**
 * Who a triggered use is aimed at (10.99m, D7.5; Question 6331 a). Read from the item's schema and derived tags and from the event,
 * never from a name (Principle 2). Pure.
 *
 * - `holder-recipient`: an item used through `useItem` (loot, activated gear): the holder takes it, no recipient prompt;
 * - `holder`: healing, or a buff-applying item that harms no one: aimed at the holder;
 * - `attacker`: an attack or a debuff-inflicting item on a `hit` with an attacker: aimed at the one who hit;
 * - `area`: an area anchored at the user (a caster-anchored burst, cone or line): the shape itself is at the holder;
 * - `none`: anything else: no target, the item's own range gate decides.
 */
import { getTagsOf, offersAreaTemplate, SKILL_ROLE_TAGS } from '../tag/tag-mechanics.mjs';
import { SELF_TARGET_TAG, INFLICT_DEBUFF_TAG } from '../../data/tag-vocabulary.mjs';
import { appliedBuffRowsAt } from '../effects/applied-buff.mjs';
import { actingRank } from '../skill/rank-source.mjs';

/**
 * @param {Item} item the item the Contingency uses
 * @param {{ event?: string, attackerUuid?: string }} [trigger] the event that fired it and, for a `hit`, who hit
 * @returns {'holder-recipient'|'holder'|'attacker'|'area'|'none'}
 */
export function triggeredAimOf(item, { event = '', attackerUuid = '' } = {}) {
  if (!item) return 'none';
  if (item.type === 'loot' || item.type === 'gear') return 'holder-recipient';
  const tags = getTagsOf(item);
  const heals = tags.has(SKILL_ROLE_TAGS.heal);
  const harms = tags.has(SKILL_ROLE_TAGS.attack) || tags.has(INFLICT_DEBUFF_TAG);
  if (heals) return 'holder';
  if (!harms && appliedBuffRowsAt(item, actingRank(item) || 1).length > 0) return 'holder';
  if (harms && event === 'hit' && attackerUuid) return 'attacker';
  if (offersAreaTemplate(item.system, tags) && tags.has(SELF_TARGET_TAG)) return 'area';
  return 'none';
}
