/** Descriptor-only core kinds of the closed arrays (their collectors read the rows directly), registered at import. */
import { registerCoreKind, pricedAs } from './registry.mjs';
import { tierLevel } from '../../data/rules/value-rules.mjs';

/** Halving a spell's mana cost is worth this many minor benefits: each MP a minor detriment (core p. 161), a halving about four MP. */
const MANA_COST_HALVING_MINORS = 4;

// --- closed arrays: descriptors only, their collectors read the rows directly -

registerCoreKind('manaCostModifiers', { id: 'add', label: 'COG.Rows.Kind.ManaCost.add.Label', hint: 'COG.Rows.Kind.ManaCost.add.Hint', fields: ['value'], scaled: { value: 'whole' }, appraise: (row, ctx) => pricedAs(-(Number(row.value) || 0) * tierLevel('minor', ctx.prices), 'other') });
registerCoreKind('manaCostModifiers', { id: 'multiply', label: 'COG.Rows.Kind.ManaCost.multiply.Label', hint: 'COG.Rows.Kind.ManaCost.multiply.Hint', fields: ['multiplier'], scaled: { multiplier: 'factor' }, appraise: (row, ctx) => pricedAs((1 - Number(row.multiplier)) * MANA_COST_HALVING_MINORS * tierLevel('minor', ctx.prices), 'other') });
registerCoreKind('recoveryModifiers', { id: 'default', label: 'COG.Rows.Kind.Recovery.default.Label', hint: 'COG.Rows.Kind.Recovery.default.Hint', fields: ['resource', 'multiplier'], scaled: { multiplier: 'factor' }, appraise: (row, ctx) => pricedAs((Number(row.multiplier) - 1) * tierLevel('moderate', ctx.prices), 'other') });
registerCoreKind('popularityTriggers', { id: 'default', label: 'COG.Rows.Kind.Popularity.default.Label', hint: 'COG.Rows.Kind.Popularity.default.Hint', fields: ['event', 'value', 'oncePer'], scaled: { value: 'whole' }, appraise: (row, ctx) => pricedAs(Math.sign(Number(row.value) || 1) * tierLevel('moderate', ctx.prices), 'other') });
registerCoreKind('aiFavorRatings', { id: 'default', label: 'COG.Rows.Kind.AiFavor.default.Label', hint: 'COG.Rows.Kind.AiFavor.default.Hint', fields: ['value'], appraise: (row, ctx) => pricedAs((Number(row.value) || 0) * ctx.prices.aiFavorPoint, 'other') });
registerCoreKind('statSubstitutions', { id: 'default', label: 'COG.Rows.Kind.Substitution.default.Label', hint: 'COG.Rows.Kind.Substitution.default.Hint', fields: ['scope', 'from', 'to', 'optional'], appraise: (row, ctx) => pricedAs(tierLevel('moderate', ctx.prices), 'other') });
