/**
 * Rank-break schema fields and unified cumulative resolver for Sprinter RPG.
 */

import { isRankedItem } from '../document-types.mjs';
import './migrate-rank-breaks-any-rank.mjs';
import { castOptionLabel } from './cast-option-label.mjs';
import { TUTORIAL_UPGRADE_LIMIT, tutorialUpgradesLocked } from './rank-limits.mjs';
import { statSizeField, statSizeFeet, statSizeHolder, statSizeLabel, hasStatSize } from './stat-size.mjs';

/**
 * Formats one rank-break entry of a skill/spell for display in a chat card.
 * Falls back to the legacy upgrade text only when the structured break yields nothing.
 * @param {object} [rb] Structured rank break (`system.rankBreaks.rankN`).
 * @param {string} [legacy] Legacy upgrade text (`system.upgrades.rankN`).
 * @param {{ labelOf?: (ref: string) => string, multiplierText?: (n: number) => string, durationText?: (n: number) => string }} [options]
 *   `labelOf` names a referenced debuff or condition (an id such as `stage-fright` or `condition.poisoned`); without it
 *   the raw reference is shown. `multiplierText` words a total-damage multiplier and `durationText` a duration bonus
 *   (the describer passes its language-file wording and the item's duration unit).
 * @returns {string}
 */
export function formatRankBreak(rb, legacy, { labelOf = (ref) => ref, multiplierText = (n) => `×${n} total damage`, durationText = (n) => `+${n} Duration` } = {}) {
  const parts = [];
  if (rb) {
    if (rb.damageDice) parts.push(`+${rb.damageDice.replace(/^\+/, '')} Dmg`);
    if (rb.rankDamageDice && Number(rb.rankDamageDice) > 0) parts.push(`+${rb.rankDamageDice} Rank ${Number(rb.rankDamageDice) === 1 ? 'Die' : 'Dice'}${rb.rankDiceSource === 'self' ? ' (own Rank)' : ''}${rb.rankDamageTiming === 'roundEnd' ? ' (round end)' : ''}`);
    if (Array.isArray(rb.castOptions)) for (const o of rb.castOptions) if (o?.id) parts.push(`Cast option: ${castOptionLabel(o, labelOf)}`);
    if (rb.buffsResistances) parts.push(`Buff/Resist: ${rb.buffsResistances}`);
    if (rb.debuff) parts.push(`${rb.debuffOn === 'crit' ? 'Debuff on a critical hit' : 'Debuff'}: [${labelOf(rb.debuff)}]`);
    if (rb.contest?.dcBonus && Number(rb.contest.dcBonus) > 0) parts.push(`+${rb.contest.dcBonus} Contest DC`);
    if (rb.contest?.onFailDebuff) parts.push(`Fail Debuff: [${labelOf(rb.contest.onFailDebuff)}]`);
    if (rb.toHitBonus && Number(rb.toHitBonus) > 0) parts.push(`+${rb.toHitBonus} To-Hit`);
    if (rb.checkBonus && Number(rb.checkBonus) > 0) parts.push(`+${rb.checkBonus} Check`);
    if (rb.baseDiceMultiplier && Number(rb.baseDiceMultiplier) > 1) parts.push(`Base Dice ×${rb.baseDiceMultiplier}`);
    if (rb.damageMultiplier && Number(rb.damageMultiplier) > 1) parts.push(multiplierText(Number(rb.damageMultiplier)));
    if (rb.healing?.barsBonus && Number(rb.healing.barsBonus) > 0) parts.push(`+${rb.healing.barsBonus} Healing Bar${Number(rb.healing.barsBonus) === 1 ? '' : 's'}`);
    if (typeof rb.healing?.barsFormula === 'string' && rb.healing.barsFormula.trim()) parts.push(`Heal becomes ${rb.healing.barsFormula.trim()}`);
    if (rb.healing?.cleanseDebuff) parts.push(`Cleanse: [${labelOf(rb.healing.cleanseDebuff)}]`);
    if (rb.healing?.restBenefit === 'short') parts.push('Short rest benefits after a self heal');
    if (rb.area?.radiusBonus && Number(rb.area.radiusBonus) > 0) parts.push(`+${rb.area.radiusBonus}ft Radius`);
    if (hasStatSize(rb.area?.radiusPlus)) parts.push(`+${statSizeLabel(rb.area.radiusPlus)} Radius`);
    if (rb.area?.lineLengthBonus && Number(rb.area.lineLengthBonus) > 0) parts.push(`+${rb.area.lineLengthBonus}ft Line Length`);
    if (rb.area?.lineWidthBonus && Number(rb.area.lineWidthBonus) > 0) parts.push(`+${rb.area.lineWidthBonus}ft Line Width`);
    if (rb.area?.splashBonus && Number(rb.area.splashBonus) > 0) parts.push(`+${rb.area.splashBonus}ft Splash`);
    if (rb.onHit?.healBonus && Number(rb.onHit.healBonus) > 0) parts.push(`+${rb.onHit.healBonus} Life Drain slot${Number(rb.onHit.healBonus) === 1 ? '' : 's'}`);
    if (rb.rangeBonus && Number(rb.rangeBonus) > 0) parts.push(`+${rb.rangeBonus}ft Range`);
    if (hasStatSize(rb.rangePlus)) parts.push(`+${statSizeLabel(rb.rangePlus)} Range`);
    if (rb.durationBonus && Number(rb.durationBonus) > 0) parts.push(durationText(Number(rb.durationBonus)));
    if (rb.tempBars?.barsGranted && Number(rb.tempBars.barsGranted) > 0) parts.push(`+${rb.tempBars.barsGranted} Temp Bar${Number(rb.tempBars.barsGranted) === 1 ? '' : 's'}`);
    if (rb.tempBars?.hpPerSlot && Number(rb.tempBars.hpPerSlot) > 0) parts.push(`+${rb.tempBars.hpPerSlot} HP/Slot`);
    if (rb.notes) parts.push(rb.notes);
  }
  if (parts.length === 0 && legacy && legacy !== 'None') {
    return legacy;
  }
  return parts.join(' | ');
}

/**
 * Creates the DataModel schema field for a single rank break (the element of a `rankBreaksField` map).
 * @param {object} fields `foundry.data.fields`
 * @param {() => object} [extras] extra schema entries for the tier. The spell and skill models pass the timing overrides
 *   (3.12 D8: `cooldown` and `duration`, null = this tier leaves it alone; the highest reached tier with one wins). They
 *   come from the models because base-item-model must not be imported from here (it extends a Foundry class at load).
 * @returns {fields.SchemaField}
 */
export function rankBreakTierField(fields, extras = () => ({})) {
  return new fields.SchemaField({
    ...extras(),
    // The Rank this break comes online at. No default and no maximum: a key never implies a Rank, and a break above 20 is
    // allowed (the sheet flags it). A break with no Rank is never reached.
    rank: new fields.NumberField({ integer: true, min: 1, nullable: true, initial: null }),
    critMultiplier: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
    damageDice: new fields.StringField({ initial: '' }),
    damageType: new fields.StringField({ initial: '' }),
    baseDiceCountMod: new fields.StringField({ initial: '' }),
    baseDiceMultiplier: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
    // Multiplies the whole damage roll ("deals x4 the total damage"); the highest reached break's value applies.
    damageMultiplier: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
    rankDamageDice: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
    // Whose rank sizes the granted Rank damage die: 'attack' = the Attack Skill making the attack (an unnamed grant,
    // "Add 1 Rank damage die"), 'self' = this skill or spell's own rank (a named grant, "1 Rank damage die of its own").
    rankDiceSource: new fields.StringField({ initial: 'attack', choices: ['attack', 'self'] }),
    // When this break's Rank damage dice land: 'hit' = with the hit, 'roundEnd' = at the end of the round (a spell's card
    // stamps them on each damaged target; 12.19).
    rankDamageTiming: new fields.StringField({ initial: 'hit', choices: ['hit', 'roundEnd'] }),
    // Cast options of a spell (12.19): a choice made at the cast. `manaCost` (null = the spell's own) replaces the base
    // cost, `damageBonus` and `rankDamageDice` change the damage, `replacesDamage` rolls none and lands `debuffs` instead.
    castOptions: new fields.ArrayField(new fields.SchemaField({
      id: new fields.StringField({ required: true, blank: false }),
      label: new fields.StringField({ initial: '' }),
      manaCost: new fields.NumberField({ integer: true, min: 0, nullable: true, initial: null }),
      damageBonus: new fields.NumberField({ integer: true, initial: 0 }),
      rankDamageDice: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      replacesDamage: new fields.BooleanField({ initial: false }),
      debuffs: new fields.ArrayField(new fields.StringField(), { initial: () => [] })
    }), { initial: () => [] }),
    buffsResistances: new fields.StringField({ initial: '' }),
    debuff: new fields.StringField({ initial: '' }),
    debuffOn: new fields.StringField({ initial: 'hit', choices: ['hit', 'crit'] }),
    notes: new fields.StringField({ initial: '' }),
    isArmorPiercing: new fields.BooleanField({ initial: false }),
    tags: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
    rangeBonus: new fields.NumberField({ min: 0, initial: 0 }),
    // A Stat of the holder added to the Range from this break ("+Str in feet"); `stat: ''` adds nothing (10.88)
    rangePlus: statSizeField(fields),
    durationBonus: new fields.NumberField({ min: 0, initial: 0 }),
    toHitBonus: new fields.NumberField({ integer: true, initial: 0 }),
    checkBonus: new fields.NumberField({ integer: true, initial: 0 }),
    healing: new fields.SchemaField({
      barsBonus: new fields.NumberField({ integer: true, initial: 0 }),
      // Replaces the item's heal formula from this Rank ("the heal becomes 1d6"); '' inherits. The highest reached break wins.
      barsFormula: new fields.StringField({ initial: '' }),
      cleanseDebuff: new fields.StringField({ initial: '' }),
      // 'short': after a self heal from this Rank, the caster also gets a short rest's benefits (no hours pass)
      restBenefit: new fields.StringField({ initial: '', blank: true, choices: ['', 'short'] })
    }),
    contest: new fields.SchemaField({
      dcBonus: new fields.NumberField({ integer: true, initial: 0 }),
      onFailDebuff: new fields.StringField({ initial: '' })
    }),
    area: new fields.SchemaField({
      radiusBonus: new fields.NumberField({ integer: true, initial: 0 }),
      radiusPlus: statSizeField(fields),
      lineLengthBonus: new fields.NumberField({ min: 0, initial: 0 }),
      lineWidthBonus: new fields.NumberField({ min: 0, initial: 0 }),
      splashBonus: new fields.NumberField({ min: 0, initial: 0 })
    }),
    tempBars: new fields.SchemaField({
      hpPerSlot: new fields.NumberField({ integer: true, initial: 0 }),
      barsGranted: new fields.NumberField({ integer: true, initial: 0 })
    }),
    interrupt: new fields.SchemaField({
      rangeBonus: new fields.NumberField({ integer: true, initial: 0 }),
      drBonus: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      ignoreDebuffs: new fields.BooleanField({ initial: false })
    }),
    // Extra Health Bar slots the item's On Hit lifesteal heals (cumulative; read with the lifesteal block, 3.13-2).
    onHit: new fields.SchemaField({
      healBonus: new fields.NumberField({ integer: true, min: 0, initial: 0 })
    }),
    // Light-source upgrades. `leash` null and `mode` '' mean "this tier does not set it"; the highest
    // reached tier that sets one wins. Bonuses add up. `canDouble` / `canAttach` unlock the HUD toggles.
    light: new fields.SchemaField({
      brightBonus: new fields.NumberField({ min: 0, initial: 0 }),
      dimBonus: new fields.NumberField({ min: 0, initial: 0 }),
      leash: new fields.NumberField({ min: 0, initial: null, nullable: true }),
      mode: new fields.StringField({ initial: '', blank: true, choices: ['', 'carried', 'free'] }),
      canDouble: new fields.BooleanField({ initial: false }),
      canAttach: new fields.BooleanField({ initial: false })
    })
  });
}

/**
 * Creates the DataModel schema field for an item's rank breaks: a map from an opaque break id to one break. A break's
 * Rank is its own `rank`, never read from its id (the ids `rank5`..`rank20` older items store are ids like any other).
 * @param {object} fields `foundry.data.fields`
 * @param {() => object} [extras] extra schema entries for each break (see `rankBreakTierField`)
 * @returns {fields.TypedObjectField}
 */
export function rankBreaksField(fields, extras = () => ({})) {
  return new fields.TypedObjectField(rankBreakTierField(fields, extras), { initial: () => ({}) });
}

/**
 * Reads the Rank a break comes online at. Ask once per entry point and keep the function. A break's Rank is only its own
 * `rank` (a break with none is never reached).
 * @returns {(key: string, tier: object) => number} a whole Rank of 1 or more, or 0 for a break with none
 */
export function rankBreakThresholdReader() {
  return (_key, tier) => {
    const rank = Math.floor(Number(tier?.rank));
    return rank >= 1 ? rank : 0;
  };
}

/**
 * Whether a break does anything: one of its fields is set away from the schema default. The four empty breaks a migrated
 * item may carry (ranks 5, 10, 15, 20 with no effect) have none, so they are not listed and add nothing.
 * @param {object} [tier] one break
 * @returns {boolean}
 */
export function rankBreakHasEffect(tier) {
  if (!tier || typeof tier !== 'object') return false;
  const text = (v) => Boolean(String(v ?? '').trim());
  const above = (v, floor = 0) => Number(v) > floor;
  const nonZero = (v) => Number(v) !== 0 && Number.isFinite(Number(v));
  return text(tier.damageDice) || text(tier.damageType) || text(tier.baseDiceCountMod) || text(tier.buffsResistances)
    || text(tier.debuff) || text(tier.notes)
    || above(tier.rankDamageDice) || (Array.isArray(tier.castOptions) && tier.castOptions.some(o => text(o?.id))) || above(tier.critMultiplier, 1) || above(tier.baseDiceMultiplier, 1) || above(tier.damageMultiplier, 1)
    || tier.isArmorPiercing === true
    || above(tier.rangeBonus) || hasStatSize(tier.rangePlus) || hasStatSize(tier.area?.radiusPlus) || above(tier.durationBonus) || nonZero(tier.toHitBonus) || nonZero(tier.checkBonus)
    || (Array.isArray(tier.tags) && tier.tags.length > 0)
    || (tier.cooldown != null && typeof tier.cooldown === 'object') || (tier.duration != null && typeof tier.duration === 'object')
    || nonZero(tier.healing?.barsBonus) || text(tier.healing?.barsFormula) || text(tier.healing?.cleanseDebuff) || text(tier.healing?.restBenefit)
    || above(tier.contest?.dcBonus) || text(tier.contest?.onFailDebuff)
    || above(tier.area?.radiusBonus) || above(tier.area?.lineLengthBonus) || above(tier.area?.lineWidthBonus) || above(tier.area?.splashBonus)
    || above(tier.tempBars?.hpPerSlot) || above(tier.tempBars?.barsGranted)
    || nonZero(tier.interrupt?.rangeBonus) || above(tier.interrupt?.drBonus) || tier.interrupt?.ignoreDebuffs === true
    || above(tier.onHit?.healBonus)
    || above(tier.light?.brightBonus) || above(tier.light?.dimBonus) || tier.light?.leash != null
    || text(tier.light?.mode) || tier.light?.canDouble === true || tier.light?.canAttach === true;
}

/** Effective rank used for rank-break gating. No floor: an unranked item reaches no break. */
export function getItemRank(item) {
  if (!item) return 0;
  return Number(item.effectiveRank ?? item.modifiedRank ?? item.system?.modifiedRank ?? item.system?.rank) || 0;
}

/**
 * Rank breaks the item has reached, ascending by threshold.
 * Threshold = the break's own `rank` (`rankBreakThresholdReader`); a break with none is skipped.
 * @returns {Array<{ key: string, threshold: number, data: object }>}
 */
export function getReachedRankBreaks(item, rank = getItemRank(item)) {
  return resolveReachedRankBreaks(item, rank).reachedTiers
    .map(({ key, tier, rank: threshold }) => ({ key, threshold, data: tier }))
    .sort((x, y) => x.threshold - y.threshold);
}

/**
 * The total-damage multiplier an item's reached breaks give: the highest reached `damageMultiplier` (breaks do not
 * compound), and the Rank of the lowest break that gives it. No break reached: `{ multiplier: 1, rank: 0 }`.
 * @param {object} item an item or its `system`
 * @param {number} [rank] the Rank to judge at
 * @param {{ owner?: object }} [options] see `resolveReachedRankBreaks`
 * @returns {{ multiplier: number, rank: number }}
 */
export function rankBreakDamageMultiplier(item, rank, options = {}) {
  const resolved = resolveReachedRankBreaks(item, rank, options);
  const multiplier = resolved.damageMultiplier > 1 ? resolved.damageMultiplier : 1;
  if (multiplier === 1) return { multiplier, rank: 0 };
  const source = resolved.reachedTiers.find(t => Number(t.tier?.damageMultiplier) === multiplier);
  return { multiplier, rank: source?.rank ?? 0 };
}

/** The crawler holding an item, or the actor of a bare `system` through its item; null when there is none. */
function ownerOf(itemOrSystem) {
  const near = itemOrSystem?.actor ?? itemOrSystem?.parent;
  return near?.type === 'crawler' ? near : (near?.actor ?? near?.parent ?? null);
}

/**
 * Evaluates reached rank-break tiers for an item or system object and aggregates all bonuses cumulatively.
 * @param {object} itemOrSystem
 * @param {number} [currentRank] Optional explicit current rank override
 * @param {{ owner?: object }} [options] `owner`: the actor holding the item, for a caller with no item to pass. Without it
 *   the owner is read from the item (`actor` / `parent`), or through a bare `system`'s item.
 * @returns {object} Aggregated rank break bonuses
 */
export function resolveReachedRankBreaks(itemOrSystem, currentRank, { owner } = {}) {
  const sys = itemOrSystem?.system || itemOrSystem || {};
  const rank = currentRank !== undefined
    ? Number(currentRank)
    : (Number(sys.modifiedRank ?? sys.totalRank ?? sys.rank) || 1);
  const rb = sys.rankBreaks || {};
  // Crawlers p. 22: a Tutorial Floor crawler's Upgrades above Rank 5 wait for the Third Floor (the Rank itself is untouched)
  const holdBack = tutorialUpgradesLocked(owner ?? ownerOf(itemOrSystem));
  // A break's size that adds a Stat of the holder (10.88) reads it here, so every reader of the totals agrees
  const holder = statSizeHolder(itemOrSystem, owner);

  const thresholdOf = rankBreakThresholdReader();
  // A break with no effect (a migrated empty one) is neither reached nor listed.
  const TIERS = Object.keys(rb)
    .map(key => ({ key, order: thresholdOf(key, rb[key]) }))
    .filter(t => t.order > 0 && rb[t.key] && typeof rb[t.key] === 'object' && rankBreakHasEffect(rb[t.key]))
    .sort((x, y) => x.order - y.order);

  const result = {
    reachedTiers: [],
    rangeBonus: 0,
    durationBonus: 0,
    cooldownOverride: null,
    durationOverride: null,
    toHitBonus: 0,
    checkBonus: 0,
    area: {
      radiusBonus: 0,
      lineLengthBonus: 0,
      lineWidthBonus: 0,
      splashBonus: 0
    },
    healing: {
      barsBonus: 0,
      barsFormula: '',
      cleanseDebuff: false,
      restBenefit: '',
      cleansedDebuffs: []
    },
    contest: {
      dcBonus: 0,
      onFailDebuff: ''
    },
    interrupt: {
      rangeBonus: 0,
      drBonus: 0,
      ignoreDebuffs: false
    },
    onHit: {
      healBonus: 0
    },
    light: {
      brightBonus: 0,
      dimBonus: 0,
      leash: null,
      mode: '',
      canDouble: false,
      canAttach: false
    },
    tempBars: {
      barsGranted: 0,
      hpPerSlot: 0
    },
    critMultiplier: 1,
    critRank: 0,
    baseDiceMultiplier: 1,
    damageMultiplier: 1,
    baseDiceCountMod: 0,
    isArmorPiercing: false,
    debuffs: [],
    onHitDebuffs: [],
    onCritDebuffs: [],
    damageDice: [],
    damageType: '',
    rankDamageDice: 0,
    selfRankDamageDice: 0,
    roundEndRankDamageDice: 0,
    castOptions: []
  };

  for (const { key, order: thresh } of TIERS) {
    const tier = rb[key];
    if (!tier) continue;
    if (rank < thresh) continue;
    if (holdBack && thresh > TUTORIAL_UPGRADE_LIMIT) continue;

    result.reachedTiers.push({ key, tier, rank: thresh });

    if (tier.rangeBonus) result.rangeBonus += Number(tier.rangeBonus) || 0;
    result.rangeBonus += statSizeFeet(holder, tier.rangePlus);
    if (tier.durationBonus) result.durationBonus += Number(tier.durationBonus) || 0;
    if (tier.cooldown && typeof tier.cooldown === 'object') result.cooldownOverride = tier.cooldown;
    if (tier.duration && typeof tier.duration === 'object') result.durationOverride = tier.duration;
    if (tier.toHitBonus) result.toHitBonus += Number(tier.toHitBonus) || 0;
    if (tier.checkBonus) result.checkBonus += Number(tier.checkBonus) || 0;

    if (tier.area?.radiusBonus) result.area.radiusBonus += Number(tier.area.radiusBonus) || 0;
    result.area.radiusBonus += statSizeFeet(holder, tier.area?.radiusPlus);
    if (tier.area?.lineLengthBonus) result.area.lineLengthBonus += Number(tier.area.lineLengthBonus) || 0;
    if (tier.area?.lineWidthBonus) result.area.lineWidthBonus += Number(tier.area.lineWidthBonus) || 0;
    if (tier.area?.splashBonus) result.area.splashBonus += Number(tier.area.splashBonus) || 0;

    if (tier.healing?.barsBonus) result.healing.barsBonus += Number(tier.healing.barsBonus) || 0;
    if (typeof tier.healing?.barsFormula === 'string' && tier.healing.barsFormula.trim()) result.healing.barsFormula = tier.healing.barsFormula.trim();
    if (tier.healing?.restBenefit === 'short') result.healing.restBenefit = 'short';
    if (tier.healing?.cleanseDebuff) {
      result.healing.cleanseDebuff = true;
      if (typeof tier.healing.cleanseDebuff === 'string' && tier.healing.cleanseDebuff.trim()) {
        result.healing.cleansedDebuffs.push(tier.healing.cleanseDebuff.trim());
      }
    }

    if (tier.contest?.dcBonus) result.contest.dcBonus += Number(tier.contest.dcBonus) || 0;
    if (tier.contest?.onFailDebuff) result.contest.onFailDebuff = tier.contest.onFailDebuff;

    if (tier.interrupt?.rangeBonus) result.interrupt.rangeBonus += Number(tier.interrupt.rangeBonus) || 0;
    if (tier.interrupt?.drBonus) result.interrupt.drBonus += Math.max(0, Number(tier.interrupt.drBonus) || 0);
    if (tier.interrupt?.ignoreDebuffs === true) result.interrupt.ignoreDebuffs = true;
    if (tier.onHit?.healBonus) result.onHit.healBonus += Math.max(0, Number(tier.onHit.healBonus) || 0);

    if (tier.light) {
      result.light.brightBonus += Number(tier.light.brightBonus) || 0;
      result.light.dimBonus += Number(tier.light.dimBonus) || 0;
      if (tier.light.leash != null && Number.isFinite(Number(tier.light.leash))) result.light.leash = Number(tier.light.leash);
      if (tier.light.mode === 'carried' || tier.light.mode === 'free') result.light.mode = tier.light.mode;
      if (tier.light.canDouble) result.light.canDouble = true;
      if (tier.light.canAttach) result.light.canAttach = true;
    }

    if (tier.tempBars?.barsGranted) result.tempBars.barsGranted += Number(tier.tempBars.barsGranted) || 0;
    if (tier.tempBars?.hpPerSlot) result.tempBars.hpPerSlot += Number(tier.tempBars.hpPerSlot) || 0;

    if (tier.critMultiplier && Number(tier.critMultiplier) > 1) {
      if (Number(tier.critMultiplier) >= result.critMultiplier) result.critRank = thresh;
      result.critMultiplier = Math.max(result.critMultiplier, Number(tier.critMultiplier));
    }

    if (tier.isArmorPiercing) {
      result.isArmorPiercing = true;
    }

    if (tier.baseDiceCountMod) {
      const m = parseInt(String(tier.baseDiceCountMod).replace('+', ''), 10);
      if (Number.isFinite(m)) result.baseDiceCountMod += m;
    }

    if (tier.baseDiceMultiplier && Number(tier.baseDiceMultiplier) > 1) {
      result.baseDiceMultiplier = Math.max(result.baseDiceMultiplier, Number(tier.baseDiceMultiplier));
    }

    // Total damage multipliers do not compound across breaks: the highest reached one applies.
    if (tier.damageMultiplier && Number(tier.damageMultiplier) > 1) {
      result.damageMultiplier = Math.max(result.damageMultiplier, Number(tier.damageMultiplier));
    }

    if (tier.debuff) {
      result.debuffs.push(tier.debuff);
      if (tier.debuffOn === 'crit') {
        result.onCritDebuffs.push(tier.debuff);
      } else {
        result.onHitDebuffs.push(tier.debuff);
      }
    }

    if (tier.damageDice) result.damageDice.push(tier.damageDice);
    if (tier.damageType) result.damageType = tier.damageType;
    if (tier.rankDamageDice) {
      const n = Number(tier.rankDamageDice) || 0;
      result.rankDamageDice += n;
      if (tier.rankDiceSource === 'self') result.selfRankDamageDice += n;
      if (tier.rankDamageTiming === 'roundEnd') result.roundEndRankDamageDice += n;
    }
    // Cast options: the union over reached breaks, a later break's entry with the same id replacing an earlier one.
    if (Array.isArray(tier.castOptions)) {
      for (const o of tier.castOptions) {
        const id = String(o?.id ?? '').trim();
        if (!id) continue;
        const at = result.castOptions.findIndex(x => x.id === id);
        const entry = { ...o, id, rank: thresh };
        if (at >= 0) result.castOptions[at] = entry; else result.castOptions.push(entry);
      }
    }
  }

  return result;
}

/**
 * The reached rank-break check and to-hit bonuses of a skill or spell as typed roll-modifier rows, so they go through
 * the same evaluation as `checkModifiers` / `attackModifiers` rows (Q-B2). `checkBonus` applies to every roll of the
 * item, attacks included; `toHitBonus` to attacks only. Items that are not skills or spells yield no rows, except a gear
 * weapon given the Rank of the Skill it is used with.
 * @param {object} item
 * @param {number} [usedRank] the Rank a gear weapon is used at
 * @returns {{ checkModifiers: object[], attackModifiers: object[] }}
 */
export function rankBreakRollRows(item, usedRank) {
  const out = { checkModifiers: [], attackModifiers: [] };
  const ranked = isRankedItem(item);
  if (!item?.system?.rankBreaks || !(ranked || (item.type === 'gear' && usedRank > 0))) return out;
  const reached = resolveReachedRankBreaks(item, ranked ? getItemRank(item) : usedRank);
  if (reached.checkBonus) out.checkModifiers.push({ label: 'Rank Break Check', value: reached.checkBonus });
  if (reached.toHitBonus) out.attackModifiers.push({ label: 'Rank Break To-Hit', value: reached.toHitBonus });
  return out;
}
