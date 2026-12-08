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
 * - A ward (`offers.resistance`, a damage type) is appended to the aura's `grantedResistances`, once: a second of the same type
 *   writes nothing and the status line says so.
 * - A condition chip is not taken: an aura has no condition list, its Affects filter (allies, enemies, both) is its only limit.
 */
import { BONUS_DAMAGE_START_DICE } from './parts/elements.mjs';

/**
 * The drop hook for an aura kept under `system.<root>`: `'aura'` on gear (a weapon's aura), `'area'` on a spell or Skill. The same
 * offers give the same updates under either root.
 * @param {'aura'|'area'} root
 * @returns {(system: object, part: object) => { update: object, key: string, data: object }|null} `system` is the draft's `system`, `part`
 *   the dropped part; `key` and `data` are the lang key and values of the status line
 */
export function auraDropAt(root) {
  const at = (key) => `system.${root}.${key}`;
  return (system, part) => dropOnAura(system?.[root] && typeof system[root] === 'object' ? system[root] : {}, part, at);
}

function dropOnAura(block, part, at) {
  if (part?.conditionTag) return { update: {}, key: 'COG.Workbench.Aura.NoCondition', data: {} };
  const { damageType, debuff, attackBonus, resistance } = part?.offers ?? {};
  if (damageType) {
    const before = block.hasPeriodicDamage ? String(block.periodicDamageType ?? '') : '';
    return {
      update: {
        [at('hasPeriodicDamage')]: true,
        [at('periodicDamageType')]: damageType,
        [at('periodicDamageFormula')]: String(block.periodicDamageFormula ?? '').trim() || BONUS_DAMAGE_START_DICE
      },
      key: before && before !== damageType ? 'COG.Workbench.Aura.PeriodicReplaced' : 'COG.Workbench.Aura.Periodic',
      data: { type: damageType, before }
    };
  }
  if (debuff?.id) {
    const list = Array.isArray(block.inflictedDebuffs) ? block.inflictedDebuffs : [];
    return {
      update: { [at('inflictedDebuffs')]: list.includes(debuff.id) ? [...list] : [...list, debuff.id] },
      key: 'COG.Workbench.Aura.Inflicts',
      data: { name: debuff.name ?? debuff.id }
    };
  }
  if (Number(attackBonus)) {
    const widen = block.targetFilter === 'enemies';
    return {
      update: { [at('attackBonus')]: Number(attackBonus), ...(widen ? { [at('targetFilter')]: 'both' } : {}) },
      key: widen ? 'COG.Workbench.Aura.AttackBonusWidened' : 'COG.Workbench.Aura.AttackBonus',
      data: { bonus: Number(attackBonus) }
    };
  }
  if (resistance) {
    const list = Array.isArray(block.grantedResistances) ? block.grantedResistances : [];
    if (list.includes(resistance)) return { update: {}, key: 'COG.Workbench.Aura.ResistsAlready', data: { type: resistance } };
    return { update: { [at('grantedResistances')]: [...list, resistance] }, key: 'COG.Workbench.Aura.Resists', data: { type: resistance } };
  }
  return null;
}
