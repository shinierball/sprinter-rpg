/**
 * src/apps/workbench/kinds/weapon.mjs
 * The weapon's side of its Workbench kind: the Skill and Hands controls, their context, the first-Skill type hook and the
 * Hands select list.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { toStringList } from '../../../utils/first-scalar.mjs';
import { fixUpdateFor } from '../../../sheets/item/context-findings.mjs';
import { weaponPageContext } from '../../item-builder/weapon-pages.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';

registerWorkbenchControls('weapon', {
  partials: [`${SYSTEM_PATH}/templates/items/parts/gear/weapon-skills.hbs`, `${SYSTEM_PATH}/templates/items/parts/gear/weapon-hands.hbs`],
  /** The sheet's own context over the draft: the Skill pills and the hands options the two partials read. */
  context(context, host, app) {
    weaponPageContext(context, host, app.resolver);
  },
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
  blankOptions: { wield: (context) => context.wieldModeOptions ?? [] }
});
