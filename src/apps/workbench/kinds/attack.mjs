/**
 * src/apps/workbench/kinds/attack.mjs
 * The attack's side of its Workbench kind: the weapon's Skill and Hands controls and its Type control, over an attack draft. An attack
 * stores `associatedSkills` as a weapon does, so choosing a type also finds its one attack Skill (the weapon glue's `chooseType`).
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { tagCatalog } from '../../../utils/tag/tag-list.mjs';
import { weaponTypeOptions } from '../../../data/workbench/weapon-type.mjs';
import { weaponPageContext } from '../../item-builder/weapon-pages.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';
import { skills } from '../catalogs.mjs';
import { RANK_BREAK_CARDS } from './rank-break-cards.mjs';
import { workbenchTypeControl } from '../type-control.mjs';
import { chooseType } from './weapon.mjs';

/** The attack's Type control: the weapon types and the no-hands classes of this world; "Draw it like" lists the drawings of attacks. */
const typeControl = workbenchTypeControl({
  createType: 'attack',
  namespace: 'weapon',
  options: (host) => weaponTypeOptions(tagCatalog(), host.toObject().system ?? {}),
  choose: chooseType
});

registerWorkbenchControls('attack', {
  partials: [
    `${SYSTEM_PATH}/templates/items/parts/gear/weapon-skills.hbs`,
    `${SYSTEM_PATH}/templates/items/parts/gear/weapon-hands.hbs`,
    `${SYSTEM_PATH}/templates/items/parts/workbench-type-control.hbs`
  ],
  /** The weapon's context over the draft: the Skill pills and the hands options the partials read, and the Type control. */
  context(context, host, app) {
    weaponPageContext(context, host, app.resolver);
    context.typeControl = typeControl.context(host, app);
  },
  /** Each Rank break's sentence opens the sheet's own Rank-break card. */
  cards: RANK_BREAK_CARDS,
  /** The lists an attack's parts read from `ctx`: the Skills of this world. */
  catalogs: (context) => ({ skills: skills(context) }),
  actions: typeControl.actions
});
