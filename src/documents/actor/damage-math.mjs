/**
 * Sprinter RPG — the pure maths of applying damage to one target (3.43 B2).
 *
 * Each function is one stage of `COGDamage.applyDamageToTarget` (damage-pipeline.mjs): it reads a target and the
 * numbers of the previous stage and returns the numbers of the next. Nothing here writes a document or imports from
 * `src/apps/`, so every stage can be unit-tested with plain objects.
 */

import { hasRuleFlag, RULE_FLAGS } from '../../utils/tag/tag-behaviour.mjs';
import { workingGear } from '../../utils/effects/gear-suppression.mjs';
import { droppedTickText } from '../../utils/roll/ticked-subject.mjs';
import { buildRollContext, actionTagsOf, roleTagsOf, parseRollContext, retargetContext, serializeRollContext } from '../../utils/roll/roll-context.mjs';
import { resolveTargetParts, resolveApplyRows, breakdownLines, multiplierOf, critAmountOf } from '../../utils/damage/per-target-damage.mjs';
import { clickTargetsOf } from '../../utils/roll/scalars.mjs';
import { damageTypeToElement, ENGINE_SITUATIONS, ATTACKER_OUTSIDE_PARTY_SITUATION, normalizeElementTag } from '../../data/tag-vocabulary.mjs';
import { scaledDr } from '../../utils/damage/dr-scale.mjs';
import { splitMixedDamage } from '../../utils/damage/damage-types.mjs';
import { slotsRemoved, slotsStanding, topSlotAddOf } from '../../utils/damage/slot-math.mjs';
import { sameParty } from '../../utils/combat/party.mjs';
import { getHpPerBar } from '../combat-metrics.mjs';
import { amazingNames } from '../../utils/roll/amazing-success.mjs';
import { vulnerabilityFactor } from '../../utils/damage/vulnerability.mjs';

const HB_PRECISION = 1e9;

/**
 * The DR that still counts against Armor-Piercing damage: the `drBonus` of equipped gear carrying the Anti-Piercing
 * rule flag (a tag, never a name). All other DR is ignored by Armor-Piercing.
 * @param {Actor} actor
 * @returns {number}
 */
export function antiPiercingGearDr(actor) {
  let total = 0;
  for (const item of workingGear(actor, actor?.items, 'armor')) {
    if (hasRuleFlag(item, RULE_FLAGS.antiPiercing)) total += Number(item.system.drBonus) || 0;
  }
  return total;
}

/**
 * The factors a click puts on the damage: the slot-loss mode, the button's multiplier, the Evade and the Amazing Success.
 * @param {object} params
 * @param {number} params.multiplier the button's multiplier
 * @param {object|null} params.evade this target's linked Evade
 * @param {object|null} params.amazing this target's Amazing Success
 * @param {boolean} params.isCrit the clicked button is the Critical Hit one
 * @param {number} params.slotLoss Health Bar slots to lose (Damage Reflection)
 * @returns {{ slotsToLose: number, slotMode: boolean, mult: number, evadeMult: number, evadeDouble: number, evadeFloorBonus: number, amazingOn: boolean, amazingFloor: number }}
 */
export function hitFactors({ multiplier, evade, amazing, isCrit, slotLoss }) {
  const slotsToLose = Math.max(0, Math.floor(Number(slotLoss) || 0));
  const slotMode = slotsToLose > 0;

  const mult = multiplierOf(multiplier);
  // The Evade's multiplier is its own factor (0 is valid, so no `|| 1`), applied once after the button's: one floor.
  const evadeMult = evade && !evade.ignored && Number.isFinite(Number(evade.multiplier)) ? Number(evade.multiplier) : 1;
  // An Evade failure's book extras (E6.4): the Floor number joins the first damage type before DR, then a Natural 1 doubles
  // the whole hit (like the crit factor, after the bonus). An ignored Evade carries neither.
  // The degrees of failure are not additive (E6.5): a Natural 1's doubling replaces the Major Fail's Floor bonus.
  const evadeDouble = evade && !evade.ignored && evade.double === true ? 2 : 1;
  const evadeFloorBonus = evade && !evade.ignored && evadeDouble === 1 ? Math.max(0, Math.floor(Number(evade.floorBonus) || 0)) : 0;

  // An Amazing Success (E6.9) adds the Floor after the multipliers, like the Evade bonus; a Critical Hit supersedes it
  // and a fully evaded hit has nothing to add to. The tag follows this same decision.
  const amazingOn = Boolean(amazing) && !isCrit && evadeMult !== 0;
  const amazingFloor = amazingOn ? Math.max(0, Math.floor(Number(amazing.floorBonus) || 0)) : 0;
  return { slotsToLose, slotMode, mult, evadeMult, evadeDouble, evadeFloorBonus, amazingOn, amazingFloor };
}

/** `situation.attacker_outside_party` when the attacker is a crawler who is not in the target's party (an empty party is no party). */
function outsidePartyTags(attacker, target) {
  return attacker?.type === 'crawler' && Boolean(target) && !sameParty(attacker, target) ? [ATTACKER_OUTSIDE_PARTY_SITUATION] : [];
}

/**
 * The card's context as it applies to this one target, Stage A of the per-target rows, and the target's `defense` context.
 * @param {object} params
 * @param {Actor} params.targetActor
 * @param {Actor|null} params.attackerActor
 * @param {object|string|null} params.rollContext the attack's serialized roll context
 * @param {boolean} params.isCrit
 * @param {boolean} params.amazingOn
 * @param {Array<object>|null} params.targetRows the card's snapshotted target rows
 * @param {Array<object>|null} params.clickTargets the click's batch
 * @param {Array<object>|null} params.parts the damage card's per-part amounts
 * @param {boolean} [params.intercepting] the target caught this hit for an ally (Catcher): its defence context says so
 * @param {string|null} [params.evadeDegree] this target's Evade degree (`evadeFailDegree`), so rows naming an Evade situation are judged; null judges none
 * @returns {{ card: object|null, retargeted: object|null, stageA: object, attackTags: string[], defenseContext: object }}
 */
export function targetDamageContexts({ targetActor, attackerActor, rollContext, isCrit, amazingOn, targetRows, clickTargets, parts, intercepting = false, evadeDegree = null }) {
  // Defense rows are judged against one `defense` context per target: `self.*` is the target, `attacker.*` the one
  // hitting it, and the unprefixed tags are the attack's own.
  const card = rollContext ? parseRollContext(rollContext) : null;
  // The card's context as it applies to this target: its subject.* tags are the target's (an asserted tick stays,
  // joined by the target's), and the Critical Hit tag follows the clicked button, not the roll.
  const retargeted = retargetContext(card, { other: targetActor, isCrit: Boolean(isCrit), isAmazing: amazingOn, attacker: attackerActor, evadeDegree });
  // Deferred rows (E3.5) become ordinary target rows with this target's numbers, then Stage A: the attacker's target
  // rows that match this target, applied to the parts from their rolled bases.
  const batch = clickTargets ?? clickTargetsOf([targetActor]);
  const rows = retargeted
    ? resolveApplyRows(Array.isArray(targetRows) ? targetRows : [], { subject: targetActor, targets: batch, context: retargeted })
    : [];
  const resolved = resolveTargetParts({
    parts: Array.isArray(parts) ? parts : [],
    targetRows: rows,
    tags: retargeted?.tags ?? []
  });
  // A ticked subject tag the target contradicts was dropped (E8.14): say so on the breakdown.
  const warnings = (retargeted?.droppedTicks ?? []).map(d => ({ stage: 'attacker', text: droppedTickText(d) }));
  const stageA = warnings.length > 0 ? { ...resolved, lines: [...resolved.lines, ...warnings] } : resolved;
  const attackTags = actionTagsOf(retargeted ?? card);
  // Book item gaps (12.43f): the engine judges `situation.attacker_outside_party` itself; a card never carries it
  const defenseTags = [...[...attackTags].filter(t => t !== ATTACKER_OUTSIDE_PARTY_SITUATION), ...outsidePartyTags(attackerActor, targetActor)];
  const defenseContext = buildRollContext({
    actor: targetActor,
    phase: 'defense',
    tags: intercepting ? [...defenseTags, ENGINE_SITUATIONS.intercepting] : defenseTags,
    other: attackerActor ?? null,
    otherRole: 'attacker',
    otherTags: attackerActor ? undefined : roleTagsOf(card, 'self')
  });
  return { card, retargeted, stageA, attackTags, defenseContext };
}

/**
 * The damage per type: the card's parts summed per type, else the typed-damage dictionary, else one legacy amount. Slot mode has none.
 * Damage of several types is split evenly between them (core p. 95).
 * @param {object} params
 * @param {Array<{type?: string, amount?: number}>} params.parts Stage A's resolved parts
 * @param {boolean} params.slotMode
 * @param {object|null} params.typedDamage
 * @param {string} params.damageType
 * @param {number} params.rawDamage
 * @returns {{ damageBuckets: Record<string, number> }}
 */
export function damageBucketsFor({ parts, slotMode, typedDamage, damageType, rawDamage }) {
  const partBuckets = {};
  for (const part of parts) {
    const type = String(part?.type || 'Physical');
    partBuckets[type] = (partBuckets[type] || 0) + (Number(part?.amount) || 0);
  }
  const damageBuckets = slotMode ? {} : splitMixedDamage(Object.keys(partBuckets).length > 0
    ? partBuckets
    : typedDamage && typeof typedDamage === 'object'
      ? { ...typedDamage }
      : (damageType ? { [damageType]: Number(rawDamage) || 0 } : { 'Physical': Number(rawDamage) || 0 }));
  return { damageBuckets };
}

/**
 * The damage per type after the click's factors. The hit is scaled once and rounded down once ("half damage" is half of the
 * hit, p. 92), so points lost to rounding each type on its own go back to the first types that lost a fraction.
 * @param {Record<string, number>} damageBuckets damage per type
 * @param {number} factor the button's multiplier times the Evade's
 * @returns {Record<string, number>} whole numbers that sum to the scaled hit, rounded down
 */
function scaledBuckets(damageBuckets, factor) {
  const exact = Object.entries(damageBuckets).map(([type, raw]) => [type, Math.max(0, (Number(raw) || 0) * factor)]);
  const out = Object.fromEntries(exact.map(([type, amount]) => [type, Math.floor(amount)]));
  let rest = Math.floor(exact.reduce((sum, [, amount]) => sum + amount, 0)) - Object.values(out).reduce((sum, n) => sum + n, 0);
  for (const [type, amount] of exact) {
    if (rest <= 0) break;
    if (amount > out[type]) { out[type] += 1; rest -= 1; }
  }
  return out;
}

/**
 * Pass 1: what each damage type is up against (its reductions, Vulnerability, Immunity) and its starting amount.
 * @param {Actor} targetActor
 * @param {object} params
 * @param {Record<string, number>} params.damageBuckets
 * @param {object} params.factors `hitFactors` output
 * @param {object} params.defenseContext
 * @param {boolean} [params.final=false] the figure is the HP the GM said was lost (10.76, Question 5175 d): the target's own reductions,
 *   Vulnerability, Immunity, "+N damage taken" rows, conditional DR and the Health Bar factor are not read, so each entry starts and ends
 *   at the damage said (the click's own factors, a caller's input, still apply)
 * @returns {{ entries: object[], conditionalDr: number, conditionalDrFactor: number, anyImmune: boolean, anyResistant: boolean, floorImmune: boolean, amazingImmune: boolean }}
 */
export function typeEntriesFor(targetActor, { damageBuckets, factors, defenseContext, final = false }) {
  const { mult, evadeMult, evadeDouble, evadeFloorBonus, amazingFloor } = factors;
  let anyImmune = false;
  let anyResistant = false;
  let conditionalDr = 0;
  let conditionalDrFactor = 1;
  const healthBar = { factor: 1, source: '', add: 0, addSource: '' };
  const damageTaken = { extra: 0, sources: [] };
  const entries = [];
  for (const [dt, scaled] of Object.entries(scaledBuckets(damageBuckets, mult * evadeMult))) {
    const initialAmt = scaled * evadeDouble;
    const entry = { dt, initialAmt, isImmune: false, isResistant: false, vulnerable: false, vulnerableBy: 1, suppressDr: false, sources: [], percent: 0, flat: 0, flatAll: 0, rounding: 'up', legacyHalf: false };
    if (final) {
      // the figure is final: the target's reductions are not read
    } else if (typeof targetActor.getDamageReduction === 'function') {
      const red = targetActor.getDamageReduction(dt, defenseContext);
      entry.vulnerable = Boolean(red.vulnerable);
      entry.vulnerableBy = Number(red.vulnerableBy) || 1;
      entry.suppressDr = Boolean(red.suppressDr);
      entry.sources = Array.isArray(red.sources) ? red.sources : [];
      conditionalDr = Math.max(conditionalDr, Number(red.dr) || 0);
      // Like the conditional DR, the largest multiplier any damage type met counts once for the hit
      conditionalDrFactor = Math.max(conditionalDrFactor, Number(red.drFactor) || 1);
      entry.isImmune = Boolean(red.isImmune);
      entry.isResistant = !entry.isImmune && Boolean(red.isResistant);
      entry.percent = Number(red.percent) || 0;
      // A flat reduction of every damage type comes off the hit once (`spendDr`); one limited to a type stays with its type
      entry.flatAll = Number(red.flatAll) || 0;
      entry.flat = (Number(red.flat) || 0) - entry.flatAll;
      entry.rounding = red.rounding;
      // `damageTaken` rows add once per hit, so the largest any damage type met counts, not their sum
      if ((Number(red.extra) || 0) > damageTaken.extra) Object.assign(damageTaken, { extra: Number(red.extra), sources: red.extraSources ?? [] });
      if ((Number(red.hbFactor) || 1) > healthBar.factor) Object.assign(healthBar, { factor: Number(red.hbFactor), source: red.hbSource || '' });
      if ((Number(red.hbAdd) || 0) > healthBar.add) Object.assign(healthBar, { add: Number(red.hbAdd), addSource: (red.hbAddSources ?? []).join(', ') });
    } else if (typeof targetActor.hasImmunity === 'function' && targetActor.hasImmunity(dt)) {
      entry.isImmune = true;
    } else if (typeof targetActor.hasResistance === 'function' && targetActor.hasResistance(dt)) {
      entry.isResistant = true;
      entry.legacyHalf = true;
    }
    if (entry.isImmune) anyImmune = true;
    if (entry.isResistant) anyResistant = true;
    entries.push(entry);
  }

  // The Floor bonus goes on the first damage type the target is not immune to (E6.5); immune to all, it is not added.
  // The Evade's and the Amazing Success's bonuses are separate and may land on the same entry (E6.9).
  const floorEntry = evadeFloorBonus > 0 || amazingFloor > 0 ? entries.find(e => !e.isImmune) : null;
  if (floorEntry) floorEntry.initialAmt += evadeFloorBonus + amazingFloor;
  const floorImmune = evadeFloorBonus > 0 && !floorEntry;
  const amazingImmune = amazingFloor > 0 && !floorEntry;
  // `healthBarAdd` rows: each slot holds `add` more HP, so the damage reaching the bar shrinks by (HP per slot + add) / HP per slot
  if (healthBar.add > 0) {
    const hpPerBar = getHpPerBar(targetActor);
    healthBar.scale = healthBar.factor;
    // Rounded down to nine places so a division that is a whole number of slots is never one slot short
    healthBar.factor = Math.floor((healthBar.factor * (hpPerBar + healthBar.add) / hpPerBar) * HB_PRECISION) / HB_PRECISION;
  }
  return { entries, conditionalDr, conditionalDrFactor, anyImmune, anyResistant, floorImmune, amazingImmune, healthBar, damageTaken };
}

/**
 * Cut a hit down to `cap` (a spell's Rank 1 base), after the multipliers, the Evade and the Floor bonuses and before DR.
 * Trims `initialAmt` from the last damage type the target is not immune to, backwards, until the types sum to the cap; the
 * first type (the card's base type) is kept first. A hit already at or under the cap is left alone ("down to" never raises).
 * @param {object[]} entries `typeEntriesFor` entries (mutated)
 * @param {number} cap
 * @returns {{ capped: boolean, before: number, after: number }} the sums of the non-immune types before and after
 */
export function capEntries(entries, cap) {
  const limit = Math.max(0, Math.floor(Number(cap) || 0));
  const live = entries.filter(e => !e.isImmune);
  const before = live.reduce((sum, e) => sum + e.initialAmt, 0);
  let excess = before - limit;
  if (excess <= 0) return { capped: false, before, after: before };
  for (const e of [...live].reverse()) {
    const cut = Math.min(excess, e.initialAmt);
    e.initialAmt -= cut;
    excess -= cut;
    if (excess <= 0) break;
  }
  return { capped: true, before, after: limit };
}

/**
 * "+F damage against you" (p. 494): `damageTaken` rows add once per hit, to the first damage type the target is not immune to,
 * after the multipliers and before DR and Vulnerability (so Vulnerability doubles the type that got it). A hit that reached
 * nothing (fully Evaded, or all immune) gains nothing.
 * @param {object[]} entries `typeEntriesFor` entries (mutated)
 * @param {{ extra: number, sources: string[] }} damageTaken `typeEntriesFor`'s `damageTaken`
 * @returns {{ stage: string, text: string }|null} the breakdown line, null when nothing was added
 */
export function addDamageTaken(entries, damageTaken) {
  const extra = Math.max(0, Math.floor(Number(damageTaken?.extra) || 0));
  const first = entries.find(e => !e.isImmune);
  if (!extra || !first || !entries.some(e => !e.isImmune && e.initialAmt > 0)) return null;
  first.initialAmt += extra;
  return { stage: 'defense', text: `${(damageTaken.sources ?? []).join(', ') || 'Damage taken'}: +${extra} damage`.slice(0, 160) };
}

/**
 * The DR this hit meets. Conditional DR rows are per-hit (the largest any bucket matched, so an all-damage row is not
 * counted per type). Armor-Piercing ignores DR except that of equipped armor with the Anti-Piercing benefit.
 * @param {Actor} targetActor
 * @param {object} params
 * @param {boolean} params.ignoreDR
 * @param {boolean} params.slotMode
 * @param {number} params.extraDr "+N DR against the triggering attack" from the target's interrupt
 * @param {number} params.conditionalDr
 * @param {number} [params.conditionalDrFactor] the product of the `drScale` rows this hit's conditions matched (1 = none)
 * @param {number} [params.antiPiercingDr] the target's Anti-Piercing gear DR when the caller already read it (the combat
 *   simulator reads it once); it replaces the scan of the target's items
 * @param {boolean} [params.final=false] the figure is final (10.76, Question 5175 d): no DR of any kind, not even Anti-Piercing gear
 * @returns {{ dr: number, antiPiercingDr: number, interruptDr: number }}
 */
export function totalDrFor(targetActor, { ignoreDR, slotMode, extraDr, conditionalDr, conditionalDrFactor = 1, antiPiercingDr: knownAntiPiercingDr, final = false }) {
  if (final) return { dr: 0, antiPiercingDr: 0, interruptDr: 0 };
  // `drScale` rows multiply the DR in force: the holder's own factor (derived) and the ones this hit's conditions matched.
  // The interrupt's DR (and DR bought for one hit) is added after the multiplier.
  const drAttrs = targetActor.system?.attributes?.dr;
  const factor = (Number(drAttrs?.scale) || 1) * (Number(conditionalDrFactor) || 1);
  const antiPiercingDr = ignoreDR ? scaledDr(knownAntiPiercingDr ?? antiPiercingGearDr(targetActor), factor) : 0;
  // The target's interrupt to this attack adds its DR (Catcher); Armor-Piercing ignores it with the rest.
  const interruptDr = ignoreDR || slotMode ? 0 : Math.min(1000, Math.max(0, Math.floor(Number(extraDr) || 0)));
  const dr = ignoreDR ? antiPiercingDr : factor === 1
    ? (Number(drAttrs?.total ?? drAttrs?.value) || 0) + conditionalDr + interruptDr
    : scaledDr((Number(drAttrs?.unscaled ?? drAttrs?.total ?? drAttrs?.value) || 0) + conditionalDr, factor) + interruptDr;
  return { dr, antiPiercingDr, interruptDr };
}

/**
 * Pass 2, in the book's order (Chapter 2, "Applying Damage Resistance Effects"): DR first, spent across the
 * damage types in order (skipping a type a `suppress_dr` row covers and a type that is immune); then
 * Resistance and percentage reductions (Resistance counted once per type, see `getDamageReduction`); then
 * Vulnerability doubles; then Immunity zeroes the type.
 *
 * The DR pool is spent in the defender's favour (E6.6): Vulnerable types first, the largest multiplier before the rest (a point saves that many), then plain
 * types (saves 1), then types with a percentage reduction / Resistance (saves about half), then types with a
 * flat reduction (a point may be wasted); an immune or `suppress_dr` type takes none. Ties keep card order.
 * The breakdown stays in card order; each type records the DR it took as `drUsed` (set on its entry).
 * @param {object[]} entries `typeEntriesFor` entries
 * @param {number} dr
 * @returns {{ typeBreakdown: Record<string, object>, totalAdjustedRaw: number, rawTotal: number }}
 */
export function spendDr(entries, dr) {
  const typeBreakdown = {};
  const factorOf = e => e.vulnerable ? vulnerabilityFactor({ multiplier: e.vulnerableBy }) : 1;
  const drRank = e => e.vulnerable ? 0 : (e.percent > 0 || e.legacyHalf || e.isResistant) ? 2 : e.flat > 0 ? 3 : 1;
  let drLeft = Math.max(0, dr); // DR below 0 spends as 0: it never makes damage larger
  for (const e of entries.map((entry, i) => ({ entry, i })).sort((a, b) => drRank(a.entry) - drRank(b.entry) || factorOf(b.entry) - factorOf(a.entry) || a.i - b.i).map(x => x.entry)) {
    e.drUsed = 0;
    if (e.isImmune || e.suppressDr) continue;
    e.drUsed = Math.min(drLeft, e.initialAmt);
    drLeft -= e.drUsed;
  }
  // The flat reduction of every damage type is per hit, like DR: the largest any type met, spent once across them
  let flatLeft = Math.max(0, ...entries.map(e => Number(e.flatAll) || 0));
  let totalAdjustedRaw = 0;
  let rawTotal = 0; // the damage that reached the target's defenses (an immune type contributes nothing)
  // Vulnerable types first: a flat reduction, like DR, is spent where a point saves the most. The breakdown keeps card order.
  const spendOrder = [...entries].sort((a, b) => factorOf(b) - factorOf(a));
  const finals = new Map();
  for (const e of spendOrder) {
    let amt = e.initialAmt;
    if (!e.isImmune) rawTotal += e.initialAmt;
    amt -= e.drUsed;
    if (e.legacyHalf) amt = Math.floor(amt / 2);
    if (e.percent > 0) {
      const reduction = e.rounding === 'up' ? Math.ceil(amt * e.percent) : Math.floor(amt * e.percent);
      amt = Math.max(0, amt - reduction);
    }
    if (e.flat > 0) amt = Math.max(0, amt - e.flat);
    if (e.flatAll > 0 && !e.isImmune) {
      const taken = Math.min(flatLeft, amt);
      amt -= taken;
      flatLeft -= taken;
    }
    amt *= factorOf(e);
    if (e.isImmune) amt = 0;
    finals.set(e, amt);
    totalAdjustedRaw += amt;
  }
  for (const e of entries) {
    typeBreakdown[e.dt] = {
      initial: e.initialAmt,
      final: finals.get(e),
      drUsed: e.drUsed,
      isImmune: e.isImmune,
      isResistant: e.isResistant,
      vulnerable: e.vulnerable,
      vulnerableBy: factorOf(e),
      suppressDr: e.suppressDr,
      sources: e.sources
    };
  }
  return { typeBreakdown, totalAdjustedRaw, rawTotal };
}

/**
 * Deduct from Temporary Health Bars first slot-by-slot, then legacy Temp HP, then whole regular bars.
 * @param {Actor} targetActor
 * @param {object} params
 * @param {number} params.damageAfterDR the damage that survived DR and the other reductions
 * @param {Record<string, object>} params.typeBreakdown
 * @param {boolean} params.slotMode
 * @param {number} params.slotsToLose
 * @param {number} params.hpPerBar
 * @param {Iterable<string>} [params.attackTags] the hit's tags; a pool with a `passTag` the hit carries is passed by (empty when the shield rules are off)
 * @returns {object} every pool number the result and the update need; `damageAfterDR` is the slot-mode overwrite when
 *   the hit is a slot loss
 */
export function spendHpPools(targetActor, { damageAfterDR, typeBreakdown, slotMode, slotsToLose, hpPerBar, attackTags = [], healthFactor = 1 }) {
  const tb = targetActor.system?.attributes?.hp?.tempBars;
  let tbCount = Number(tb?.count) || 0;
  const tbHpPerSlot = Number(tb?.hpPerSlot) || 0;
  let tbCurrentSlotHp = Number(tb?.currentSlotHp) || (tbCount > 0 ? tbHpPerSlot : 0);
  const tbCountBefore = tbCount;
  const hasTempBars = tbCount > 0 && tbHpPerSlot > 0;
  // An element-limited pool (`element.<type>`) takes only damage of that element; the rest passes it by to the regular bars.
  const tbElement = hasTempBars && !slotMode ? normalizeElementTag(tb?.element) : '';
  let passedDamage = 0;
  let absorbableDamage = damageAfterDR;
  if (tbElement) {
    // `damageAfterDR` was already divided by the Health Bar factor, so the element's share is too
    absorbableDamage = Math.min(damageAfterDR, Math.floor(Object.entries(typeBreakdown)
      .filter(([dt]) => damageTypeToElement(dt) === tbElement)
      .reduce((sum, [, row]) => sum + (Number(row.final) || 0), 0) / healthFactor));
    passedDamage = damageAfterDR - absorbableDamage;
  }
  // A pool with a `passTag` (non-magic only: `kind.spell`) lets a hit carrying that tag go by whole, to the regular bars.
  const tbPassTag = hasTempBars && !slotMode ? String(tb?.passTag ?? '').trim() : '';
  if (tbPassTag && new Set(attackTags).has(tbPassTag)) {
    absorbableDamage = 0;
    passedDamage = damageAfterDR;
  }

  let tempBarsRemainingHp = 0;
  if (hasTempBars) {
    tempBarsRemainingHp = (tbCount - 1) * tbHpPerSlot + tbCurrentSlotHp;
  }

  // Slot-loss mode: the HP the lost slots hold. Temporary slots go first (the partly spent one first of all), then
  // regular bars; the normal pools pass below then removes exactly those slots.
  if (slotMode) {
    const tempSlots = hasTempBars ? Math.min(slotsToLose, tbCount) : 0;
    const tempHpAfter = tempSlots > 0 ? (tbCount - tempSlots) * tbHpPerSlot : tempBarsRemainingHp;
    damageAfterDR = (tempBarsRemainingHp - tempHpAfter) + (slotsToLose - tempSlots) * hpPerBar;
    absorbableDamage = damageAfterDR;
  }

  let tempBarsDamage = 0;
  let damagePenetrating = absorbableDamage;

  if (hasTempBars && damagePenetrating > 0) {
    if (damagePenetrating <= tempBarsRemainingHp) {
      tempBarsDamage = damagePenetrating;
      tempBarsRemainingHp -= damagePenetrating;
      damagePenetrating = 0;
    } else {
      tempBarsDamage = tempBarsRemainingHp;
      damagePenetrating -= tempBarsRemainingHp;
      tempBarsRemainingHp = 0;
    }

    if (tempBarsRemainingHp <= 0) {
      tbCount = 0;
      tbCurrentSlotHp = 0;
    } else {
      tbCount = Math.ceil(tempBarsRemainingHp / tbHpPerSlot);
      const rem = tempBarsRemainingHp % tbHpPerSlot;
      tbCurrentSlotHp = rem === 0 ? tbHpPerSlot : rem;
    }
  }
  damagePenetrating += passedDamage;

  // Deduct from legacy Temp HP point-for-point if any penetrating damage remains
  const currentTemp = Number(targetActor.system?.attributes?.hp?.temp) || 0;
  const currentHp = Number(targetActor.system?.attributes?.hp?.value) || 0;
  let legacyTempRemaining = Math.max(0, currentTemp - tempBarsDamage);
  let legacyTempDamage = 0;

  if (!hasTempBars && !slotMode && currentTemp > 0 && damagePenetrating > 0) {
    if (damagePenetrating <= currentTemp) {
      legacyTempDamage = damagePenetrating;
      legacyTempRemaining = currentTemp - damagePenetrating;
      damagePenetrating = 0;
    } else {
      legacyTempDamage = currentTemp;
      legacyTempRemaining = 0;
      damagePenetrating = damagePenetrating - currentTemp;
    }
  }

  const tempDamage = tempBarsDamage + legacyTempDamage;
  const tempRemaining = hasTempBars ? tempBarsRemainingHp : legacyTempRemaining;

  // Only remove full damage bars rounded down from regular HP. Excess damage is ignored.
  // The top slot a `topSlotAdd` row enlarges (12.43e): the first HP lost at full health are part of that slot
  const topSlotAdd = slotMode ? 0 : topSlotAddOf(targetActor);
  const bar = { hpPerBar, hpMax: Number(targetActor.system?.attributes?.hp?.max) || 0, topSlotAdd };
  const removed = topSlotAdd > 0
    ? slotsRemoved(currentHp, damagePenetrating, bar)
    : null;
  const barsRemoved = removed ? removed.slotsLost : Math.floor(damagePenetrating / hpPerBar);
  // Slots this hit took: the regular slots plus the temporary slots it emptied (Q164: lifesteal, reflection). A target
  // loses no more slots than it had left, however large the hit ("slots lost to this attack").
  const tempSlotsLost = hasTempBars ? Math.max(0, tbCountBefore - tbCount) : 0;
  const slotsLost = Math.min(barsRemoved, slotsStanding(currentHp, bar)) + tempSlotsLost;
  const slotsDealt = barsRemoved + tempSlotsLost; // what the hit was worth, the surplus included: the simulator's targeting reads it
  const damageToHp = removed ? removed.hpLost : barsRemoved * hpPerBar;
  const excessDamage = damagePenetrating - damageToHp;
  const actualDamage = tempDamage + damageToHp;

  const newHp = Math.max(0, currentHp - damageToHp);
  const isLethal = currentHp > 0 && newHp === 0;
  return {
    damageAfterDR, hasTempBars, hasTempBarsField: Boolean(tb), tbCount, tbHpPerSlot, tbCurrentSlotHp, tbElement,
    passedDamage, tempBarsRemainingHp, tempBarsDamage, tempDamage, tempRemaining,
    barsRemoved, slotsLost, slotsDealt, damageToHp, excessDamage, actualDamage, newHp, isLethal
  };
}

/**
 * The actor update for the pools after a hit, and the HP-pool snapshot for the undo record.
 * @param {Actor} targetActor
 * @param {object} pools `spendHpPools` output
 * @param {object} before `snapshotHpPools` taken before the write
 * @returns {{ actorUpdates: object, after: object }}
 */
export function hpPoolUpdates(targetActor, pools, before) {
  const { newHp, tempRemaining, hasTempBars, hasTempBarsField, tbCount, tbCurrentSlotHp, tbHpPerSlot } = pools;
  const actorUpdates = {
    'system.attributes.hp.value': newHp,
    'system.attributes.hp.temp': tempRemaining
  };
  if (hasTempBars || hasTempBarsField) {
    actorUpdates['system.attributes.hp.tempBars.count'] = tbCount;
    actorUpdates['system.attributes.hp.tempBars.currentSlotHp'] = tbCurrentSlotHp;
    if (tbCount === 0) {
      actorUpdates['system.attributes.hp.tempBars.source'] = '';
      actorUpdates['system.attributes.hp.tempBars.sourceUuid'] = '';
      actorUpdates['system.attributes.hp.tempBars.element'] = '';
      actorUpdates['system.attributes.hp.tempBars.passTag'] = '';
    }
  }
  const after = {
    hp: newHp,
    temp: tempRemaining,
    tempBars: before.tempBars
      ? {
        count: tbCount,
        currentSlotHp: tbCurrentSlotHp,
        hpPerSlot: tbHpPerSlot,
        source: tbCount === 0 ? '' : before.tempBars.source,
        sourceUuid: tbCount === 0 ? '' : before.tempBars.sourceUuid,
        element: tbCount === 0 ? '' : before.tempBars.element,
        passTag: tbCount === 0 ? '' : before.tempBars.passTag
      }
      : null
  };
  return { actorUpdates, after };
}

/**
 * The per-target record of a hit: the parts applied, the Amazing and Evade records, the breakdown lines and the
 * target's own roll context.
 * @param {object} p
 * @returns {{ damagePartsApplied: object[], amazingRecord: object|null, lines: object[], evadeRecord: object|null, perTargetContext: object|null }}
 */
export function perTargetRecord({ stageA, card, retargeted, factors, isCrit, typeBreakdown, dr, ignoreDR, antiPiercingDr, interruptDr, extraDrLabel, evade, amazing, floorImmune, amazingImmune, damageBuckets, healthBar = null }) {
  const { mult, evadeDouble, amazingOn, amazingFloor, slotMode, slotsToLose } = factors;
  const damagePartsApplied = Object.entries(damageBuckets).map(([type, amount]) => ({ type, amount: Number(amount) || 0 }));
  const amazingRecord = amazingOn ? { floorBonus: amazingFloor, immune: amazingImmune } : null;
  const lines = breakdownLines({
    stageA, multiplier: mult, isCrit: Boolean(isCrit), critAmount: critAmountOf(stageA.parts), typeBreakdown, dr, ignoreDR: ignoreDR && !antiPiercingDr,
    evade: evade && floorImmune ? { ...evade, floorImmune: true } : evade,
    amazing: amazingOn ? { ...amazingRecord, triggers: amazing.triggers, found: amazingNames(amazing.triggers) } : null
  });
  if (interruptDr > 0) lines.push({ stage: 'dr', text: `+${interruptDr} DR${extraDrLabel ? ` (${String(extraDrLabel).slice(0, 40)})` : ''}` });
  const scaleFactor = healthBar?.scale ?? healthBar?.factor ?? 1;
  if (healthBar && scaleFactor > 1 && !slotMode) lines.push({ stage: 'dr', text: `Health Bars ×${scaleFactor}${healthBar.source ? ` (${String(healthBar.source).slice(0, 40)})` : ''}` });
  if (healthBar && healthBar.scale !== undefined && !slotMode) lines.push({ stage: 'dr', text: `Health Bar slots +${healthBar.add} HP${healthBar.addSource ? ` (${String(healthBar.addSource).slice(0, 40)})` : ''}` });
  if (slotMode) lines.push({ stage: 'crit', text: `Lost ${slotsToLose} Health Bar slot${slotsToLose === 1 ? '' : 's'}` });
  const evadeRecord = evade ? { messageId: evade.messageId ?? null, outcome: evade.outcome, multiplier: evade.multiplier, floorBonus: evadeDouble === 2 ? 0 : Number(evade.floorBonus) || 0, double: evade.double === true, ignored: Boolean(evade.ignored), rolls: evade.rolls ?? 1 } : null;
  // This target's context: its subject.* tags, the button's crit, and the rows that went into its numbers (frozen
  // rows named on the card, plus the target rows that matched).
  const perTargetContext = retargeted
    ? { ...serializeRollContext(retargeted), appliedRowKeys: [...new Set([...card.appliedRowKeys, ...stageA.matchedRowKeys])] }
    : null;
  return { damagePartsApplied, amazingRecord, lines, evadeRecord, perTargetContext };
}

/**
 * What a plain typed amount would do to a target's Health, worked out by the same stages as the real application
 * (`COGDamage.applyDamageToTarget`) and written nowhere. For a caller that must know before the damage lands.
 * @param {Actor} targetActor
 * @param {{ amount: number, damageType: string, rollContext?: object|null, ignoreDR?: boolean }} hit
 * @returns {object} the pools of `spendHpPools`
 */
export function previewDamage(targetActor, { amount, damageType, rollContext = null, ignoreDR = false }) {
  const factors = hitFactors({ multiplier: 1, evade: null, amazing: null, isCrit: false, slotLoss: 0 });
  const { attackTags, defenseContext } = targetDamageContexts({
    targetActor, attackerActor: null, rollContext, isCrit: false, amazingOn: false, targetRows: null, clickTargets: null, parts: null
  });
  const { damageBuckets } = damageBucketsFor({ parts: [], slotMode: false, typedDamage: null, damageType, rawDamage: amount });
  const types = typeEntriesFor(targetActor, { damageBuckets, factors, defenseContext });
  addDamageTaken(types.entries, types.damageTaken);
  const { dr } = totalDrFor(targetActor, { ignoreDR, slotMode: false, extraDr: 0, conditionalDr: types.conditionalDr, conditionalDrFactor: types.conditionalDrFactor });
  const { typeBreakdown, totalAdjustedRaw } = spendDr(types.entries, dr);
  return spendHpPools(targetActor, {
    damageAfterDR: Math.floor(totalAdjustedRaw / types.healthBar.factor), typeBreakdown, slotMode: false, slotsToLose: 0,
    hpPerBar: getHpPerBar(targetActor), attackTags, healthFactor: types.healthBar.factor
  });
}
