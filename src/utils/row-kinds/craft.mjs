/** Core kinds of `craftModifiers`, registered at import. */
import { registerCoreKind, pricedAs } from './registry.mjs';
import { tierLevel, craftSpeedLevel } from '../../data/rules/value-rules.mjs';

// --- craftModifiers (discriminator `kind`; 3.15 S7) ---------------------------------------------------------------

/**
 * The crafting limits and speed-ups of a skill, a worn tool, or a table or attachment in the space. The crafting plan
 * folds the matching rows into `{ maxBonus, timeMultiplier, batchMultiplier }` (acc), one fold per step.
 */
registerCoreKind('craftModifiers', {
  id: 'maxBonus',
  label: 'COG.Rows.Kind.Craft.maxBonus.Label',
  hint: 'COG.Rows.Kind.Craft.maxBonus.Hint',
  fields: ['value'],
  // A limit the crafter works under, not a benefit: 0 by rule.
  appraise() { return pricedAs(0, 'other'); },
  apply: {
    // acc: { maxBonus: number|null, breakdown }; the highest matching cap wins, no matching row leaves it null (no cap)
    craft(acc, row, ctx) {
      const cap = Number(row.value);
      if (!Number.isFinite(cap)) return false;
      acc.maxBonus = acc.maxBonus === null ? cap : Math.max(acc.maxBonus, cap);
      acc.breakdown.push(`${ctx.label} (up to bonus ${cap})`);
    }
  },
  summarize(row) { return `Crafts up to bonus ${Number(row.value) || 0}`; }
});
registerCoreKind('craftModifiers', {
  id: 'time',
  label: 'COG.Rows.Kind.Craft.time.Label',
  hint: 'COG.Rows.Kind.Craft.time.Hint',
  fields: ['multiplier'],
  appraise(row, ctx) { return pricedAs(craftSpeedLevel(row.multiplier, ctx.prices), 'other'); },
  apply: {
    // Matching multipliers multiply
    craft(acc, row, ctx) {
      const mult = Number(row.multiplier);
      if (!Number.isFinite(mult) || mult <= 0) return false;
      acc.timeMultiplier *= mult;
      acc.breakdown.push(`${ctx.label} (crafting time x${mult})`);
    }
  },
  summarize(row) { return `Crafting time x${Number(row.multiplier)}`; }
});
registerCoreKind('craftModifiers', {
  id: 'batchTime',
  label: 'COG.Rows.Kind.Craft.batchTime.Label',
  hint: 'COG.Rows.Kind.Craft.batchTime.Hint',
  fields: ['multiplier'],
  appraise(row, ctx) { return pricedAs(craftSpeedLevel(row.multiplier, ctx.prices), 'other'); },
  apply: {
    craft(acc, row, ctx) {
      const mult = Number(row.multiplier);
      // 0 is allowed: extra units cost no extra time. Negatives are refused.
      if (!Number.isFinite(mult) || mult < 0) return false;
      acc.batchMultiplier *= mult;
      acc.breakdown.push(`${ctx.label} (batch minutes x${mult})`);
    }
  },
  summarize(row) { return `Batch minutes x${Number(row.multiplier)}`; }
});

registerCoreKind('craftModifiers', {
  id: 'rebuild',
  label: 'COG.Rows.Kind.Craft.rebuild.Label',
  hint: 'COG.Rows.Kind.Craft.rebuild.Hint',
  fields: [],
  appraise(row, ctx) { return pricedAs(tierLevel('minor', ctx.prices), 'other'); },
  apply: {
    // A matching row lets a Repair rebuild a destroyed item without a Rule Break
    craft(acc, row, ctx) {
      acc.rebuild = true;
      acc.breakdown.push(`${ctx.label} (rebuilds destroyed items)`);
    }
  },
  summarize() { return 'Rebuilds destroyed items'; }
});

registerCoreKind('craftModifiers', {
  id: 'tableTier',
  label: 'COG.Rows.Kind.Craft.tableTier.Label',
  hint: 'COG.Rows.Kind.Craft.tableTier.Hint',
  fields: ['multiplier'],
  // A tier-1 table is a minor benefit (core p. 159): each tier more is one, and no table bonus at all costs one.
  appraise(row, ctx) { return pricedAs((Number(row.multiplier) - 1) * tierLevel('minor', ctx.prices), 'other'); },
  apply: {
    // Matching multipliers multiply; 0 is allowed (tables give no bonus), negatives are refused
    craft(acc, row, ctx) {
      const mult = Number(row.multiplier);
      if (!Number.isFinite(mult) || mult < 0) return false;
      acc.tableMultiplier *= mult;
      acc.breakdown.push(`${ctx.label} (table tier x${mult})`);
    }
  },
  summarize(row) { return Number(row.multiplier) === 0 ? 'Crafting tables give no bonus' : `Table tier x${Number(row.multiplier)}`; }
});

registerCoreKind('craftModifiers', {
  id: 'bonusValue',
  label: 'COG.Rows.Kind.Craft.bonusValue.Label',
  hint: 'COG.Rows.Kind.Craft.bonusValue.Hint',
  fields: ['value'],
  // +N to what an enchantment writes is +N to the crafting Skill (core p. 225).
  appraise(row) { return pricedAs(Number(row.value) || 0, 'active'); },
  apply: {
    // Matching rows add; the crafting plan raises the numbers an enchantment writes by the total
    craft(acc, row, ctx) {
      const n = Number(row.value);
      if (!Number.isFinite(n)) return false;
      acc.bonusValue += n;
      acc.breakdown.push(`${ctx.label} (+${n} bonus value)`);
    }
  },
  summarize(row) { return `+${Number(row.value) || 0} bonus value, no extra Difficulty or time`; }
});
