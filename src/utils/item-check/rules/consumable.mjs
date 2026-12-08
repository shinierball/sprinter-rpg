/**
 * src/utils/item-check/rules/consumable.mjs
 * A consumable does something when used: an outcome, or a spell it casts. Its outcomes' buff, debuff and Skill
 * references, and the spell it casts, must resolve in this world.
 */
import { registerItemRule, finding } from '../registry.mjs';
import { referenceFindings } from '../reference.mjs';
import { OUTCOME_REFERENCES } from '../../item-from-words/draft-fields.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../tag/tag-behaviour.mjs';
import { CRAFT_TAGS, SPACE_TAGS } from '../../tag/tag-mechanics.mjs';
import { itemTagIds } from '../read.mjs';
import { outcomeRestore, outcomeRestoreRounds, RESTORE_TYPES } from '../../loot/outcome-defaults.mjs';

/** Spent by its tag, not by an outcome: a table coupon and a space coupon (`tableCoupons`, `spaceCoupons`). */
const COUPON_TAGS = [CRAFT_TAGS.coupon, SPACE_TAGS.couponRank];

/**
 * Whether a plain item of this kind does something with no outcome. A loot item left at the default type is the
 * generic used-item card (`useItem` step 5: junk, a monster part, a flavour item); a torch lights, a coupon is spent by its tag.
 * A consumable weapon (a thrown explosive) acts through its Attack, which spends one of it, not through an outcome.
 * Only a potion, scroll, wand or `usage.consumable` item that does nothing is a mistake.
 */
function actsWithoutOutcome(item) {
  if (item.system?.isWeapon === true) return true;
  // A placed obscuring area (smoke) acts on the map, not through a row (12.43c).
  if (item.system?.area?.hasArea === true && item.system.area.obscures === true) return true;
  const lootType = String(item.system?.lootType || 'consumable').toLowerCase().trim();
  if (item.type === 'loot' && lootType === 'consumable') return true;
  const tags = itemTagIds(item);
  return hasRuleFlag(item, RULE_FLAGS.emitsLight) || COUPON_TAGS.some((tag) => tags.includes(tag));
}

registerItemRule('consumable', (item, ctx) => {
  const sys = item.system ?? {};
  const out = [];
  const outcomes = (Array.isArray(sys.outcomes) ? sys.outcomes : []).filter((row) => row && typeof row === 'object');
  const spellRef = typeof sys.spellIdentifier === 'string' ? sys.spellIdentifier.trim() : '';
  // A scroll of prayer names a god instead of a spell: that is what reading it does.
  const deity = typeof sys.deity === 'string' ? sys.deity.trim() : '';
  if (!outcomes.length && !spellRef && !deity && !actsWithoutOutcome(item)) out.push(finding('consumable.no-outcome', 'warning', 'system.outcomes'));
  outcomes.forEach((row, i) => {
    // A full restore has no amount to spread over rounds: the resolver restores it in full at once.
    if (RESTORE_TYPES.has(String(row.type ?? '').toLowerCase()) && outcomeRestore(row).full && outcomeRestoreRounds(row) > 0) out.push(finding('outcomeRow.restore-full-over-rounds', 'warning', `system.outcomes[${i}].overRounds`));
    for (const [field, kind] of Object.entries(OUTCOME_REFERENCES)) {
      if (!row[field]) continue;
      const path = `system.outcomes[${i}].${field}`;
      out.push(...referenceFindings([kind], row[field], ctx, path, () => finding('consumable.reference-unresolved', 'warning', path, { kind, ref: String(row[field]) })));
    }
  });
  if (spellRef) {
    out.push(...referenceFindings(['spells'], spellRef, ctx, 'system.spellIdentifier', () => finding('consumable.reference-unresolved', 'warning', 'system.spellIdentifier', { kind: 'spells', ref: spellRef })));
  }
  return out;
});
