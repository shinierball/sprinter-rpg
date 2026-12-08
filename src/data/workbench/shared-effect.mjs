/**
 * src/data/workbench/shared-effect.mjs
 * What a buff draft and a debuff draft have in common, for their kinds' suggested names (10.60 section 9): whether a part could have
 * written anything yet. Pure.
 */
import { ROW_ARRAYS } from '../../utils/row-kinds/registry.mjs';

/**
 * Whether the draft carries a stat or Skill grant, a modifier row or a limb change.
 * @param {object} system the draft's `system`
 * @returns {boolean}
 */
export function hasSharedEffect(system) {
  const grants = Array.isArray(system?.grants) && system.grants.length > 0;
  const rows = Object.keys(ROW_ARRAYS).some((key) => Array.isArray(system?.[key]) && system[key].length > 0);
  const limbs = Object.values(system?.limbModifiers ?? {}).some((value) => Number(value) !== 0);
  return grants || rows || limbs;
}
