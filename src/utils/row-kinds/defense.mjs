/** Core kinds of `defenseModifiers` (discriminator `kind`), registered at import. */
import { registerCoreKind, percentToFraction, appraisal, pricedAs } from './registry.mjs';
import { momentShare } from '../value/condition-worth.mjs';
import { signed, typeSuffix } from './summary-text.mjs';
import { VULNERABILITY_MULTIPLIER, vulnerabilityFactor } from '../damage/vulnerability.mjs';
import { splitRoleTag } from '../../data/tag-vocabulary.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { resistanceBonus, immunityBonus, reflectBonus, diceBonusLevel, tierLevel, ANTI_PIERCING_LEVEL } from '../../data/rules/value-rules.mjs';

/** A resistance, immunity or vulnerability row's damage type rarity: a row naming no type covers them all, priced as the common ones. */
const rarityOf = (row, ctx) => (row.damageType ? ctx.damageTypeRarity(row.damageType) : 'common');

/** The share of damage Resistance takes off (core p. 224: it halves it); Immunity takes all of it. */
const REDUCTION_RESISTANCE_FRACTION = 0.5;

// --- defenseModifiers (discriminator `kind`) --------------------------------

const addDerivedType = (set) => (out, row) => { if (row.damageType) out[set].add(row.damageType); };
const addDerivedValue = (field) => (out, row) => { out[field] += Number(row.value) || 0; };

registerCoreKind('defenseModifiers', {
  id: 'resistance',
  label: 'COG.Rows.Kind.Defense.resistance.Label',
  hint: 'COG.Rows.Kind.Defense.resistance.Hint',
  fields: ['damageType'],
  static: 'unconditional',
  apply: {
    defense(acc) { acc.isResistant = true; acc.percent += 0.5; },
    derived: addDerivedType('resistances')
  },
  appraise(row, ctx) {
    const level = resistanceBonus(rarityOf(row, ctx));
    return level === null ? null : { bonusLevel: level, category: 'other' };
  },
  summarize(row) { return `Resist${typeSuffix(row) || ' All'}`; }
});

registerCoreKind('defenseModifiers', {
  id: 'immunity',
  label: 'COG.Rows.Kind.Defense.immunity.Label',
  hint: 'COG.Rows.Kind.Defense.immunity.Hint',
  fields: ['damageType'],
  static: 'unconditional',
  apply: {
    defense(acc, row, ctx) { acc.immune ??= { label: ctx.label }; },
    derived: addDerivedType('immunities')
  },
  appraise(row, ctx) {
    const level = immunityBonus(rarityOf(row, ctx));
    return level === null ? null : { bonusLevel: level, category: 'other' };
  },
  summarize(row) { return `Immune${typeSuffix(row) || ' All'}`; }
});

registerCoreKind('defenseModifiers', {
  id: 'tempHp',
  label: 'COG.Rows.Kind.Defense.tempHp.Label',
  hint: 'COG.Rows.Kind.Defense.tempHp.Hint',
  fields: ['value'],
  static: 'derived',
  apply: { derived: addDerivedValue('tempHp') },
  appraise(row, ctx) { return appraisal((Number(row.value) || 0) * ctx.prices.tempHp, 'other'); },
  summarize(row) { return `${signed(Number(row.value) || 0)} Temp HP`; }
});

registerCoreKind('defenseModifiers', {
  id: 'reduction',
  label: 'COG.Rows.Kind.Defense.reduction.Label',
  hint: 'COG.Rows.Kind.Defense.reduction.Hint',
  fields: ['percent', 'flat', 'rounding', 'damageType'],
  scaled: { flat: 'whole' },
  static: 'never',
  apply: {
    defense(acc, row) {
      acc.percent += percentToFraction(row.percent);
      acc.flat += Number(row.flat) || 0;
      acc.rounding = row.rounding || 'up';
    }
  },
  // A flat reduction is priced as DR is. A percent is read on Table 46's own scale: Resistance is the half damage it takes
  // (50%), Immunity all of it (100%), so a percent lies between the two levels of the damage type's rarity.
  appraise(row, ctx) {
    const parts = [];
    const flat = Number(row.flat) || 0;
    if (flat) parts.push({ bonusLevel: flat, category: 'passive' });
    const fraction = Math.min(1, Math.max(0, percentToFraction(row.percent)));
    if (fraction > 0) {
      const rarity = rarityOf(row, ctx);
      const resist = resistanceBonus(rarity);
      const immune = immunityBonus(rarity);
      if (resist !== null && immune !== null) {
        const level = fraction <= REDUCTION_RESISTANCE_FRACTION
          ? resist * (fraction / REDUCTION_RESISTANCE_FRACTION)
          : resist + (immune - resist) * ((fraction - REDUCTION_RESISTANCE_FRACTION) / (1 - REDUCTION_RESISTANCE_FRACTION));
        parts.push({ bonusLevel: level, category: 'other' });
      }
    }
    return parts.length ? parts : null;
  },
  summarize(row) {
    // "-10% Fire", "-2 Fire" (flat only), "-10% and -2 Fire"; a row that reduces nothing reads "-0%"
    const percent = Number(row.percent) || 0;
    const flat = Number(row.flat) || 0;
    const amounts = [];
    if (percent) amounts.push(`-${percent}%`);
    if (flat) amounts.push(`-${flat}`);
    return `${amounts.join(' and ') || '-0%'}${typeSuffix(row) || ' All'}`;
  }
});

registerCoreKind('defenseModifiers', {
  id: 'dr',
  label: 'COG.Rows.Kind.Defense.dr.Label',
  hint: 'COG.Rows.Kind.Defense.dr.Hint',
  fields: ['value'],
  scaled: { value: 'whole' },
  static: 'unconditional',
  apply: {
    defense(acc, row) { acc.dr += Number(row.value) || 0; },
    derived: addDerivedValue('dr')
  },
  appraise(row) { return appraisal(Number(row.value) || 0, 'passive'); },
  summarize(row) { return `${signed(Number(row.value) || 0)} DR`; }
});

registerCoreKind('defenseModifiers', {
  id: 'evade',
  label: 'COG.Rows.Kind.Defense.evade.Label',
  hint: 'COG.Rows.Kind.Defense.evade.Hint',
  fields: ['value'],
  static: 'derived',
  apply: { derived: addDerivedValue('evade') },
  appraise(row, ctx) { return appraisal((Number(row.value) || 0) * ctx.prices.evadeBonus, 'active'); },
  summarize(row) { return `${signed(Number(row.value) || 0)} Evade`; }
});

registerCoreKind('defenseModifiers', {
  id: 'vulnerability',
  label: 'COG.Rows.Kind.Defense.vulnerability.Label',
  hint: 'COG.Rows.Kind.Defense.vulnerability.Hint',
  fields: ['damageType', 'multiplier'],
  static: 'never',
  // Two Weaknesses to one type do not stack: the larger multiplier counts.
  apply: { defense(acc, row) { acc.vulnerableBy = Math.max(acc.vulnerableBy ?? 1, vulnerabilityFactor(row)); } },
  // The mirror of Resistance, once for each doubling: a weakness lowers the item's worth.
  appraise(row, ctx) {
    const level = resistanceBonus(rarityOf(row, ctx));
    return level === null ? null : { bonusLevel: -level * Math.log2(vulnerabilityFactor(row)), category: 'other' };
  },
  summarize(row) {
    const factor = vulnerabilityFactor(row);
    return `${factor === VULNERABILITY_MULTIPLIER ? 'Double' : `×${factor}`} damage${typeSuffix(row)}`;
  }
});

registerCoreKind('defenseModifiers', {
  id: 'suppress_dr',
  label: 'COG.Rows.Kind.Defense.suppress_dr.Label',
  hint: 'COG.Rows.Kind.Defense.suppress_dr.Hint',
  fields: ['damageType'],
  // The mirror of Anti-Piercing (Table 46).
  appraise() { return pricedAs(-ANTI_PIERCING_LEVEL, 'other'); },
  static: 'never',
  apply: { defense(acc) { acc.suppressDr = true; } },
  summarize(row) { return `No DR${typeSuffix(row)}`; }
});

/** The tags a row's condition names positively (a string, a tag array, or the `all` and `any` lists of a query). */
function conditionTags(condition) {
  if (!condition) return [];
  const list = typeof condition === 'string' ? [condition]
    : Array.isArray(condition) ? condition
      : typeof condition === 'object' ? [...(condition.all ?? []), ...(condition.any ?? [])] : [];
  return list.filter(t => typeof t === 'string' && t.trim()).map(t => t.trim());
}

/** The tags of a condition that describe the effect or its source: every positive tag but the wearer's (`self.*`, e.g. a set tier). */
const effectTags = (condition) => conditionTags(condition).filter((t) => splitRoleTag(t)?.role !== 'self');

/** Whether an immunity row's condition names something but no effect (only the wearer's tags): it stops every effect while it holds. */
export const immunityStopsEveryEffect = (condition) => conditionTags(condition).length > 0 && effectTags(condition).length === 0;

// Immunity to an effect rather than a damage type (a Debuff, a contested Skill or Spell). The row's `condition` is judged
// against the defense context: its plain tags are the incoming effect, `self.*` tags (a gear set tier) are the wearer's,
// `attacker.*` tags are the source when known. An empty condition is immune to nothing, never to everything; one that names
// only the wearer is immune to every effect while it holds.
registerCoreKind('defenseModifiers', {
  id: 'effectImmunity',
  label: 'COG.Rows.Kind.Defense.effectImmunity.Label',
  hint: 'COG.Rows.Kind.Defense.effectImmunity.Hint',
  fields: [],
  static: 'never',
  apply: {
    // acc: Array<{ label }>; ctx.label is the row's label
    effect(acc, row, ctx) {
      if (conditionTags(row.condition).length === 0) return false;
      acc.push({ label: ctx.label });
    }
  },
  appraise(row, ctx) { return conditionTags(row.condition).length ? { bonusLevel: ctx.prices.effectImmunity, category: 'other' } : null; },
  summarize(row) {
    if (!conditionTags(row.condition).length) return 'Immune to nothing (no condition)';
    const tags = effectTags(row.condition);
    return tags.length ? `Immune to effects: ${tags.map((tag) => getTagDefinition(tag)?.label || tag).join(', ')}` : 'Immune to every effect';
  }
});

/** How bad each Area Evade outcome is for the defender; the worse one wins when rows disagree. */
const EVADE_OUTCOME_SEVERITY = Object.freeze({ full: 0, half: 1, none: 2 });

registerCoreKind('defenseModifiers', {
  id: 'evadeOutcome',
  label: 'COG.Rows.Kind.Defense.evadeOutcome.Label',
  hint: 'COG.Rows.Kind.Defense.evadeOutcome.Hint',
  fields: ['option'],
  // Taking no damage from an area on a good Evade is a major benefit (core p. 160: a defensive ability); the other outcomes are the rule or worse.
  appraise(row, ctx) { return pricedAs(row.option === 'full' ? tierLevel('major', ctx.prices) : 0, 'other'); },
  option: { label: 'COG.Rows.Kind.Defense.evadeOutcome.OptionLabel', choices: ['full', 'half', 'none'], default: 'half', labels: { full: 'COG.Rows.Kind.Defense.evadeOutcome.Option.full', half: 'COG.Rows.Kind.Defense.evadeOutcome.Option.half', none: 'COG.Rows.Kind.Defense.evadeOutcome.Option.none' } },
  static: 'never',
  apply: {
    // acc: { areaOutcome: 'full'|'half'|'none'|null, sources: string[] }; the worse outcome for the defender wins
    evade(acc, row, ctx) {
      const option = (typeof row.option === 'string' ? row.option.trim() : '') || 'half';
      if (acc.areaOutcome === null || EVADE_OUTCOME_SEVERITY[option] > EVADE_OUTCOME_SEVERITY[acc.areaOutcome]) acc.areaOutcome = option;
      acc.sources.push(ctx.label);
    }
  },
  summarize(row) { return `Area Evade: ${(typeof row.option === 'string' && row.option.trim()) || 'half'}`; }
});

// Attackers of the bearer roll with Advantage or Disadvantage (a Held or prone target). Read when someone attacks the
// bearer: one more reason in the attacker's net (a crawler's roll, or a mob's Difficulty shift). The condition sees the
// attack's tags and `attacker.*`.
registerCoreKind('defenseModifiers', {
  id: 'attackerAdvantage',
  label: 'COG.Rows.Kind.Defense.attackerAdvantage.Label',
  hint: 'COG.Rows.Kind.Defense.attackerAdvantage.Hint',
  fields: ['option'],
  // Attackers rolling at Disadvantage is the epic Advantage on Evade Checks (core p. 160); at Advantage it is a drawback.
  appraise(row, ctx) { return pricedAs(row.option === 'disadvantage' ? tierLevel('epic', ctx.prices) : -ctx.prices.advantage, 'other'); },
  option: {
    label: 'COG.Rows.Kind.Defense.attackerAdvantage.OptionLabel',
    choices: ['advantage', 'disadvantage'],
    default: 'advantage',
    labels: { advantage: 'COG.Rows.Kind.Defense.attackerAdvantage.Option.advantage', disadvantage: 'COG.Rows.Kind.Defense.attackerAdvantage.Option.disadvantage' }
  },
  static: 'never',
  apply: {
    // acc: { advantages: string[], disadvantages: string[] }; ctx.label is the row's label
    incoming(acc, row, ctx) {
      (row.option === 'disadvantage' ? acc.disadvantages : acc.advantages).push(ctx.label);
    }
  },
  summarize(row) { return `Attackers have ${row.option === 'disadvantage' ? 'Disadvantage' : 'Advantage'}`; }
});

/** Slots the attacker loses by default when a `reflect` row names none. */
const DEFAULT_REFLECT_SLOTS = 1;
/** A `reflect` row's `option`: `once` (blank) costs the attacker the row's slots however big the blow; `each` costs them once for every full multiple of the threshold the blow cost. */
const REFLECT_EACH = 'each';

const ONCE_PER_TEXT = Object.freeze({ combat: 'once a combat', floor: 'once a floor' });
/** The row's limit as stored (`''` for none or anything unknown). */
const oncePerOf = (row) => (Object.hasOwn(ONCE_PER_TEXT, row?.oncePer) ? row.oncePer : '');
const limitText = (row) => ONCE_PER_TEXT[oncePerOf(row)] ?? '';
/** What a limit leaves of a retaliation's worth: once a combat is half, once a floor a quarter. */
const LIMIT_SHARE = Object.freeze({ combat: 0.5, floor: 0.25 });
const diceOf = (row) => (typeof row?.dice === 'string' ? row.dice.trim() : '');

// Damage Reflection (an External Buff the player triggers: one hit that costs the holder at least N Health Bar slots
// costs the attacker 1 slot). The engine only reports which rows a hit satisfies; the player decides on the offer card.
// The row's condition is judged against the hit's defense context: plain tags are the hit, `self.*` tags (a gear set tier) the
// holder's, `attacker.*` the attacker's. `dice` is a chance die (the reflection happens on a 1); `oncePer` a limit the click asks a Rule Break to pass.
registerCoreKind('defenseModifiers', {
  id: 'reflect',
  label: 'COG.Rows.Kind.Defense.reflect.Label',
  hint: 'COG.Rows.Kind.Defense.reflect.Hint',
  fields: ['value', 'flat', 'option', 'dice', 'oncePer'],
  option: {
    label: 'COG.Rows.Kind.Defense.reflect.OptionLabel',
    choices: ['once', REFLECT_EACH],
    default: 'once',
    labels: { once: 'COG.Rows.Kind.Defense.reflect.Option.once', [REFLECT_EACH]: 'COG.Rows.Kind.Defense.reflect.Option.each' }
  },
  static: 'never',
  apply: {
    // acc: Array<{ label, key, minSlots, slots, each?, chance, oncePer }>; ctx.label is the row's label, ctx.key its row key
    reflect(acc, row, ctx) {
      acc.push({
        label: ctx.label,
        key: ctx.key,
        minSlots: Math.max(1, Math.floor(Number(row.value) || 1)),
        slots: Math.max(1, Math.floor(Number(row.flat) || DEFAULT_REFLECT_SLOTS)),
        ...(row.option === REFLECT_EACH ? { each: true } : {}),
        chance: diceOf(row),
        oncePer: oncePerOf(row)
      });
    }
  },
  // Each slot the attacker loses is one more reflection, a chance die of 1 in X is a share of 1 / X, a limit takes the retaliation's share.
  // A chance written as anything but one die is unpriced (null).
  appraise(row) {
    const level = reflectBonus(Math.max(1, Math.floor(Number(row.value) || 1)));
    const slots = Math.max(1, Math.floor(Number(row.flat) || DEFAULT_REFLECT_SLOTS));
    const chance = diceOf(row);
    const faces = chance ? Number(/^1d(\d+)$/i.exec(chance)?.[1]) : 1;
    if (!(faces >= 1)) return null;
    return pricedAs(level * slots * (LIMIT_SHARE[oncePerOf(row)] ?? 1) / faces, 'other');
  },
  summarize(row) {
    const min = Math.max(1, Math.floor(Number(row.value) || 1));
    const slots = Math.max(1, Math.floor(Number(row.flat) || DEFAULT_REFLECT_SLOTS));
    const chance = diceOf(row);
    const when = row.option === REFLECT_EACH ? `for every ${min} lost` : `when losing ${min}+`;
    return [`Reflect ${slots} slot${slots === 1 ? '' : 's'} ${when}`, chance && `on a 1 of ${chance}`, limitText(row)].filter(Boolean).join(', ');
  }
});

/** The dice and the flat value of a `retaliate` row as one formula (`1d4 + 3`); `''` when it has neither. */
function retaliationFormula(row) {
  const flat = Math.trunc(Number(row?.value) || 0);
  return [diceOf(row), flat > 0 ? String(flat) : ''].filter(Boolean).join(' + ');
}

// Damage back on touch: every landed hit that matches the row's condition offers the holder's player a hit on the attacker
// (the card rolls the row's dice plus its value). No threshold; nothing is written until the player accepts the offer.
registerCoreKind('defenseModifiers', {
  id: 'retaliate',
  label: 'COG.Rows.Kind.Defense.retaliate.Label',
  hint: 'COG.Rows.Kind.Defense.retaliate.Hint',
  fields: ['value', 'dice', 'damageType', 'oncePer'],
  // Damage back on every hit that matches: its dice and value as damage, taken at the share of a hit; a limit makes it rarer.
  appraise(row, ctx) {
    const level = diceBonusLevel(diceOf(row)) + Math.max(0, Math.trunc(Number(row.value) || 0));
    return pricedAs(level * momentShare('hit', ctx.prices) * (LIMIT_SHARE[oncePerOf(row)] ?? 1), 'other');
  },
  scaled: { value: 'whole' },
  static: 'never',
  apply: {
    // acc: Array<{ label, key, formula, damageType, oncePer }>; the row's `value` is already scaled by its scaleBy
    retaliate(acc, row, ctx) {
      acc.push({ label: ctx.label, key: ctx.key, formula: retaliationFormula(row), damageType: typeof row.damageType === 'string' ? row.damageType : '', oncePer: oncePerOf(row) });
    }
  },
  summarize(row) {
    return [`Retaliate ${retaliationFormula(row) || '0'}${typeSuffix(row)}`, limitText(row)].filter(Boolean).join(', ');
  }
});

/** "Double Con Mod to Health Bars" (p. 165): each slot holds twice its HP. */
const HEALTH_BAR_SCALE_DEFAULT = 2;
const healthBarFactor = (row) => Math.max(1, Number(row?.value) || HEALTH_BAR_SCALE_DEFAULT);

registerCoreKind('defenseModifiers', {
  id: 'healthBarScale',
  label: 'COG.Rows.Kind.Defense.healthBarScale.Label',
  hint: 'COG.Rows.Kind.Defense.healthBarScale.Hint',
  fields: ['value'],
  // Halving the damage a slot takes is an epic benefit for each doubling (core p. 160).
  appraise(row, ctx) { return pricedAs((healthBarFactor(row) - 1) * tierLevel('epic', ctx.prices), 'other'); },
  static: 'never',
  apply: {
    // acc.hbFactor (initial 1) keeps the highest factor, acc.hbSource its row label
    defense(acc, row, ctx) {
      const factor = healthBarFactor(row);
      if (factor > (acc.hbFactor ?? 1)) { acc.hbFactor = factor; acc.hbSource = ctx.label; }
    }
  },
  summarize(row) { return `Health Bars ×${healthBarFactor(row)}`; }
});

/** What a `drScale` row multiplies the DR by when it names no factor ("doubled"). */
const DR_SCALE_DEFAULT = 2;
const drScaleFactor = (row) => Math.max(1, Number(row?.value) || DR_SCALE_DEFAULT);

// "The crawler's DR is doubled" (Iron Skin Potion): the DR in force is multiplied once by the product of the factors in
// force (two doublers make x4; Question 4322 b). An unconditioned row folds into `attributes.dr.scale` in derivation; a
// conditioned one is decided per hit (`acc.drFactor`). DR bought for one hit and the interrupt's DR are not multiplied.
registerCoreKind('defenseModifiers', {
  id: 'drScale',
  label: 'COG.Rows.Kind.Defense.drScale.Label',
  hint: 'COG.Rows.Kind.Defense.drScale.Hint',
  fields: ['value'],
  static: 'unconditional',
  apply: {
    defense(acc, row, ctx) {
      acc.drFactor = (acc.drFactor ?? 1) * drScaleFactor(row);
      (acc.drFactorSources ??= []).push(ctx.label);
    },
    derived(out, row, ctx) {
      out.drFactor *= drScaleFactor(row);
      (out.drFactorSources ??= []).push(ctx.source?.name ?? '');
    }
  },
  // The DR it adds is unknown at authoring, so each doubling is priced as a major benefit (core pp. 159-160), one tier under the Health Bar doubling.
  appraise(row, ctx) { return pricedAs((drScaleFactor(row) - 1) * tierLevel('major', ctx.prices), 'passive'); },
  summarize(row) { return `DR ×${drScaleFactor(row)}`; }
});

/** The least fall, in feet, a `safeFall` row covers when it names none (Question 4321 a). */
const SAFE_FALL_DEFAULT_FEET = 10;
const safeFallFeet = (row) => (Number(row?.value) > 0 ? Math.floor(Number(row.value)) : SAFE_FALL_DEFAULT_FEET);

// "No falling damage from a fall of N feet or more, and you land on your feet" (Safe Fall): an External Buff the player
// chooses on the fall card. The engine only reports which rows cover a fall (`collectSafeFalls`); the card offers the button.
registerCoreKind('defenseModifiers', {
  id: 'safeFall',
  label: 'COG.Rows.Kind.Defense.safeFall.Label',
  hint: 'COG.Rows.Kind.Defense.safeFall.Hint',
  fields: ['value'],
  static: 'never',
  apply: {
    // acc: Array<{ label, minFeet, sourceId }>; ctx.source is the item that carries the row
    fall(acc, row, ctx) {
      acc.push({ label: ctx.label, minFeet: safeFallFeet(row), sourceId: ctx.source?.id ?? '' });
    }
  },
  // A falling immunity is narrow: a minor benefit (core pp. 159-160).
  appraise(_row, ctx) { return pricedAs(tierLevel('minor', ctx.prices), 'other'); },
  summarize(row) { return `Safe Fall from ${safeFallFeet(row)} ft`; }
});

// "Plus Move / 10 to each Health Bar slot": for the hit being judged each slot holds `value` more HP (maximum Health is not
// raised). acc.hbAdd sums the scaled values, acc.hbAddSources names the rows.
registerCoreKind('defenseModifiers', {
  id: 'healthBarAdd',
  label: 'COG.Rows.Kind.Defense.healthBarAdd.Label',
  hint: 'COG.Rows.Kind.Defense.healthBarAdd.Hint',
  fields: ['value'],
  scaled: { value: 'whole' },
  static: 'never',
  apply: {
    defense(acc, row, ctx) {
      const add = Math.max(0, Number(row.value) || 0);
      if (!add) return;
      acc.hbAdd = (acc.hbAdd ?? 0) + add;
      (acc.hbAddSources ??= []).push(ctx.label);
    }
  },
  appraise(row, ctx) { return appraisal((Number(row.value) || 0) * ctx.prices.tempHp, 'other'); },
  summarize(row) { return `Health Bar slots ${signed(Number(row.value) || 0)} HP`; }
});

/** The book's Health Bar slots in a full crawler's health (core p. 93): maximum Health is this many slots of Con Mod HP. */
export const BASE_HEALTH_BAR_SLOTS = 10;

// "One more (or fewer) Health Bar slot": `value` slots added to the ten, negative allowed, never below one slot
// (12.43e, Question 4454 a).
registerCoreKind('defenseModifiers', {
  id: 'healthBarCount',
  label: 'COG.Rows.Kind.Defense.healthBarCount.Label',
  hint: 'COG.Rows.Kind.Defense.healthBarCount.Hint',
  fields: ['value'],
  static: 'derived',
  apply: { derived: addDerivedValue('slotCount') },
  // A slot is priced as a temporary Health Bar slot is (`tempBars.slotsFormula`): one `tempHp` price per slot; a lost slot lowers the worth.
  appraise(row, ctx) { return appraisal((Number(row.value) || 0) * ctx.prices.tempHp, 'other'); },
  summarize(row) { return `${signed(Number(row.value) || 0)} Health Bar slot${Math.abs(Number(row.value) || 0) === 1 ? '' : 's'}`; }
});

// "The 100% slot holds `value` more HP": raises maximum Health by `value`, and the first `value` HP of damage at full
// are part of the top slot (`slotsRemoved`, `utils/damage/slot-math.mjs`).
registerCoreKind('defenseModifiers', {
  id: 'topSlotAdd',
  label: 'COG.Rows.Kind.Defense.topSlotAdd.Label',
  hint: 'COG.Rows.Kind.Defense.topSlotAdd.Hint',
  fields: ['value'],
  static: 'derived',
  apply: { derived: addDerivedValue('topSlotAdd') },
  appraise(row, ctx) { return appraisal((Number(row.value) || 0) * ctx.prices.tempHp, 'other'); },
  summarize(row) { return `Top Health Bar slot ${signed(Number(row.value) || 0)} HP`; }
});

// Damage Reduction bought with a resource: when the holder is hit, their player is asked how many points to spend, and each
// buys the row's (scaled) value in DR for that one application. The kind only describes the offer; the dialog and the spend
// are in `chat/actions/apply-damage.mjs`. The option names the resource.
registerCoreKind('defenseModifiers', {
  id: 'paidDr',
  label: 'COG.Rows.Kind.Defense.paidDr.Label',
  hint: 'COG.Rows.Kind.Defense.paidDr.Hint',
  fields: ['value', 'option'],
  // DR bought with AI Favor holds only when the holder pays for it, so it keeps the conditioned share.
  appraise(row, ctx) { return pricedAs(Math.max(0, Math.floor(Number(row.value) || 0)) * ctx.prices.conditionShare, 'passive'); },
  scaled: { value: 'whole' },
  option: {
    label: 'COG.Rows.Kind.Defense.paidDr.OptionLabel',
    choices: ['aiFavor'],
    default: 'aiFavor',
    labels: { aiFavor: 'COG.Rows.Kind.Defense.paidDr.Option.aiFavor' }
  },
  static: 'never',
  apply: {
    // acc: Array<{ label, resource, dr }>; `value` is already worked out by the row's scaleBy
    paid(acc, row, ctx) {
      const dr = Math.max(0, Math.floor(Number(row.value) || 0));
      if (dr <= 0) return false;
      acc.push({ label: ctx.label, resource: (typeof row.option === 'string' && row.option.trim()) || 'aiFavor', dr });
    }
  },
  summarize(row) { return `Spend AI Favor for ${signed(Math.max(0, Math.floor(Number(row.value) || 0)))} DR each`; }
});

// Magic damage taken only down to the attacking spell's Rank 1 base (a Rank 1 base is its die and Stat Mod, no Upgrades). The
// row's `condition` is judged against the hit's defence context, so a row that names `kind.spell` cuts spell damage only.
registerCoreKind('defenseModifiers', {
  id: 'spellBaseCap',
  label: 'COG.Rows.Kind.Defense.spellBaseCap.Label',
  hint: 'COG.Rows.Kind.Defense.spellBaseCap.Hint',
  fields: [],
  // Cutting a spell's damage to its Rank 1 base is an extreme benefit (core p. 160).
  appraise(row, ctx) { return pricedAs(tierLevel('extreme', ctx.prices), 'other'); },
  static: 'never',
  apply: {
    // acc: Array<{ label }>; ctx.label is the row's label
    cap(acc, row, ctx) { acc.push({ label: ctx.label }); }
  },
  summarize(row) {
    const tags = conditionTags(row.condition);
    return tags.length ? `Damage cut to the attacker's Rank 1 base: ${tags.join(', ')}` : "Damage cut to the attacker's Rank 1 base";
  }
});

// "+F damage against you" (p. 494): the hit's damage rises by `value` once, not once per damage type. The damage step adds
// `acc.extra` to the first damage type the holder is not immune to, before DR and Vulnerability, so Vulnerability doubles it.
registerCoreKind('defenseModifiers', {
  id: 'damageTaken',
  label: 'COG.Rows.Kind.Defense.damageTaken.Label',
  hint: 'COG.Rows.Kind.Defense.damageTaken.Hint',
  fields: ['value', 'damageType'],
  // "+F damage against you" is a drawback worth its value (core p. 224's "+1 damage").
  appraise(row) { return pricedAs(-Math.max(0, Math.floor(Number(row.value) || 0)), 'other'); },
  scaled: { value: 'whole' },
  static: 'never',
  apply: {
    // acc.extra sums the scaled values (never below 0: the kind cannot cut damage); acc.extraSources names the rows
    defense(acc, row, ctx) {
      const add = Math.max(0, Math.floor(Number(row.value) || 0));
      if (!add) return;
      acc.extra = (acc.extra ?? 0) + add;
      (acc.extraSources ??= []).push(ctx.label);
    }
  },
  summarize(row) { return `${signed(Math.max(0, Math.floor(Number(row.value) || 0)))} damage taken${typeSuffix(row)}`; }
});
