/**
 * src/data/workbench/weapon-draw.mjs
 * What the weapon kind and the attack kind share: an attack stores hands, tags and Base Damage as a weapon does, so both read the draft
 * the same way. Kept apart from the kind files so a kind file registers only its own kind. Pure.
 */
import { REACH_TAGS } from '../rules/attack-situation-rules.mjs';
import { ONE_HANDED } from '../../utils/gear/wield-mode.mjs';

/** The path the describer writes the weapon's damage line at: a weapon with none of its own is given the Skill's damage line here. */
const DAMAGE_PATH = 'system.baseDamage';

/**
 * What the draft says that changes the drawing: a longer grip, a longer reach, a heavier head. The attack kind reads the same fields
 * (an attack stores `wieldMode`, tags and `baseDamage` as a weapon does), so it calls this function.
 * @param {object} system the draft's `system`
 * @returns {{ twoHanded: boolean, reach: boolean, heavy: boolean }}
 */
export function weaponDrawOptions(system) {
  const tags = Array.isArray(system?.tags) ? system.tags : [];
  const wield = typeof system?.wieldMode === 'string' && system.wieldMode ? system.wieldMode : ONE_HANDED;
  return {
    twoHanded: wield !== ONE_HANDED,
    reach: REACH_TAGS.some((tag) => tags.includes(tag)),
    // Any dice override, however it was set, draws the heavier head.
    heavy: Boolean(String(system?.baseDamage?.dice ?? '').trim())
  };
}

/**
 * What the weapon's Skill rolls, shown as the damage line when the weapon has none of its own. An attack rolls its Skill's damage the
 * same way, so the attack kind calls this function.
 * @param {object} context the window's context (`readout` holds the describer's lines)
 * @param {Function} text the localiser, `(key, data) => string`
 * @returns {object[]}
 */
export function weaponLines(context, text) {
  const skillDamage = (context.readout ?? []).find((line) => line.text)?.text ?? '';
  if (!skillDamage) return [];
  return [{ text: text('COG.Workbench.Sentences.SkillDamage', { text: skillDamage }), badge: 'DAMAGE', kind: 'damage', rowPath: DAMAGE_PATH }];
}
