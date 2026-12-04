/**
 * The two craft kinds a Salvage Skill (or any source) carries for a failed craft (core p. 198): `salvageCheck`, the
 * Unopposed check that can save more materials than Table 47, and `craftReroll`, the Rank 15 reroll of a Failure or Near
 * Miss with Advantage. Each fold starts its own `acc` field; the crafting plan reads the folded fields and `craft()`
 * offers them (`documents/actor/craft-salvage.mjs`).
 */
import { registerCoreKind, pricedAs } from './registry.mjs';
import { tierLevel } from '../../data/rules/value-rules.mjs';

const clampShare = (v) => Math.min(1, Math.max(0, Number(v)));

/** "Salvage check: 30 min, keeps half on Success" / "keeps all" / "keeps 75%". */
function checkSummary(row) {
  const share = clampShare(row.multiplier);
  const minutes = Math.max(0, Number(row.value) || 0);
  const keeps = share === 1 ? 'all' : share === 0.5 ? 'half' : `${Math.round(share * 100)}%`;
  return `Salvage check: ${minutes} min, keeps ${keeps} on Success`;
}

registerCoreKind('craftModifiers', {
  id: 'salvageCheck',
  label: 'COG.Rows.Kind.Craft.salvageCheck.Label',
  hint: 'COG.Rows.Kind.Craft.salvageCheck.Hint',
  fields: ['value', 'multiplier'],
  appraise(row, ctx) { return pricedAs(tierLevel('minor', ctx.prices), 'other'); },
  apply: {
    // Per carrying Skill: the highest share and the fewest minutes of its matching rows. A row on a non-Skill has nothing to roll.
    craft(acc, row, ctx) {
      const source = ctx.source;
      const minutes = Number(row.value);
      const share = clampShare(row.multiplier);
      if (source?.type !== 'skill' || !Number.isFinite(minutes) || minutes < 0 || !Number.isFinite(share)) return false;
      const id = String(source.id ?? source._id ?? source.name ?? '');
      acc.salvageChecks ??= {};
      const had = acc.salvageChecks[id];
      acc.salvageChecks[id] = {
        skillId: id,
        skillName: String(source.name ?? ''),
        share: had ? Math.max(had.share, share) : share,
        minutes: had ? Math.min(had.minutes, minutes) : minutes
      };
      acc.breakdown.push(`${ctx.label} (${checkSummary(row)})`);
    }
  },
  summarize: checkSummary
});

registerCoreKind('craftModifiers', {
  id: 'craftReroll',
  label: 'COG.Rows.Kind.Craft.craftReroll.Label',
  hint: 'COG.Rows.Kind.Craft.craftReroll.Hint',
  fields: ['value'],
  appraise(row, ctx) { return pricedAs(tierLevel('minor', ctx.prices), 'other'); },
  apply: {
    // The fewest extra minutes of the matching rows
    craft(acc, row, ctx) {
      const minutes = Number(row.value);
      if (!Number.isFinite(minutes) || minutes < 0) return false;
      acc.craftReroll = { minutes: acc.craftReroll ? Math.min(acc.craftReroll.minutes, minutes) : minutes, label: String(ctx.label ?? '') };
      acc.breakdown.push(`${ctx.label} (reroll a failed craft with Advantage, +${minutes} min)`);
    }
  },
  summarize(row) { return `Reroll a failed or near-missed craft with Advantage (+${Math.max(0, Number(row.value) || 0)} min)`; }
});
