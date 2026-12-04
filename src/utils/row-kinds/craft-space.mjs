/**
 * The craft kinds a studio (or any other source) can carry beyond the core speed-ups: fewer materials, batching any
 * blueprint, unlocking locked recipes and better salvage on a failed step. Each fold starts its own `acc` field
 * (`acc.x = (acc.x ?? default) ...`), so `collectCraftModifiers` and its callers need no change when a kind is added;
 * the crafting plan reads the folded fields.
 */
import { registerCoreKind, pricedAs } from './registry.mjs';
import { tierLevel, craftSpeedLevel } from '../../data/rules/value-rules.mjs';

registerCoreKind('craftModifiers', {
  id: 'materials',
  label: 'COG.Rows.Kind.Craft.materials.Label',
  hint: 'COG.Rows.Kind.Craft.materials.Hint',
  fields: ['multiplier'],
  appraise(row, ctx) { return pricedAs(craftSpeedLevel(row.multiplier, ctx.prices), 'other'); },
  apply: {
    // Matching multipliers multiply; 0 is allowed (no materials), negatives are refused
    craft(acc, row, ctx) {
      const mult = Number(row.multiplier);
      if (!Number.isFinite(mult) || mult < 0) return false;
      acc.materialMultiplier = (acc.materialMultiplier ?? 1) * mult;
      acc.breakdown.push(`${ctx.label} (materials x${mult})`);
    }
  },
  summarize(row) { return `Materials x${Number(row.multiplier)}`; }
});

registerCoreKind('craftModifiers', {
  id: 'batchAny',
  label: 'COG.Rows.Kind.Craft.batchAny.Label',
  hint: 'COG.Rows.Kind.Craft.batchAny.Hint',
  fields: [],
  appraise(row, ctx) { return pricedAs(tierLevel('minor', ctx.prices), 'other'); },
  apply: {
    craft(acc, row, ctx) {
      acc.batchAny = true;
      acc.breakdown.push(`${ctx.label} (batches any blueprint)`);
    }
  },
  summarize() { return 'Batches any blueprint'; }
});

registerCoreKind('craftModifiers', {
  id: 'unlockRecipes',
  label: 'COG.Rows.Kind.Craft.unlockRecipes.Label',
  hint: 'COG.Rows.Kind.Craft.unlockRecipes.Hint',
  fields: [],
  appraise(row, ctx) { return pricedAs(tierLevel('minor', ctx.prices), 'other'); },
  apply: {
    // The row's condition (checked before this runs) says which recipes: it is matched against the recipe tags the craft carries
    craft(acc, row, ctx) {
      acc.unlocked = true;
      acc.breakdown.push(`${ctx.label} (unlocks locked recipes)`);
    }
  },
  summarize() { return 'Unlocks locked recipes'; }
});

/** The whole tiers a salvage row gives: its value rounded down, 0 when that is below 1 (the row then does nothing). */
function salvageTiers(row) {
  const n = Math.floor(Number(row.value));
  return Number.isFinite(n) && n >= 1 ? n : 0;
}

registerCoreKind('craftModifiers', {
  id: 'salvage',
  label: 'COG.Rows.Kind.Craft.salvage.Label',
  hint: 'COG.Rows.Kind.Craft.salvage.Hint',
  fields: ['value'],
  appraise(row, ctx) { return pricedAs(salvageTiers(row) * tierLevel('minor', ctx.prices), 'other'); },
  apply: {
    // Matching rows add; a failed step's salvage reads this many tiers better
    craft(acc, row, ctx) {
      const n = salvageTiers(row);
      if (!n) return false;
      acc.salvageSteps = (acc.salvageSteps ?? 0) + n;
      acc.breakdown.push(`${ctx.label} (failed crafts salvage ${n} tier${n === 1 ? '' : 's'} better)`);
    }
  },
  summarize(row) {
    const n = salvageTiers(row);
    if (!n) return 'No salvage tiers (set a value of 1 or more)';
    return `Failed crafts salvage ${n} tier${n === 1 ? '' : 's'} better`;
  }
});
