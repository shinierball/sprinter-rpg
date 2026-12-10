/**
 * The value facets of what a gear item carries beyond its weapon body: the aura it emits (its effects and the area they
 * reach), what an interrupt, healing, temporary Health Bars, senses and light add, and what its On Hit lifesteal and dispel
 * are worth. Every number is a bonus level of the crafting tables (core pp. 224-228), a class-builder menu tier (core pp.
 * 159-160, read through `tierLevel`) or a proposed price; a part that lasts is a lasting entry. Registered at import.
 */
import { registerValueFacet } from './value-facets.mjs';
import { effect, list, text } from './core-facets.mjs';
import { debuffWorth, buffParts, momentShare } from './condition-worth.mjs';
import { areaFootprint, FEET_PER_SPACE } from '../area/area-geometry.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../tag/tag-behaviour.mjs';
import { diceBonusLevel, areaLevel, tierLevel, resistanceBonus, immunityBonus, HOT_LEVEL_PER_10_ROUNDS, HOT_ROUNDS_UNIT } from '../../data/rules/value-rules.mjs';

const unpriced = (source, label) => ({ source, label, unpriced: true });
const whole = (value) => Math.max(0, Math.floor(Number(value)) || 0);

// --- the aura -----------------------------------------------------------------------------------------------------------

/** The spaces an aura of this radius takes in: a burst, a radius of 0 or less reading as the 5 ft the engine uses. */
function auraLevel(radius) {
  const distance = Number(radius) > 0 ? Number(radius) : FEET_PER_SPACE;
  return areaLevel(areaFootprint({ size: 'radius', regionKind: 'burst', distance }));
}

/** The entries of an aura's effects (everything but its reach): each lasting, none for a filter. */
function auraEffectEntries(aura, ctx) {
  const out = [];
  const hit = momentShare('hit', ctx.prices);
  if (aura.hasPeriodicDamage === true && text(aura.periodicDamageFormula)) {
    const level = diceBonusLevel(aura.periodicDamageFormula) * hit;
    out.push(level > 0 ? effect('aura.periodicDamage', `${text(aura.periodicDamageFormula)} a round`, level, 'other') : unpriced('aura.periodicDamage', text(aura.periodicDamageFormula)));
  }
  for (const key of ['inflictedDebuffs', 'pulseConditions']) {
    list(aura[key]).map(text).filter(Boolean).forEach((ref, i) => {
      const worth = debuffWorth(ref, ctx);
      out.push(worth ? effect(`aura.${key}[${i}]`, `${worth.label} each round`, worth.level * hit, 'other') : unpriced(`aura.${key}[${i}]`, ref));
    });
  }
  const bars = Number(aura.healingBars) || 0;
  if (aura.isHoT === true) {
    if (whole(aura.hotRounds)) out.push(effect('aura.hotRounds', 'Healing over time', (HOT_LEVEL_PER_10_ROUNDS * whole(aura.hotRounds)) / HOT_ROUNDS_UNIT, 'other'));
  } else if (bars > 0) {
    out.push(effect('aura.healingBars', 'Healing each round', bars * ctx.prices.regenPerBar, 'other'));
  }
  list(aura.cleanseDebuffs).map(text).filter(Boolean).forEach((ref, i) => out.push(effect(`aura.cleanseDebuffs[${i}]`, `Cleanses ${ref}`, ctx.prices.effectImmunity, 'other')));
  for (const [key, pricer] of [['grantedResistances', resistanceBonus], ['grantedImmunities', immunityBonus]]) {
    list(aura[key]).map(text).filter(Boolean).forEach((type, i) => {
      const level = pricer(ctx.damageTypeRarity(type));
      out.push(level === null ? unpriced(`aura.${key}[${i}]`, type) : effect(`aura.${key}[${i}]`, `${key === 'grantedResistances' ? 'Resistance' : 'Immunity'} to ${type}`, level, 'other'));
    });
  }
  if (Number(aura.evadeBonus)) out.push(effect('aura.evadeBonus', 'Evade', aura.evadeBonus * ctx.prices.evadeBonus, 'active'));
  if (Number(aura.attackBonus)) out.push(effect('aura.attackBonus', 'Attack rolls', aura.attackBonus * ctx.prices.rollBonus, 'active'));
  if (Number(aura.damageBonus)) out.push(effect('aura.damageBonus', 'Damage', Number(aura.damageBonus), 'other'));
  list(aura.grantedBuffs).map(text).filter(Boolean).forEach((ref, i) => {
    const buff = buffParts(ref, ctx);
    if (!buff) out.push(unpriced(`aura.grantedBuffs[${i}]`, ref));
    else {
      buff.parts.forEach(({ label, bonusLevel, category }) => out.push(effect(`aura.grantedBuffs[${i}]`, `${buff.label}: ${label}`, bonusLevel, category)));
      buff.unpriced.forEach(({ label }) => out.push(unpriced(`aura.grantedBuffs[${i}]`, `${buff.label}: ${label}`)));
    }
  });
  return out;
}

registerValueFacet({
  id: 'aura',
  order: 48,
  appraise(data, ctx) {
    if (data?.type !== 'gear') return null;
    const aura = data.system?.aura;
    if (!aura || typeof aura !== 'object' || aura.hasAura !== true) return null;
    const out = auraEffectEntries(aura, ctx);
    // The reach is priced only when the effects are worth something: an empty aura costs nothing however wide it is.
    const worth = out.reduce((sum, entry) => sum + (entry.unpriced ? 0 : Number(entry.bonusLevel) || 0), 0);
    const level = auraLevel(aura.radius) * ctx.prices.lastingAreaShare;
    if (worth > 0 && level > 0) {
      const feet = Number(aura.radius) > 0 ? Number(aura.radius) : FEET_PER_SPACE;
      out.push(effect('aura.radius', `Aura ${feet} ft`, level, 'other'));
    }
    return out;
  }
});

// --- what an item does for its bearer ------------------------------------------------------------------------------------

registerValueFacet({
  id: 'interrupt',
  order: 50.1,
  appraise(data, ctx) {
    if (data?.type !== 'gear') return null;
    const interrupt = data.system?.interrupt;
    if (!interrupt || typeof interrupt !== 'object') return null;
    const out = [];
    // Both hold only against the attack that triggered the interrupt, so each is a conditioned benefit.
    if (Number(interrupt.drBonus) > 0) out.push(effect('interruptDr', 'DR against the triggering attack', interrupt.drBonus * ctx.prices.conditionShare, 'passive'));
    if (interrupt.ignoreDebuffs === true) out.push(effect('interruptIgnoreDebuffs', 'Ignores the attack\'s debuffs', ctx.prices.effectImmunity * ctx.prices.conditionShare, 'other'));
    return out;
  }
});

registerValueFacet({
  id: 'healing',
  order: 50.2,
  appraise(data, ctx) {
    if (data?.type !== 'gear') return null;
    const healing = data.system?.healing;
    if (!healing || typeof healing !== 'object' || healing.hasHealing !== true) return null;
    const out = [];
    if (Number(healing.barsPerRound) > 0) out.push(effect('healing.barsPerRound', 'Healing each round', healing.barsPerRound * ctx.prices.regenPerBar, 'other'));
    list(healing.cleanseDebuffs).map(text).filter(Boolean).forEach((ref, i) => out.push(effect(`healing.cleanseDebuffs[${i}]`, `Cleanses ${ref}`, ctx.prices.effectImmunity, 'other')));
    return out;
  }
});

registerValueFacet({
  id: 'tempBars',
  order: 50.3,
  appraise(data, ctx) {
    if (data?.type !== 'gear') return null;
    const bars = data.system?.tempBars;
    if (!bars || typeof bars !== 'object' || bars.hasTempBars !== true) return null;
    // A fixed count is the slots; an ability key is that Stat's Mod, a proposed level (the books give no number).
    const formula = text(bars.slotsFormula);
    const slots = formula === '' ? 0 : (Number.isFinite(Number(formula)) ? Number(formula) : ctx.prices.statModLevel);
    return slots > 0 ? [effect('tempBars.slotsFormula', 'Temporary Health Bars', slots * ctx.prices.tempHp, 'other')] : [];
  }
});

registerValueFacet({
  id: 'senses',
  order: 50.4,
  appraise(data, ctx) {
    if (data?.type !== 'gear') return null;
    const senses = data.system?.senses;
    if (!senses || typeof senses !== 'object') return null;
    const out = [];
    const minor = tierLevel('minor', ctx.prices);
    if (Number(senses.darkvision) > 0 || senses.darkvisionUnlimited === true) out.push(effect('senses.darkvision', 'Sees in the dark', minor, 'other'));
    const multiplier = Number(senses.rangeMultiplier);
    if (multiplier > 1) out.push(effect('senses.rangeMultiplier', `Sees ${multiplier} times as far`, Math.min(1, multiplier - 1) * minor, 'other'));
    return out;
  }
});

registerValueFacet({
  id: 'light',
  order: 50.5,
  appraise(data, ctx) {
    if (data?.type !== 'gear') return null;
    const light = data.system?.light;
    if (!light || typeof light !== 'object' || !(Number(light.bright) > 0 || Number(light.dim) > 0)) return null;
    // Radii derive the light tag on their own; a light source that stores the tag is priced by the tag, once.
    if (hasRuleFlag(new Set(list(data.system?.tags)), RULE_FLAGS.emitsLight)) return null;
    return [effect('light', 'Gives light', tierLevel('minor', ctx.prices), 'other')];
  }
});

// --- On Hit lifesteal and dispel ------------------------------------------------------------------------------------------

registerValueFacet({
  id: 'onHitEffects',
  order: 46.5,
  appraise(data, ctx) {
    if (data?.type !== 'gear') return null;
    const onHit = data.system?.onHit;
    if (!onHit || typeof onHit !== 'object') return null;
    const out = [];
    const lifesteal = onHit.lifesteal;
    if (lifesteal && Number(lifesteal.heal) > 0) {
      // Healing slots on damaging or killing with a weapon is a moderate benefit (p. 159); it needs the slots lost to trigger.
      const gated = Number(lifesteal.minRank) > 0 ? ctx.prices.rankGatedShare : 1;
      const slotsLost = Math.max(1, whole(lifesteal.minSlotsLost) || 1);
      out.push(effect('onHit.lifesteal', `Heals ${lifesteal.heal} slot(s) after ${slotsLost} lost`, (lifesteal.heal * tierLevel('moderate', ctx.prices) * gated) / slotsLost, 'other'));
    }
    const dispel = onHit.dispel;
    if (dispel && dispel.enabled === true) {
      const gated = Number(dispel.minRank) > 0 ? ctx.prices.rankGatedShare : 1;
      out.push(effect('onHit.dispel', 'Dispels Buffs on a hit', ctx.prices.debuffMajor * momentShare('hit', ctx.prices) * gated, 'other'));
    }
    return out;
  }
});
