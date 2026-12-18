/**
 * One hit on a simulated combatant (8.5.4): the live `applyDamageToTarget` order through the same pure functions of
 * `damage-math`, on a view of the sim actor that answers `getDamageReduction` from the matchup table. The caller rolled the
 * parts; this decides what the target loses and writes the Health pools back onto the sim actor.
 */
import { hitFactors, damageBucketsFor, typeEntriesFor, addDamageTaken, totalDrFor, spendDr, spendHpPools } from '../../documents/actor/damage-math.mjs';
import { dyingHitTicks } from '../../documents/actor/dying.mjs';
import { resolveTargetParts } from '../damage/per-target-damage.mjs';
import { cardPartOf } from '../damage/damage-parts.mjs';

/** What a damage type meets on a target with no matchup row: nothing. */
const NO_REDUCTION = Object.freeze({
  percent: 0, flat: 0, flatAll: 0, dr: 0, rounding: 'up', isResistant: false, isImmune: false, vulnerable: false, vulnerableBy: 1, suppressDr: false,
  hbFactor: 1, drFactor: 1, hbAdd: 0, extra: 0, sources: []
});

/**
 * The view of a sim actor the damage maths reads: the schema paths, no items (the Anti-Piercing DR is the snapshot's
 * number, E9), and the reductions the matchup stored.
 */
function targetView(target, matchup) {
  return { type: target.type, system: target.system, items: [], getDamageReduction: (dt) => matchup?.reductions?.[dt] ?? NO_REDUCTION };
}

/**
 * Apply one hit.
 * @param {object} p
 * @param {import('./sim-shape.mjs').SimActor} p.target the sim actor; its Health pools are written
 * @param {object|null} p.matchup the `SimMatchup` of this attack against the target (reductions, per-target rows, tags)
 * @param {object[]} p.parts the evaluated damage parts (`rollParts`); a Critical Hit's extra parts are included by the caller
 * @param {boolean} [p.isCrit]
 * @param {boolean} [p.ignoreDR] Armor-Piercing: only Anti-Piercing gear DR counts
 * @param {{ multiplier: number, floorBonus: number, double: boolean }|null} [p.evade] the target's Evade (`classifyEvade`'s damageMultiplier, floorBonus, double)
 * @param {{ floorBonus: number }|null} [p.amazing] an Amazing Success on the attack: the Floor joins the damage (pp. 79-80)
 * @param {number} [p.extraDr] a Catcher's DR against this hit
 * @returns {{ typeBreakdown: object, typedDamage: Record<string, number>, slotsLost: number, slotsDealt: number, hpLost: number, excess: number, actualDamage: number, damageAfterDR: number, dr: number, isLethal: boolean, ticksDying: boolean, rawTotal: number }}
 */
export function resolveHit({ target, matchup = null, parts, isCrit = false, ignoreDR = false, evade = null, amazing = null, extraDr = 0 }) {
  const view = targetView(target, matchup);
  const factors = hitFactors({ multiplier: 1, evade, amazing, isCrit, slotLoss: 0 });
  const tags = (isCrit ? matchup?.critTags : matchup?.tags) ?? [];
  const stageA = resolveTargetParts({ parts: parts.map(cardPartOf), targetRows: matchup?.targetRows ?? [], tags });
  const { damageBuckets } = damageBucketsFor({ parts: stageA.parts, slotMode: false, typedDamage: null, damageType: '', rawDamage: 0 });
  const types = typeEntriesFor(view, { damageBuckets, factors, defenseContext: null });
  addDamageTaken(types.entries, types.damageTaken);
  const { dr } = totalDrFor(view, {
    ignoreDR, slotMode: false, extraDr, conditionalDr: types.conditionalDr, conditionalDrFactor: types.conditionalDrFactor, antiPiercingDr: target.antiPiercingDr
  });
  const spent = spendDr(types.entries, dr);
  const pools = spendHpPools(view, {
    damageAfterDR: Math.floor(spent.totalAdjustedRaw / types.healthBar.factor), typeBreakdown: spent.typeBreakdown, slotMode: false, slotsToLose: 0,
    hpPerBar: view.system.attributes.hp.hpPerBar, attackTags: matchup?.attackTags ?? [], healthFactor: types.healthBar.factor
  });
  const hp = target.system.attributes.hp;
  hp.value = pools.newHp;
  hp.temp = pools.tempRemaining;
  if (pools.hasTempBars || pools.hasTempBarsField) {
    hp.tempBars.count = pools.tbCount;
    hp.tempBars.currentSlotHp = pools.tbCurrentSlotHp;
  }
  return {
    typeBreakdown: spent.typeBreakdown, typedDamage: damageBuckets,
    slotsLost: pools.slotsLost, slotsDealt: pools.slotsDealt, hpLost: pools.damageToHp, excess: pools.excessDamage, actualDamage: pools.actualDamage,
    damageAfterDR: pools.damageAfterDR, dr, isLethal: pools.isLethal, rawTotal: spent.rawTotal,
    ticksDying: dyingHitTicks({ slotMode: false, damage: spent.totalAdjustedRaw, pools })
  };
}
