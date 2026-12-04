/**
 * src/data/workbench/parts/own-dice.mjs
 * "Heavier head": the weapon's own dice (`baseDamage.dice`), the existing override of its Skill's dice. Any override, however
 * it was set, is found and draws the heavier head. Its blanks are the dice and the damage type (`baseDamage.damageType`; blank keeps the
 * Skill's), so "2d6 Fire" is made beside the sentence, and a type of its own draws that element's mark.
 */
import { registerWorkbenchPart } from '../registry.mjs';
import { damageMark } from './elements.mjs';

/** The path of the weapon's damage sentence (the describer writes it at the damage block). */
const DAMAGE_LINE = 'system.baseDamage';

/** The dice the override starts with; the part's blank edits it. */
const OWN_DICE_START = '1d8';

registerWorkbenchPart({
  id: 'own-dice',
  group: 'shape',
  createTypes: ['weapon'],
  labelKey: 'COG.Workbench.Part.OwnDice.Label',
  hintKey: 'COG.Workbench.Part.OwnDice.Hint',
  slot: 'strike',
  nameWordKey: 'COG.Workbench.NameWord.OwnDice',
  blanks: ['dice', 'damageType'],
  // The weapon's damage sentence carries the same two blanks, whether or not the override is set yet.
  lineBlanks: [{ line: DAMAGE_LINE, key: 'dice' }, { line: DAMAGE_LINE, key: 'damageType' }],
  add: () => ({ 'system.baseDamage.dice': OWN_DICE_START }),
  // Found at the weapon's damage block, so its two blanks (dice, damage type) are fields of it.
  // A damage type of its own draws that element's mark on the head (the part has no mark otherwise: the Skill's type is not drawn).
  find: (system) => {
    if (!String(system?.baseDamage?.dice ?? '').trim()) return [];
    const type = String(system?.baseDamage?.damageType ?? '').trim();
    return [{ path: 'system.baseDamage', ...(type ? { mark: damageMark(type) } : {}) }];
  },
  remove: () => ({ 'system.baseDamage.dice': '' })
});
