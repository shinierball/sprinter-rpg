/**
 * src/apps/workbench/kinds/space-upgrade.mjs
 * The space upgrade's side of its Workbench kind: the strip's Tier and Cost inputs (the sheet's own, over the draft) and the lists the
 * parts read: the buffs a rest buff names and the crafting table types a table or studio serves (`tableTypes`, both for `add` and for
 * the `tableType` blank's select). Everything else of the sheet stays in Advanced.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { tableTypeOptions } from '../../../documents/actor/space-purchases.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';
import { buffs } from '../catalogs.mjs';

/** The table types as the `tableType` blank lists them: every `crafting.table.*` tag, by label. */
const tableTypes = () => tableTypeOptions().map(({ tag, label }) => ({ value: tag, label }));

registerWorkbenchControls('space_upgrade', {
  partials: [`${SYSTEM_PATH}/templates/items/parts/workbench-space-control.hbs`],
  /** The strip's inputs bind `system.tier` and `system.cost` and need nothing the sheet's context does not already hold. */
  context() {},
  blankOptions: { tableTypes },
  catalogs: (context) => ({ buffs: buffs(context), tableTypes: tableTypes() })
});
