/** Core kinds of `tradeModifiers`, registered at import. */
import { registerCoreKind, appraisal } from './registry.mjs';

// --- tradeModifiers (discriminator `kind`; 10.52e) ----------------------------------------------------------------

/** One whole percent from a row, or null when it is not a positive number. */
const percentOf = (row) => {
  const value = Math.trunc(Number(row.value));
  return Number.isFinite(value) && value > 0 ? value : null;
};

/**
 * What a trader's perks add to a merchant quote and to the floor change. `tradeRowsFor` folds the matching rows into
 * `{ discount, saleBonus, interest, breakdown }` (acc): rows of one kind add, so a Rank 15 haggle, a class and a worn card stack.
 */
function registerPercentKind(id, field, line) {
  registerCoreKind('tradeModifiers', {
    id,
    label: `COG.Rows.Kind.Trade.${id}.Label`,
    hint: `COG.Rows.Kind.Trade.${id}.Hint`,
    fields: ['value'],
    apply: {
      trade(acc, row, ctx) {
        const pct = percentOf(row);
        if (pct === null) return false;
        acc[field] += pct;
        acc.breakdown.push(`${ctx.label} (${id} ${pct}%)`);
      }
    },
    // One Stat-like bonus level per percent (Question 2967 b), summed with the item's other levels.
    appraise(row) { return appraisal(percentOf(row) ?? 0, 'stat'); },
    summarize(row) { return line(Number(row.value) || 0); }
  });
}

registerPercentKind('discount', 'discount', (pct) => `${pct}% off what is bought`);
registerPercentKind('saleBonus', 'saleBonus', (pct) => `+${pct}% on what is sold`);
registerPercentKind('interest', 'interest', (pct) => `${pct}% interest on held gold at each new floor`);
