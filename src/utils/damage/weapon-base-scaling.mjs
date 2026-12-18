/**
 * The pure part of a weapon attack's base damage: the Skill's Base Damage merged with the weapon's override, grown by
 * the Rank breaks reached. The damage roll (`getAttackDamageParts`) and the weapon builder's Rank readout both call this,
 * so the readout is what the engine rolls.
 */
import { mergeBaseDamage, normalizeBaseDamage, baseDamageStat, weaponDamageTypes, damageTypeOfList } from './base-damage.mjs';
import { resolveReachedRankBreaks } from '../skill/rank-breaks.mjs';

/**
 * @param {object} args
 * @param {object|null} args.skill The matching Skill's `system`, or null when none applies.
 * @param {object} [args.weapon] The weapon's `system`.
 * @param {number} args.rank The Rank the Skill is used at.
 *   Read from the Skill's and the weapon's own reached breaks. A Skill break's `damageType` changes the attack's type unless
 *   the weapon names its own; a weapon break's always does.
 * @param {string} [args.damageTypePick] The damage type picked out of the weapon's `damageTypes` list; the first listed when none or not listed.
 * @returns {{ base: object, dice: string, stat: string, damageType: string, damageTypes: string[],
 *   offSize: { dice: string, rank: number }[], rankDieGrants: number }}
 *   `dice` is the base pool after same-size upgrade dice merged; `offSize` are upgrade dice of another size (their own
 *   parts); `rankDieGrants` counts the Rank damage dice the reached breaks grant.
 */
export function scaleWeaponBase({ skill = null, weapon = {}, rank = 0, damageTypePick = '' }) {
  const sys = weapon || {};
  const base = mergeBaseDamage(skill?.baseDamage, sys.baseDamage);
  let upgradedDice = '';
  let rankDieGrants = 0;
  // A list of types makes the base type the one this roll picked (the first listed when nobody picked); its own `damageType` is then moot
  const damageTypes = weaponDamageTypes(skill?.baseDamage, sys.baseDamage);
  let damageType = damageTypeOfList(damageTypes, damageTypePick, base.damageType || '');
  const offSize = [];
  const dm = rank >= 1 ? base.dice.match(/(\d+)d(\d+)/i) : null;
  if (dm) {
    let count = parseInt(dm[1], 10);
    const sides = parseInt(dm[2], 10);
    // The Skill's breaks and the weapon's own are both reached at the Rank the weapon is used at, and add up.
    const ownType = damageTypes.length ? '' : normalizeBaseDamage(sys.baseDamage).damageType;
    const reached = [skill, sys].filter(source => source?.rankBreaks).map(source => resolveReachedRankBreaks(source, rank));
    for (const t of reached.flatMap(r => r.reachedTiers)) {
      const data = t.tier;
      if (data.damageDice) {
        const cleanDice = data.damageDice.replace(/^\+/, '').trim();
        const mDice = cleanDice.match(/^(\d+)d(\d+)$/i);
        if (mDice && parseInt(mDice[2], 10) === sides) count += parseInt(mDice[1], 10);
        // Book: rank upgrades add base damage dice. A die of another size cannot merge into the base pool, so it
        // rolls as its own part instead of being dropped.
        else if (cleanDice) offSize.push({ dice: cleanDice, rank: t.rank });
      }
      if (data.rankDamageDice) rankDieGrants += Number(data.rankDamageDice) || 0;
    }
    // As on a Skill's own attack: the count mods first, then the largest multiplier.
    const countMod = reached.reduce((n, r) => n + r.baseDiceCountMod, 0);
    const multiplier = Math.max(1, ...reached.map(r => r.baseDiceMultiplier || 1));
    upgradedDice = `${Math.max(0, count + countMod) * multiplier}d${sides}`;
    const skillType = skill?.rankBreaks ? reached[0].damageType : '';
    const weaponType = sys.rankBreaks ? reached.at(-1).damageType : '';
    damageType = weaponType || ownType || skillType || damageType;
  }
  return {
    base,
    dice: upgradedDice || base.dice,
    stat: baseDamageStat(base, skill?.stat),
    damageType,
    damageTypes,
    offSize,
    rankDieGrants
  };
}
