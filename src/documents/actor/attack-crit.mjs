/**
 * The Critical Hit multiplier an attack rolls with, in one place: the damage roll, the sheet's attack row and the PDF
 * line all read it from here (a second calculation printed numbers the roll did not use).
 */

import { DEFAULT_CRIT_MULTIPLIER, configuredCritMultiplier } from './actor-constants.mjs';
import { resolveReachedRankBreaks } from '../../utils/skill/rank-breaks.mjs';
import { actingRank, upgradeRankOf } from '../../utils/skill/rank-source.mjs';
import { CRIT_UPGRADE_RANK_HIGH, CRIT_UPGRADE_RANK_LOW } from '../../utils/skill/rank-limits.mjs';

/**
 * How many times a Critical Hit rolls the base dice, and the Rank that set it: the attack's own field, a reached Rank
 * break's, else the matched Skill's Rank 15 or Rank 5 field (only while nothing else raised it above the default 2).
 *
 * @param {object} attackItem the weapon, attack or Skill being rolled
 * @param {object} [matchedSkill] the Skill the attack rolls with
 * @returns {{multiplier: number, rank: number}} `rank` is 0 when no Rank set the multiplier
 */
export function attackCrit(attackItem, matchedSkill) {
  let multiplier = configuredCritMultiplier(attackItem?.system?.critMultiplier) || DEFAULT_CRIT_MULTIPLIER;
  let rank = 0;
  if (!matchedSkill) return { multiplier, rank };
  const skillRank = actingRank(matchedSkill);
  // A gear weapon's own breaks are judged at the Rank of the Skill it is used with; the larger multiplier counts.
  const sources = attackItem?.type === 'gear' ? [matchedSkill, attackItem] : [matchedSkill];
  for (const reachedBreaks of sources.map(source => resolveReachedRankBreaks(source, skillRank))) {
    if (reachedBreaks.critMultiplier > 1 && (rank === 0 || reachedBreaks.critMultiplier > multiplier)) {
      multiplier = reachedBreaks.critMultiplier;
      rank = reachedBreaks.critRank;
    }
  }
  const upgradeHigh = configuredCritMultiplier(matchedSkill.system?.critMultiplierR15);
  const upgradeLow = configuredCritMultiplier(matchedSkill.system?.critMultiplierR5);
  if (upgradeHigh && upgradeRankOf(matchedSkill, skillRank) >= CRIT_UPGRADE_RANK_HIGH && multiplier === DEFAULT_CRIT_MULTIPLIER) {
    multiplier = upgradeHigh;
    rank = CRIT_UPGRADE_RANK_HIGH;
  } else if (upgradeLow && skillRank >= CRIT_UPGRADE_RANK_LOW && multiplier === DEFAULT_CRIT_MULTIPLIER) {
    multiplier = upgradeLow;
    rank = CRIT_UPGRADE_RANK_LOW;
  }
  return { multiplier, rank };
}

/** The row's "4x Crit (R5)" text: shown only above the default 2, the Rank only when one set it. */
export function critEffectLabel({ multiplier, rank }) {
  if (multiplier <= DEFAULT_CRIT_MULTIPLIER) return '';
  return rank ? `${multiplier}x Crit (R${rank})` : `${multiplier}x Crit`;
}
