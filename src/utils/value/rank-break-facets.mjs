/**
 * The value facet of a gear item's rank breaks: each break (a tier an owner of high enough Rank reaches) is priced field by
 * field with the item's own rules and scaled by `rankGatedShare`, since it only counts once the Rank is reached (core p.
 * 224). A field that only changes how the item is used (notes, range, duration, a contest, tags, an interrupt, light) is 0
 * by rule. Registered at import.
 */
import { registerValueFacet } from './value-facets.mjs';
import { effect, list, text } from './core-facets.mjs';
import { debuffWorth, momentShare } from './condition-worth.mjs';
import { areaWorth, isDamageOutcome } from './shape-facets.mjs';
import { weaponDiceLevel } from './weapon-facets.mjs';
import { parseHealFormula, healFormulaRange } from '../damage/heal-formula.mjs';
import { FEET_PER_SPACE } from '../area/area-geometry.mjs';
import { rankBreakHasEffect } from '../skill/rank-breaks.mjs';
import { diceBonusLevel, tierLevel, ARMOR_PIERCING_LEVEL, RANK_DAMAGE_DIE_LEVEL } from '../../data/rules/value-rules.mjs';
import { DEFAULT_CRIT_MULTIPLIER } from '../../documents/actor/actor-constants.mjs';

const DIE = /(\d+)\s*d\s*(\d+)/i;
/** Slots a heal to `full` is worth: the ten Health Bars every actor sheet shows (the human's ruling, Question 3190 b). */
const FULL_HEAL_SLOTS = 10;
const unpriced = (source, label) => ({ source, label, unpriced: true });

/** The level of one die of the weapon's base dice (a d8 is 8 / 6); a d6 when it names none. */
function baseDieLevel(sys, ctx) {
  const faces = DIE.exec(text(sys?.baseDamage?.dice))?.[2];
  return faces ? diceBonusLevel(`1d${faces}`) : ctx.prices.baselineDiceLevel;
}

/** The levels a break's area bonuses add: the item's area grown by them, less the area as it is. */
function areaGain(data, tier) {
  const bonus = tier.area ?? {};
  const sys = data.system ?? {};
  const area = sys.area && typeof sys.area === 'object' ? sys.area : {};
  const grown = {
    ...area,
    hasArea: true,
    radius: (Number(area.radius) || 0) + (Number(bonus.radiusBonus) || 0),
    lineLength: (Number(area.lineLength) || 0) + (Number(bonus.lineLengthBonus) || 0),
    lineWidth: Number(bonus.lineWidthBonus) > 0 ? (Number(area.lineWidth ?? FEET_PER_SPACE) || 0) + Number(bonus.lineWidthBonus) : area.lineWidth,
    splash: (Number(area.splash) || 0) + (Number(bonus.splashBonus) || 0)
  };
  if (grown.lineWidth === undefined) delete grown.lineWidth;
  const before = area.hasArea === true || Number(area.radius) > 0 ? (areaWorth(data)?.level ?? 0) : 0;
  const after = areaWorth({ ...data, system: { ...sys, area: grown } })?.level ?? 0;
  return Math.max(0, after - before);
}

/** The entries of one rank break, each at its full price (the caller scales them). */
function tierEntries(data, key, tier, ctx) {
  const sys = data.system ?? {};
  const source = `rankBreaks.${key}`;
  const out = [];
  const add = (field, label, level, category = 'other') => { if (Number.isFinite(level) && level !== 0) out.push(effect(`${source}.${field}`, label, level, category)); };
  const dice = weaponDiceLevel(sys, ctx);

  const crit = Math.floor(Number(tier.critMultiplier));
  if (crit > DEFAULT_CRIT_MULTIPLIER) add('critMultiplier', `Critical Hit x${crit}`, (crit - DEFAULT_CRIT_MULTIPLIER) * dice * ctx.prices.momentCrit);
  if (text(tier.damageDice)) add('damageDice', `+${text(tier.damageDice).replace(/^\+/, '')} damage`, diceBonusLevel(text(tier.damageDice).replace(/^\+/, '')));
  if (Number(tier.rankDamageDice) > 0) add('rankDamageDice', 'Rank damage die', Number(tier.rankDamageDice) * RANK_DAMAGE_DIE_LEVEL);
  const countMod = Math.trunc(Number(text(tier.baseDiceCountMod).replace(/^\+/, '')));
  if (Number.isFinite(countMod) && countMod !== 0) add('baseDiceCountMod', `${countMod > 0 ? '+' : ''}${countMod} base dice`, countMod * baseDieLevel(sys, ctx));
  if (Number(tier.baseDiceMultiplier) > 1) add('baseDiceMultiplier', `Base dice x${tier.baseDiceMultiplier}`, (Number(tier.baseDiceMultiplier) - 1) * dice);
  if (Number(tier.damageMultiplier) > 1) add('damageMultiplier', `Damage x${tier.damageMultiplier}`, (Number(tier.damageMultiplier) - 1) * tierLevel('epic', ctx.prices));
  if (tier.isArmorPiercing === true) add('isArmorPiercing', 'Armor-Piercing', ARMOR_PIERCING_LEVEL);
  if (Number(tier.toHitBonus)) add('toHitBonus', 'To-hit', tier.toHitBonus * ctx.prices.rollBonus, 'active');
  if (Number(tier.checkBonus)) add('checkBonus', 'Check bonus', tier.checkBonus * ctx.prices.rollBonus, 'active');
  if (text(tier.healing?.barsFormula)) {
    // A replacement heal formula is worth the rise in its average slots over the item's own at this Rank (a Stat is 0 here:
    // no owner). `full` counts as FULL_HEAL_SLOTS.
    const next = parseHealFormula(text(tier.healing.barsFormula));
    const own = sys.healing?.hasHealing || sys.healing?.isHoT ? healFormulaRange(parseHealFormula(text(sys.healing.barsFormula) || '1'), { rank: Number(tier.rank) }) : null;
    const grown = healFormulaRange(next, { rank: Number(tier.rank) });
    if (next.full) add('healing.barsFormula', 'Heals to full', Math.max(0, FULL_HEAL_SLOTS - (own?.mean ?? 0)) * ctx.prices.healAdd);
    else if (grown) add('healing.barsFormula', `Heal becomes ${text(tier.healing.barsFormula)}`, (grown.mean - (own?.mean ?? 0)) * ctx.prices.healAdd);
  }
  if (Number(tier.healing?.barsBonus)) add('healing.barsBonus', 'Healing bars', tier.healing.barsBonus * ctx.prices.healAdd);
  if (text(tier.healing?.cleanseDebuff)) add('healing.cleanseDebuff', `Cleanses ${text(tier.healing.cleanseDebuff)}`, ctx.prices.effectImmunity);
  if (Number(tier.tempBars?.barsGranted)) add('tempBars.barsGranted', 'Temporary Health Bars', tier.tempBars.barsGranted * ctx.prices.tempHp);
  if (Number(tier.onHit?.healBonus) > 0) add('onHit.healBonus', 'Life drain slots', tier.onHit.healBonus * tierLevel('moderate', ctx.prices) / Math.max(1, Math.floor(Number(sys.onHit?.lifesteal?.minSlotsLost)) || 1));
  const outcomes = list(sys.outcomes);
  const explosive = outcomes.some(isDamageOutcome);
  const gain = areaGain(data, tier);
  if (gain > 0) add('area', 'Larger area', explosive ? gain : gain * ctx.prices.lastingAreaShare);
  if (text(tier.debuff)) {
    const crit = tier.debuffOn === 'crit';
    const worth = debuffWorth(text(tier.debuff), ctx);
    if (!worth) out.push(unpriced(`${source}.debuff`, text(tier.debuff)));
    else add('debuff', `${worth.label} ${crit ? 'on a Critical Hit' : 'on a hit'}`, worth.level * momentShare(crit ? 'crit' : 'hit', ctx.prices));
  }
  return out;
}

registerValueFacet({
  id: 'rankBreaks',
  order: 49,
  appraise(data, ctx) {
    if (data?.type !== 'gear') return null;
    const breaks = data.system?.rankBreaks;
    if (!breaks || typeof breaks !== 'object') return null;
    const out = [];
    for (const [key, tier] of Object.entries(breaks)) {
      if (!tier || typeof tier !== 'object' || !(Number(tier.rank) >= 1) || !rankBreakHasEffect(tier)) continue;
      for (const entry of tierEntries(data, key, tier, ctx)) {
        out.push(entry.unpriced ? entry : { ...entry, label: `${entry.label} at Rank ${tier.rank}`, bonusLevel: entry.bonusLevel * ctx.prices.rankGatedShare });
      }
    }
    return out;
  }
});
