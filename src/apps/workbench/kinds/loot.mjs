/**
 * src/apps/workbench/kinds/loot.mjs
 * The loot windows' side of their Workbench kinds (10.60 sections 5, 6.2, 6.2.1): one controls entry per loot create type, from one
 * table. Each strip shows the loot type select first (the sheet's own input), a scroll's and a wand's also the spell control. Choosing
 * another loot type closes this window and opens that type's, with the draft whole (Question 4541 (a)): `onDraftChange` compares the
 * create type the draft's `lootType` names with the window's own and asks the window to `reopenAs` the other.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { lootCreateType, LOOT_CREATE_TYPES, lootTypeOfCreateType } from '../../../data/builders/loot-create-types.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';

const TYPE_CONTROL = `${SYSTEM_PATH}/templates/items/parts/workbench-loot-type-control.hbs`;
const SPELL_CONTROL = `${SYSTEM_PATH}/templates/items/parts/workbench-loot-spell-control.hbs`;

/** The loot types whose strip holds the spell control: a scroll's inscribed spell and Rank, a wand's spell. */
const HOLDS_SPELL = Object.freeze(['scroll', 'wand']);

/**
 * The draft's `lootType` names another loot type's window: open it with the draft whole. Choosing the same type again is no change.
 * @param {object} app the window
 * @returns {Promise<boolean>} true when it handed the draft over (the window is closing)
 */
async function onDraftChange(app) {
  const target = lootCreateType(app.host.system?.lootType);
  if (target === app.createType) return false;
  await app.reopenAs(target);
  return true;
}

for (const createType of LOOT_CREATE_TYPES) {
  registerWorkbenchControls(createType, {
    partials: HOLDS_SPELL.includes(lootTypeOfCreateType(createType)) ? [TYPE_CONTROL, SPELL_CONTROL] : [TYPE_CONTROL],
    /** The sheet's context already holds `lootTypeOptions` and `spellIdentifierOptions` (`prepareItemContext`); nothing is added. */
    context() {},
    onDraftChange
  });
}
