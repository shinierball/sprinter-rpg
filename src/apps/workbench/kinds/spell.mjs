/**
 * src/apps/workbench/kinds/spell.mjs
 * The spell's side of its Workbench kind: the strip's Check, Stat and Mana controls (the sheet's own inputs over the draft) and the
 * lists its parts read. Everything else of the sheet stays in Advanced.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';
import { buffs, skills } from '../catalogs.mjs';
import { RANK_BREAK_CARDS } from './rank-break-cards.mjs';

registerWorkbenchControls('spell', {
  partials: [`${SYSTEM_PATH}/templates/items/parts/workbench-spell-control.hbs`],
  /** The sheet's context already holds `checkTypeOptions` and `statOptions` (`prepareItemContext`); nothing is added. */
  context() {},
  /** Each Rank break's sentence opens the sheet's own Rank-break card. */
  cards: RANK_BREAK_CARDS,
  /** The lists the spell's parts read from `ctx`: the Skills and buffs of this world. */
  catalogs: (context) => ({ skills: skills(context), buffs: buffs(context) })
});
