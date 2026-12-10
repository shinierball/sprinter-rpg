/**
 * src/apps/workbench/kinds/skill.mjs
 * The Skill's side of its Workbench kind: the strip's "What it does" select (the Skill's role, an action control over the draft), the
 * sheet's own Stat select, and the shared Type control, which reads "Type" for a weapon or attack Skill, "Applies to" for a technique and
 * is not drawn for a check or a passive Skill. Everything else of the sheet stays in Advanced.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { tagCatalog } from '../../../utils/tag/tag-list.mjs';
import { getTagDefinition } from '../../../data/tag-definitions.mjs';
import { skillRoleOf, skillRoleFields, SKILL_ROLES, SKILL_CHECK_TYPES } from '../../../utils/skill/skill-role.mjs';
import { setAppliesToType, setWeaponType, weaponTypeOptions } from '../../../data/workbench/weapon-type.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';
import { buffs, skills } from '../catalogs.mjs';
import { RANK_BREAK_CARDS } from './rank-break-cards.mjs';
import { workbenchTypeControl } from '../type-control.mjs';

/** The roles that carry a weapon type (a technique's is the weapon type it applies to). */
const TYPED_ROLES = Object.freeze(['weapon', 'attack', 'technique']);

const typeLabel = (tagId) => getTagDefinition(tagId)?.label || tagId;
const systemOf = (host) => host.toObject().system ?? {};

/**
 * `skillRoleFields` as an update of the draft: each field at its own path (the technique's `techniqueConfig` per key, so the keys the
 * author set beside `isDamageEffect` stay).
 * @param {string} role one of `SKILL_ROLES`
 * @param {object} system the draft's `system`
 * @returns {object}
 */
function roleUpdate(role, system) {
  return Object.fromEntries(Object.entries(skillRoleFields(role, system)).flatMap(([key, value]) => (
    key === 'techniqueConfig'
      ? Object.entries(value).map(([inner, innerValue]) => [`system.${key}.${inner}`, innerValue])
      : [[`system.${key}`, value]]
  )));
}

/**
 * Make `tagId` the draft's type (or none for ''): a technique writes the weapon type it applies to, a weapon or attack Skill its own
 * type tag. A Skill lists no Skills, so `associatedSkills` is never written. The status line says which.
 * @param {object} app the window
 * @param {string} tagId
 * @param {string} [lead] a sentence the status opens with (what a definition did)
 */
async function chooseType(app, tagId, lead = '') {
  const system = systemOf(app.host);
  const technique = skillRoleOf(system) === 'technique';
  const type = tagId ? typeLabel(tagId) : '';
  const done = technique
    ? t(tagId ? 'COG.Workbench.Skill.AppliesSet' : 'COG.Workbench.Skill.AppliesCleared', { type })
    : t(tagId ? 'COG.Workbench.WeaponType.Set' : 'COG.Workbench.WeaponType.Cleared', { type });
  app.status = [lead, done].filter(Boolean).join(' ');
  await app.host.update(technique ? setAppliesToType(system, tagId) : setWeaponType(system, tagId));
}

/** The Skill's Type control: the weapon types of this world, written to "Applies to" for a technique and to the Skill's tags otherwise. */
const typeControl = workbenchTypeControl({
  createType: 'weapon',
  namespace: 'weapon',
  options(host) {
    const system = systemOf(host);
    return weaponTypeOptions(tagCatalog(), skillRoleOf(system) === 'technique' ? { tags: system.appliesToQuery?.any } : system);
  },
  choose: chooseType
});

registerWorkbenchControls('skill', {
  partials: [
    `${SYSTEM_PATH}/templates/items/parts/workbench-skill-control.hbs`,
    `${SYSTEM_PATH}/templates/items/parts/workbench-type-control.hbs`
  ],
  /** The sheet's context already holds `statOptions` and `checkTypeOptions`; this adds the role select, the Check select (a check Skill only) and the Type control (not for a check or a passive Skill). */
  context(context, host, app) {
    const role = skillRoleOf(systemOf(host));
    context.skillRoleOptions = SKILL_ROLES.map((value) => ({ value, label: t(`COG.Workbench.Skill.Role.${value}`), selected: value === role }));
    context.skillRoleLabel = t('COG.Workbench.Skill.RoleLabel');
    context.skillCheckLabel = t('COG.Workbench.Skill.CheckLabel');
    context.skillCheckHint = t('COG.Workbench.Skill.CheckHint');
    context.skillCheckOptions = role === 'check' ? context.checkTypeOptions.filter((option) => SKILL_CHECK_TYPES.includes(option.value)) : null;
    context.typeControl = TYPED_ROLES.includes(role)
      ? { ...typeControl.context(host, app), ...(role === 'technique' ? { label: t('COG.Workbench.Skill.AppliesTo') } : {}) }
      : null;
  },
  /** Each Rank break's sentence opens the sheet's own Rank-break card. */
  cards: RANK_BREAK_CARDS,
  /** The lists a Skill's parts read from `ctx`: the Skills and buffs of this world. */
  catalogs: (context) => ({ skills: skills(context), buffs: buffs(context) }),
  actions: {
    ...typeControl.actions,
    /** The "What it does" select changed: write that role's fields over the draft (`skillRoleFields`). */
    async setSkillRole(app, event, target) {
      const role = String(target.value ?? '');
      if (!SKILL_ROLES.includes(role)) return;
      app.status = t('COG.Workbench.Skill.RoleSet', { role: t(`COG.Workbench.Skill.Role.${role}`) });
      await app.host.update(roleUpdate(role, systemOf(app.host)));
    }
  }
});
