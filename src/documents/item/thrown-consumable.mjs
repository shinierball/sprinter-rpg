/**
 * A thrown explosive is an Area Attack made with a gear weapon (core pp. 83, 183, 200), and the throw uses the explosive up:
 * one Attack with a weapon tagged `usage.consumable` spends one unit of it hit or miss, once the card has posted. None left
 * asks a Rule Break, never a block. A weapon that names ammunition of its own spends that ammunition instead (never both).
 * A thrown unit leaves no used form behind (12.43m, Question 4982 a).
 */
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { itemUsage } from '../../utils/tag/tag-mechanics.mjs';
import { isWeaponGear } from '../../utils/gear/wield-mode.mjs';
import { spendConsumableUnit } from '../actor/used-items.mjs';
import { takesAmmunition } from './ammunition.mjs';
import { gateHeldUnits } from '../actor/contingency-hold.mjs';

const TEXT = Object.freeze({
  'COG.ThrownUnit.GateTitle': 'None Left',
  'COG.ThrownUnit.GateMessage': 'No {name} left. Throw anyway as a Rule Break?'
});
const thrownText = langText(TEXT);

/**
 * Whether an Attack with this item spends one unit of the item itself: a gear weapon whose own tags make it a consumable.
 * @param {object} attackItem the gear weapon (or the Skill used alone, which never spends)
 * @param {object|null} [hitSkill] the Skill the weapon is rolled with
 * @returns {{ spends: boolean, quantity: number }}
 */
function thrownUnitGate(attackItem, hitSkill = null) {
  const spends = attackItem?.type === 'gear'
    && isWeaponGear(attackItem)
    && itemUsage(attackItem) === 'consumable'
    && !takesAmmunition(attackItem, hitSkill);
  return { spends, quantity: Math.max(0, Math.floor(Number(attackItem?.system?.quantity) || 0)) };
}

/**
 * The gate of an Attack with a thrown consumable weapon. Asks a Rule Break when none is left; nothing is spent here:
 * `commit` spends the unit, and the caller runs it after the card has posted.
 * @param {object} actor the attacker
 * @param {object} attackItem the gear weapon, or the Skill used alone
 * @param {object|null} hitSkill
 * @param {{ options?: object }} [params] the attack's options (`ruleBreak`, `interactive`)
 * @returns {Promise<{ proceed: boolean, flags: object, commit: () => Promise<void> }>}
 */
export async function gateThrownUnit(actor, attackItem, hitSkill, { options = {} } = {}) {
  const none = { proceed: true, flags: {}, commit: async () => {} };
  const { spends, quantity } = thrownUnitGate(attackItem, hitSkill);
  if (!spends) return none;
  let flags;
  if (quantity < 1) {
    const verdict = await confirmRuleBreak({
      title: thrownText('COG.ThrownUnit.GateTitle'),
      message: thrownText('COG.ThrownUnit.GateMessage', { name: attackItem.name || actor?.name || '' }),
      options
    });
    if (!verdict.confirmed) return { ...none, proceed: false };
    flags = { ruleBreak: true };
  } else {
    // A unit a Contingency holds back asks its own Rule Break.
    const held = await gateHeldUnits(actor, attackItem, { spend: { spends: 'quantity', have: quantity }, options });
    if (!held.proceed) return { ...none, proceed: false };
    flags = { ...held.flags };
  }
  // At none left the Rule Break throw spends nothing (the stack is already gone or at zero).
  const commit = quantity < 1 ? async () => {} : () => spendConsumableUnit(attackItem, actor, { quantity, units: 1, leaveForm: false });
  return { proceed: true, flags, commit };
}
