/**
 * src/apps/workbench/kinds/buff.mjs
 * The buff's side of its Workbench kind: the "How long" control (the duration's amount and unit, the sheet's own inputs over the
 * draft) and the lists its parts read. The condition, severity and the rest of the sheet's timing stay in Advanced.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';
import { durationTextHooks } from './duration-text.mjs';
import { buffs, skills } from '../catalogs.mjs';

registerWorkbenchControls('buff', {
  ...durationTextHooks(),
  partials: [`${SYSTEM_PATH}/templates/items/parts/workbench-duration-control.hbs`],
  /** The sheet's context already holds `durationEditor` (`prepareItemContext`); nothing is added. */
  context() {},
  /** The lists the buff's parts read from `ctx`: the Skills and buffs of this world. */
  catalogs: (context) => ({ skills: skills(context), buffs: buffs(context) })
});
