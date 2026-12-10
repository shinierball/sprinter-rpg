/**
 * src/apps/workbench/kinds/patron.mjs
 * The patron's side of its Workbench kind: the strip's two Skills pick lists and the advice-channel control (the sheet's own inputs
 * over the draft). A patron's actor arrives by drop (the window's actor drop already links it); everything else of the sheet stays in
 * Advanced.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';

registerWorkbenchControls('patron', {
  partials: [`${SYSTEM_PATH}/templates/items/parts/workbench-patron-control.hbs`],
  /** The sheet's context already holds `patronPerformanceSkills`, `patronSkills` and `patronMessagingOptions` (`buildPatronContext`, which reads only the draft's `system`); nothing is added. */
  context() {}
});
