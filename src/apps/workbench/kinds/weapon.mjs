/**
 * src/apps/workbench/kinds/weapon.mjs
 * The weapon's side of its Workbench kind: the Skill and Hands controls, their context, the first-Skill type hook, the Hands
 * select list, and the Type control (choose a weapon type, or, for a GM, define one).
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { toStringList } from '../../../utils/first-scalar.mjs';
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { tagCatalog } from '../../../utils/tag/tag-list.mjs';
import { getTagDefinition } from '../../../data/tag-definitions.mjs';
import { weaponTypeOptions, weaponTypeUpdate } from '../../../data/workbench/weapon-type.mjs';
import { fixUpdateFor } from '../../../sheets/item/context-findings.mjs';
import { weaponPageContext } from '../../item-builder/weapon-pages.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';
import { skills } from '../catalogs.mjs';
import { workbenchTypeControl } from '../type-control.mjs';

const typeLabel = (tagId) => getTagDefinition(tagId)?.label || tagId;

/**
 * Make `tagId` the draft's type (or none for ''), with the Skill that uses it when the draft has none and exactly one attack Skill
 * does. The status line says what happened; nothing is refused.
 * @param {object} app the window
 * @param {string} tagId
 * @param {string} [lead] a sentence the status opens with (what a definition did)
 */
export async function chooseType(app, tagId, lead = '') {
  const system = app.host.toObject().system ?? {};
  const hadSkill = toStringList(system.associatedSkills).length > 0;
  const { update, skills: carrying, written } = weaponTypeUpdate(system, tagId, app.resolver.list('skills') ?? []);
  const type = tagId ? typeLabel(tagId) : '';
  const follow = [];
  if (written) follow.push(t('COG.Workbench.WeaponType.SkillAdded', { skill: written.name, type }));
  else if (carrying.length > 1) follow.push(t('COG.Workbench.WeaponType.SkillMany', { type, skills: carrying.map((skill) => skill.name).join(', ') }));
  else if (tagId && !hadSkill) follow.push(t('COG.Workbench.WeaponType.SkillNone', { type }));
  app.status = [lead || (tagId ? t('COG.Workbench.WeaponType.Set', { type }) : t('COG.Workbench.WeaponType.Cleared')), ...follow].filter(Boolean).join(' ');
  await app.host.update(update);
}

/** The weapon's Type control: the weapon types of this world, and choosing one also finds its Skill (`chooseType`). */
const typeControl = workbenchTypeControl({
  createType: 'weapon',
  namespace: 'weapon',
  options: (host) => weaponTypeOptions(tagCatalog(), host.toObject().system ?? {}),
  choose: chooseType
});

registerWorkbenchControls('weapon', {
  partials: [
    `${SYSTEM_PATH}/templates/items/parts/gear/weapon-skills.hbs`,
    `${SYSTEM_PATH}/templates/items/parts/gear/weapon-hands.hbs`,
    `${SYSTEM_PATH}/templates/items/parts/workbench-type-control.hbs`
  ],
  /** The sheet's own context over the draft: the Skill pills and the hands options the partials read, and the Type control. */
  context(context, host, app) {
    weaponPageContext(context, host, app.resolver);
    context.typeControl = typeControl.context(host, app);
  },
  /** The lists a weapon's parts read from `ctx`: the Skills of this world (the Skill gem starts at the first). */
  catalogs: (context) => ({ skills: skills(context) }),
  /**
   * The first Skill added to a weapon with no weapon type tag adds the type the way the sheet's "Add the suggested tags" does
   * (design D9: the Skill is the real first choice, and the tags pick the drawing and the name).
   */
  async onDraftChange(app, before) {
    const wasListed = toStringList(before?.associatedSkills).length;
    const type = !wasListed && toStringList(app.host.system?.associatedSkills).length ? fixUpdateFor(app.host, 'weaponItem.no-type', app.resolver) : null;
    if (!type) return false;
    await app.host.update(type);
    return true;
  },
  blankOptions: { wield: (context) => context.wieldModeOptions ?? [] },
  actions: typeControl.actions
});
