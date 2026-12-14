/**
 * src/utils/item-check/item-kinds.mjs
 * Which rule kinds apply to an item, from its type, flags and tags. A kind is not a document type: a weapon is gear
 * with a held slot, a technique is a skill, an attack spell is a spell that rolls an attack.
 */
import { isWeaponGear } from '../gear/wield-mode.mjs';
import { USAGE_KINDS } from '../tag/tag-mechanics.mjs';
import { isBlueprintLootType, isRecipeBookType } from '../../models/items/loot-model.mjs';
import { isAttackSkillSystem, isTechniqueSystem, isWeaponSkillSystem } from '../skill/skill-role.mjs';

// A scroll is used up and a wand spends charges, so both are consumables to the check.
const CONSUMABLE_LOOT_TYPES = new Set(['consumable', 'potion', 'scroll', 'wand']);

/**
 * @param {{ type?: string, system?: object }} item
 * @returns {string[]} the kinds whose rules run, `*` first
 */
export function itemKindsOf(item) {
  const sys = item?.system ?? {};
  const tags = Array.isArray(sys.tags) ? sys.tags : [];
  const kinds = ['*'];
  switch (item?.type) {
    case 'attack':
      kinds.push('weapon');
      break;
    case 'gear':
      if (isWeaponGear(item)) kinds.push('weapon');
      kinds.push('gear');
      if (tags.includes(USAGE_KINDS.consumable)) kinds.push('consumable');
      break;
    case 'loot':
      if (CONSUMABLE_LOOT_TYPES.has(String(sys.lootType || 'consumable').toLowerCase().trim())) kinds.push('consumable');
      if (String(sys.lootType ?? '').toLowerCase().trim() === 'wand') kinds.push('wand');
      if (isBlueprintLootType(sys.lootType)) kinds.push('blueprint');
      if (isRecipeBookType(sys.lootType)) kinds.push('recipeBook');
      break;
    case 'skill':
      if (isTechniqueSystem(sys)) kinds.push('technique');
      // A weapon Skill is one that rolls an attack; a passive Skill that carries every skill group is not one.
      if (isWeaponSkillSystem(sys)) kinds.push('weaponSkill');
      else if (isAttackSkillSystem(sys)) kinds.push('attackSkill');
      break;
    case 'spell':
      if (sys.checkType === 'attack') kinds.push('attackSpell');
      break;
    case 'buff':
    case 'debuff':
      kinds.push(item.type);
      break;
    case 'race':
    case 'class':
    case 'deity':
    case 'patron':
    case 'achievement':
      kinds.push(item.type);
      break;
    case 'space_upgrade':
      kinds.push('spaceUpgrade');
      break;
    default:
  }
  return kinds;
}
