/**
 * src/data/item-setup/kinds/skill.mjs
 * The Skill's picker tile. Its questions are its Workbench: the essentials page under Question 3902 (a) is retired, and
 * `workbenchTypeFor` in the setup window routes the tile to the Skill Workbench (`src/data/workbench/kinds/skill.mjs`).
 * `toSpec(answers)` still maps the answers a Skill is made from to its spec (`skillRoleFields` writes the role's fields).
 */
import { normalizeBaseDamage } from '../../../utils/damage/base-damage.mjs';
import { SKILL_ROLES, skillRoleFields } from '../../../utils/skill/skill-role.mjs';
import { starterWeaponSkillFields } from '../../../utils/skill/starter-weapon-skill.mjs';
import { registerSetupKind } from '../registry.mjs';
import { nameSpec, idList, text } from '../answers.mjs';

const ROLES = SKILL_ROLES;
const DEFAULT_ROLE = 'check';
const DEFAULT_STAT = 'str';
const DEFAULT_CHECK_TYPE = 'skill';
const ATTACKS = Object.freeze(['weapon', 'attack']);

registerSetupKind({
  id: 'skill',
  icon: 'fa-book-bookmark',
  group: 'abilities', order: 10,
  createType: 'skill',
  library: 'skills',
  /** @param {object} answers the answers a Skill is made from */
  toSpec(answers) {
    const role = ROLES.includes(text(answers?.role)) ? text(answers.role) : DEFAULT_ROLE;
    const stat = text(answers?.stat) || DEFAULT_STAT;
    const types = idList(answers?.types);
    const groups = idList(answers?.groups);
    const damage = normalizeBaseDamage(answers?.baseDamage);
    const loadout = { damageDice: damage.dice, damageStat: damage.stat, damageType: damage.damageType, upgrades: [] };
    const draft = { tags: ATTACKS.includes(role) ? types : role === 'technique' ? [] : groups, checkType: text(answers?.checkType) || DEFAULT_CHECK_TYPE };
    const roleFields = skillRoleFields(role, draft);
    let system;
    switch (role) {
      case 'weapon':
      case 'attack':
        system = { stat, ...starterWeaponSkillFields(loadout, []), ...roleFields };
        break;
      case 'technique': {
        const bonus = text(answers?.extraDice);
        system = {
          stat, ...roleFields,
          appliesToQuery: { all: [], any: idList(answers?.appliesTo), none: [] },
          techniqueConfig: { ...roleFields.techniqueConfig, ...(bonus ? { damageBonus: bonus } : {}) }
        };
        break;
      }
      default:
        system = { stat, ...roleFields };
    }
    return { ...nameSpec(answers), system };
  }
});
