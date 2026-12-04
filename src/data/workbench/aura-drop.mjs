/**
 * src/data/workbench/aura-drop.mjs
 * What a part dropped on the aura's sentences does (design 10.53, the aura part). It is the aura part's `drop` hook: pure, it
 * reads the dropped part's `offers` and the draft's `system`, and returns the update and the line the status bar says, or null
 * when the aura takes nothing from that part (the window then adds the part as it would anywhere else).
 * - An element (`offers.damageType`) gives the aura periodic damage of that type. An aura has one periodic damage type, so a
 *   second element replaces the first, and the status line says so (nothing is refused).
 * - A debuff (`offers.debuff`) becomes one of the aura's `inflictedDebuffs`.
 * - A gem (`offers.attackBonus`) sets the aura's `attackBonus`. The engine gives that bonus to allies inside the aura only
 *   (`auraEffectsOf(...).friendly`, applied as a buff by `enterAlly`), and an aura that affects enemies alone has no allies in it,
 *   so the filter widens to both; hostile effects still land on enemies whatever it says (`computeAuraMembers`).
 * - A condition chip is not taken: an aura has no condition list, its Affects filter (allies, enemies, both) is its only limit.
 */
import { auraConfigOf } from '../../utils/area/aura-config.mjs';
import { BONUS_DAMAGE_START_DICE } from './parts/elements.mjs';

/**
 * @param {object} system the draft's `system`
 * @param {object} part the dropped part
 * @returns {{ update: object, key: string, data: object }|null} `key` and `data` are the lang key and values of the status line
 */
export function auraDrop(system, part) {
  const block = auraConfigOf({ type: 'gear', system });
  if (part?.conditionTag) return { update: {}, key: 'COG.Workbench.Aura.NoCondition', data: {} };
  const { damageType, debuff, attackBonus } = part?.offers ?? {};
  if (damageType) {
    const before = block.hasPeriodicDamage ? String(block.periodicDamageType ?? '') : '';
    return {
      update: {
        'system.aura.hasPeriodicDamage': true,
        'system.aura.periodicDamageType': damageType,
        'system.aura.periodicDamageFormula': String(block.periodicDamageFormula ?? '').trim() || BONUS_DAMAGE_START_DICE
      },
      key: before && before !== damageType ? 'COG.Workbench.Aura.PeriodicReplaced' : 'COG.Workbench.Aura.Periodic',
      data: { type: damageType, before }
    };
  }
  if (debuff?.id) {
    const list = Array.isArray(block.inflictedDebuffs) ? block.inflictedDebuffs : [];
    return {
      update: { 'system.aura.inflictedDebuffs': list.includes(debuff.id) ? [...list] : [...list, debuff.id] },
      key: 'COG.Workbench.Aura.Inflicts',
      data: { name: debuff.name ?? debuff.id }
    };
  }
  if (Number(attackBonus)) {
    const widen = block.targetFilter === 'enemies';
    return {
      update: { 'system.aura.attackBonus': Number(attackBonus), ...(widen ? { 'system.aura.targetFilter': 'both' } : {}) },
      key: widen ? 'COG.Workbench.Aura.AttackBonusWidened' : 'COG.Workbench.Aura.AttackBonus',
      data: { bonus: Number(attackBonus) }
    };
  }
  return null;
}
