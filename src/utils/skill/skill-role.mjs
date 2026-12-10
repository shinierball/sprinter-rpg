/**
 * src/utils/skill/skill-role.mjs
 * What a Skill does, in one place: the three predicates the item check's kinds read, and the fields a role writes.
 */
import { WEAPON_SKILL_TAG } from '../../data/tag-vocabulary.mjs';
import { SKILL_GROUP_TAGS, SKILL_ROLE_TAGS } from '../tag/tag-mechanics.mjs';

/** The roles a Skill is set up as. */
export const SKILL_ROLES = Object.freeze(['weapon', 'attack', 'check', 'passive', 'technique']);
/** The check types a `check` role offers (the Workbench's Check select) and keeps when the draft already has one. */
export const SKILL_CHECK_TYPES = Object.freeze(['skill', 'statOnly', 'opposed', 'tool']);
const CHECK_ROLE_TYPES = new Set(SKILL_CHECK_TYPES);
const DEFAULT_CHECK_TYPE = 'skill';

const tagsOf = (system) => (Array.isArray(system?.tags) ? system.tags : []);
/** @returns {boolean} the Skill or spell makes an attack roll */
export const rollsAttack = (system) => system?.isAttack === true || system?.checkType === 'attack';

/** @returns {boolean} a technique adds an effect to another attack */
export function isTechniqueSystem(system) {
  return system?.isTechnique === true;
}

/** @returns {boolean} a weapon Skill rolls an attack and carries the weapon Skill tag (a passive Skill with every group tag is not one) */
export function isWeaponSkillSystem(system) {
  return tagsOf(system).includes(WEAPON_SKILL_TAG) && rollsAttack(system);
}

/** @returns {boolean} an attack Skill rolls an attack and is not a technique */
export function isAttackSkillSystem(system) {
  return !isTechniqueSystem(system) && rollsAttack(system);
}

/**
 * The role a Skill's fields say it is, read in one order: a technique first (it may also roll an attack with the weapon tag), then a
 * weapon Skill, an attack Skill, a passive Skill, and any other check.
 * @param {object} [system] a Skill's `system`
 * @returns {'technique'|'weapon'|'attack'|'passive'|'check'}
 */
export function skillRoleOf(system) {
  if (isTechniqueSystem(system)) return 'technique';
  if (isWeaponSkillSystem(system)) return 'weapon';
  if (isAttackSkillSystem(system)) return 'attack';
  return system?.checkType === 'passive' ? 'passive' : 'check';
}

/**
 * The fields a role writes on a Skill's `system` (its own fields only). The draft's other tags are kept; the role tags
 * the role does not carry are removed.
 * @param {string} role one of `SKILL_ROLES`
 * @param {object} [system] the draft's `system`
 * @returns {object} fields to spread into `system`
 */
export function skillRoleFields(role, system) {
  const rest = tagsOf(system).filter((tag) => tag !== WEAPON_SKILL_TAG && tag !== SKILL_ROLE_TAGS.attack);
  const attackTags = (extra) => [SKILL_GROUP_TAGS.combat, SKILL_ROLE_TAGS.attack, ...extra, ...rest.filter((tag) => tag !== SKILL_GROUP_TAGS.combat)];
  switch (role) {
    case 'weapon':
      return { checkType: 'attack', isAttack: true, hasDamage: true, isTechnique: false, tags: attackTags([WEAPON_SKILL_TAG]) };
    case 'attack':
      return { checkType: 'attack', isAttack: true, hasDamage: true, isTechnique: false, tags: attackTags([]) };
    case 'passive':
      return { checkType: 'passive', isAttack: false, isTechnique: false, tags: rest };
    case 'technique':
      return {
        checkType: 'passive', isTechnique: true, isAttack: false, hasDamage: false,
        techniqueConfig: { isDamageEffect: true }, tags: rest
      };
    default:
      return {
        checkType: CHECK_ROLE_TYPES.has(system?.checkType) ? system.checkType : DEFAULT_CHECK_TYPE,
        isAttack: false, isTechnique: false, tags: rest
      };
  }
}
