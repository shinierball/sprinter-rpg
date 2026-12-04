/**
 * src/utils/item-check/rules/applied-buffs.mjs
 * The buffs a skill or spell applies (`system.appliedBuffs`): the buff must exist in this world, the target must be a
 * tag that says who it reaches (else the row acts as Self Only), and a row that reaches allies or everyone with no
 * distance reaches the caster only (`gatherBuffRecipients` gathers nobody else without a reach).
 */
import { registerItemRule, finding } from '../registry.mjs';
import { referenceFindings } from '../reference.mjs';
import { hasRecipientsBlock, rowRecipients, gatherNeedsReach } from '../../effects/applied-buff.mjs';

registerItemRule('*', (item, ctx) => {
  if (item?.type !== 'skill' && item?.type !== 'spell') return [];
  const rows = Array.isArray(item.system?.appliedBuffs) ? item.system.appliedBuffs : [];
  const out = [];
  rows.forEach((row, i) => {
    if (!row || typeof row !== 'object' || !String(row.buff ?? '').trim()) return;
    const path = `system.appliedBuffs[${i}]`;
    out.push(...referenceFindings(['buffs'], row.buff, ctx, `${path}.buff`, () => finding('row.reference-unresolved', 'warning', `${path}.buff`, { kind: 'buffs', ref: String(row.buff) })));
    if (!hasRecipientsBlock(row.target)) {
      out.push(finding('appliedBuff.no-recipients', 'warning', `${path}.target`, { target: String(row.target ?? '') }));
      return;
    }
    const { spec } = rowRecipients(row);
    if (gatherNeedsReach(spec.gather) && !(Number(row.range) > 0)) {
      out.push(finding('appliedBuff.no-reach', 'warning', `${path}.range`, { target: spec.label }));
    }
  });
  return out;
});
