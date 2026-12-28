/** Core kinds of `damageModifiers` (discriminator `mode`), registered at import. */
import { registerCoreKind, ROLL_STAT, damagePartOf, multiplyInto, suppressInto, appraisal, pricedAs } from './registry.mjs';
import { diceBonusLevel, tierLevel, RANK_DAMAGE_DIE_LEVEL } from '../../data/rules/value-rules.mjs';
import { signed, typeSuffix } from './summary-text.mjs';
import { rowSourceLabel } from '../effects/row-source-label.mjs';
import { firstScalar } from '../first-scalar.mjs';
import { STAT_KEYS } from '../ui/field-options.mjs';

// --- damageModifiers (discriminator `mode`) ---------------------------------

/** The bonus level an `add` row's Stat adds: 0 with none, `damageStat` for a Stat or the roll's own, null for a Stat no actor has. */
function addRowStatLevel(row, ctx) {
  const stat = String(firstScalar(row.stat, '') ?? '').toLowerCase().trim();
  if (!stat) return 0;
  return stat === ROLL_STAT || STAT_KEYS.includes(stat) ? ctx.prices.damageStat : null;
}

registerCoreKind('damageModifiers', {
  id: 'add',
  label: 'COG.Rows.Kind.Damage.add.Label',
  hint: 'COG.Rows.Kind.Damage.add.Hint',
  fields: ['value', 'dice', 'stat', 'damageType', 'option'],
  // `rank` marks the row as a Rank damage die: it appraises as Table 46's Rank die level. A Critical Hit doubles only the base dice, so no row is doubled either way.
  option: { label: 'COG.Rows.Kind.Damage.add.OptionLabel', hint: 'COG.Rows.Kind.Damage.add.OptionHint', choices: ['standard', 'rank'], default: 'standard', labels: { standard: 'COG.Rows.Kind.Damage.add.Option.standard', rank: 'COG.Rows.Kind.Damage.add.Option.rank' } },
  scaled: { value: 'whole' },
  snapshot: [],
  apply: {
    damage(acc, row, ctx) {
      const part = damagePartOf(row, { ...ctx, serial: ctx.serial ?? acc.addParts.length });
      if (!part) return false;
      acc.addParts.push(part);
    },
    // The standby part rolled at roll time already carries the row.
    target() {}
  },
  // +N damage is bonus level N and a die is its d6s (core p. 224, p. 226); the Rank damage die is Table 46's level 6. A named
  // Stat adds its Mod to the damage: the proposed `damageStat` level, what a weapon gaining a damage stat its Skill lacks
  // costs and what `suppress_stat` takes off (Question 6495 a). A Stat no actor has leaves the whole row unpriced.
  appraise(row, ctx) {
    const stat = addRowStatLevel(row, ctx);
    if (stat === null) return null;
    if (row.option === 'rank') return appraisal(RANK_DAMAGE_DIE_LEVEL + stat, 'other');
    return appraisal((Number(row.value) || 0) + diceBonusLevel(row.dice) + stat, 'other');
  },
  summarize(row) {
    const stat = row.stat === ROLL_STAT ? "the roll's Stat Mod" : (row.stat ? row.stat.toUpperCase() : '');
    const amount = [row.dice, row.value ? signed(Number(row.value)) : '', stat].filter(Boolean).join(' ');
    return `${amount || '+0'}${typeSuffix(row)} Dmg${row.option === 'rank' ? ' (Rank die)' : ''}`;
  },
  describeTarget(row, { standby }) {
    const note = row.scaleNote ? ` (${row.scaleNote})` : '';
    return {
      effect: standby === null || standby === undefined ? '+' : `+${Number(standby) || 0}`,
      line: `+${Number(standby) || 0} ${row.label}${note}`
    };
  }
});

registerCoreKind('damageModifiers', {
  id: 'multiply',
  label: 'COG.Rows.Kind.Damage.multiply.Label',
  hint: 'COG.Rows.Kind.Damage.multiply.Hint',
  fields: ['multiplier', 'damageType'],
  // An always-on x2 on damage is an epic benefit; a row that applies only under a condition is scaled by the row's share.
  appraise(row, ctx) { return pricedAs((Number(row.multiplier) - 1) * tierLevel('epic', ctx.prices), 'other'); },
  scaled: { multiplier: 'factor' },
  snapshot: ['multiplier'],
  apply: {
    damage(acc, row, ctx) {
      const mult = Number(row.multiplier);
      if (!Number.isFinite(mult)) return false;
      multiplyInto(acc.multipliers, row.damageType, mult);
      acc.multiplierSources.push(`${rowSourceLabel(row, ctx.source) || 'Modifier'} (x${mult}${ctx.scale ? `, ${ctx.scale.note}` : ''})`);
    },
    target(acc, row) {
      multiplyInto(acc.multipliers, row.damageType, row.multiplier);
    }
  },
  summarize(row) {
    return `x${row.multiplier}${typeSuffix(row) || ' Total'} Dmg`;
  },
  describeTarget(row) {
    return { effect: `×${row.multiplier}`, line: `${row.label} ×${row.multiplier}${row.scaleNote ? ` (${row.scaleNote})` : ''}` };
  }
});

registerCoreKind('damageModifiers', {
  id: 'suppress_stat',
  label: 'COG.Rows.Kind.Damage.suppress_stat.Label',
  hint: 'COG.Rows.Kind.Damage.suppress_stat.Hint',
  fields: ['damageType'],
  // Losing the stat mod on damage is the mirror of adding it to a weapon that has none.
  appraise(row, ctx) { return pricedAs(-ctx.prices.damageStat, 'other'); },
  snapshot: [],
  apply: {
    damage(acc, row) { suppressInto(acc, row); },
    target(acc, row) { suppressInto(acc, row); }
  },
  summarize(row) {
    // Names what is suppressed: bare "No stat mod" read like an empty row
    return `${row.damageType ? `${row.damageType} ` : ''}Dmg adds no stat mod`;
  },
  describeTarget(row) {
    return { effect: 'no stat', line: `${row.label}: no stat` };
  }
});

// Declares all of the matching damage one type: every part the row's condition matches takes that type, so Resistance and
// Vulnerability at apply see the new type. Two rows: the last one in evaluation order wins. A blank type does nothing.
registerCoreKind('damageModifiers', {
  id: 'retype',
  label: 'COG.Rows.Kind.Damage.retype.Label',
  hint: 'COG.Rows.Kind.Damage.retype.Hint',
  fields: ['damageType'],
  // A fixed change to an uncommon damage type is a minor benefit (core p. 159); to a common type it is nothing.
  appraise(row, ctx) { return pricedAs(ctx.damageTypeRarity(row.damageType) === 'uncommon' ? tierLevel('minor', ctx.prices) : 0, 'other'); },
  apply: {
    damage(acc, row, ctx) {
      const type = typeof row.damageType === 'string' ? row.damageType.trim() : '';
      if (!type) return false;
      acc.retype = { type, label: rowSourceLabel(ctx, ctx.source) || 'Modifier' };
    }
  },
  summarize(row) { return `All Dmg becomes ${row.damageType || '(no type)'}`; }
});

// A bonus to a heal, in Health Bar slots, read only by the heal amount of a Skill or Spell the owner uses (`healBonusSlots`).
registerCoreKind('damageModifiers', {
  id: 'healAdd',
  label: 'COG.Rows.Kind.Damage.healAdd.Label',
  hint: 'COG.Rows.Kind.Damage.healAdd.Hint',
  fields: ['value'],
  scaled: { value: 'whole' },
  apply: {
    heal(acc, row, ctx) {
      const slots = Number(row.value) || 0;
      if (!slots) return false;
      acc.slots += slots;
      acc.sources.push(rowSourceLabel(ctx, ctx.source) || 'Modifier');
    }
  },
  appraise(row, ctx) { return appraisal((Number(row.value) || 0) * ctx.prices.healAdd, 'other'); },
  summarize(row) { return `${signed(Number(row.value) || 0)} slot(s) on a heal`; }
});
